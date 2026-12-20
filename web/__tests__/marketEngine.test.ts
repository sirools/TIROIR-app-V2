// Moteur du Market (lib/market/engine.ts) sur un magasin en mémoire et un
// faux Stripe qui, comme le vrai, rejoue la même réponse pour une même clé
// d'idempotence. Couvre : paiement (et remboursement d'un paiement tardif
// ou au mauvais montant), libération automatique à J+10, remboursement
// sans expédition, litige qui suspend la libération, décisions de l'admin,
// idempotence (deux passages du cron ne versent pas deux fois).
import { describe, expect, test } from 'vitest'
import { marketConfig } from '../lib/market/config'
import {
  adminDecide, confirmReceived, declareShipment, markDisputed, markPaid, releaseFunds, tick,
  type EngineDeps, type MarketStore, type Notification, type OrderRecord,
} from '../lib/market/engine'
import { orderAmounts, snapshotOf } from '../lib/market/fees'
import { canTransition, type OrderStatus } from '../lib/market/rules'
import type { StripeCall } from '../lib/stripe/api'

const cfg = marketConfig({ BILLING_VAT_MODE: 'assujetti' })
const snap = snapshotOf(cfg)
const DAY = 86_400_000
const T0 = Date.parse('2026-12-01T10:00:00Z')

type Call = { method: string; path: string; params: Record<string, unknown>; key?: string }

function fakeStripe() {
  const calls: Call[] = []
  const byKey = new Map<string, unknown>()
  let n = 0
  const stripe: StripeCall = (async (method: 'GET' | 'POST' | 'DELETE', path: string, params: Record<string, unknown> = {}, opts: { idempotencyKey?: string } = {}) => {
    if (opts.idempotencyKey && byKey.has(opts.idempotencyKey)) return byKey.get(opts.idempotencyKey)
    calls.push({ method, path, params, key: opts.idempotencyKey })
    n++
    let out: Record<string, unknown> = { id: `obj_${n}` }
    if (path === '/v1/transfers') out = { id: `tr_${n}` }
    else if (path === '/v1/refunds') out = { id: `re_${n}` }
    else if (path === '/v1/invoices') out = { id: `in_${n}` }
    else if (path.endsWith('/pay')) {
      const ht = 0
      out = { id: path.split('/')[3], number: `TIROIR-${n}`, total: ht, tax: 0, hosted_invoice_url: 'https://invoice', invoice_pdf: null }
    } else if (path.startsWith('/v1/payment_intents/')) out = { id: path.split('/')[3], latest_charge: 'ch_1' }
    else if (path.endsWith('/lines')) out = { data: [{ id: 'il_1', quantity: 1 }] }
    else if (path === '/v1/credit_notes') out = { id: `cn_${n}`, number: `AVOIR-${n}`, pdf: null }
    if (opts.idempotencyKey) byKey.set(opts.idempotencyKey, out)
    return out
  }) as StripeCall
  const real = (p: string) => calls.filter(c => c.path === p || (p.endsWith('*') && c.path.startsWith(p.slice(0, -1))))
  return { stripe, calls, real }
}

function memoryStore(orders: OrderRecord[]) {
  const map = new Map(orders.map(o => [o.id, { ...o } as OrderRecord & Record<string, unknown>]))
  const notifications = new Map<string, Notification>()
  const disputes = new Map<string, 'open' | 'release' | 'refund'>()
  const invoices = new Set<string>()
  const credited = new Set<string>()
  const held = new Set<string>()
  const log: { id: string; from: OrderStatus; to: OrderStatus; actor: string }[] = []
  const listing = { sold: 0, back: 0 }
  const store: MarketStore = {
    async getOrder(id) { const o = map.get(id); return o ? { ...o } : null },
    async updateOrder(id, from, patch, actor) {
      const o = map.get(id)
      if (!o || o.status !== from) return false
      const to = (patch.status ?? from) as OrderStatus
      if (to !== from && !canTransition(from, to)) throw new Error(`transition interdite ${from} → ${to}`)
      Object.assign(o, patch)
      if (to !== from) log.push({ id, from, to, actor })
      return true
    },
    async annotateOrder(id, patch) { Object.assign(map.get(id)!, patch) },
    async hasOpenDispute(id) { return disputes.get(id) === 'open' },
    async closeOpenDisputes(id, decision) { if (disputes.get(id) === 'open') disputes.set(id, decision) },
    async sellerAccount() { return 'acct_seller' },
    async customerOf(userId) { return `cus_${userId}` },
    async listingSold() { listing.sold++ },
    async listingBackToSeller() { listing.back++ },
    async dueOrders() { return [...map.values()].filter(o => !['fonds_verses', 'rembourse', 'expire'].includes(o.status)).map(o => ({ ...o })) },
    async closeDue() { return [] },
    async expireOrder(id) {
      const o = map.get(id)!
      if (o.status !== 'en_attente_paiement') return { expired: false, next_order: null }
      o.status = 'expire'
      return { expired: true, next_order: null }
    },
    async listingInfo() { return { seller_id: 'seller', title: 'Montre', bidders: [] } },
    async saveInvoice(orderId, party) { invoices.add(`${orderId}:${party}`) },
    async hasInvoice(orderId, party) { return invoices.has(`${orderId}:${party}`) },
    async invoicesToCredit(orderId) { return [...invoices].filter(k => k.startsWith(`${orderId}:`) && !credited.has(k)).map(k => ({ party: k.split(':')[1] as 'seller' | 'buyer', stripe_invoice_id: `in_${k}` })) },
    async saveCreditNote(orderId, party) { credited.add(`${orderId}:${party}`) },
    async payoutHeld(sellerId) { return held.has(sellerId) },
    async purgeAddresses() { return 0 },
    async enqueue(n) { if (!notifications.has(n.key)) notifications.set(n.key, n) },
  }
  return { store, map, notifications, disputes, invoices, credited, held, log, listing }
}

function order(over: Partial<OrderRecord> = {}): OrderRecord {
  return {
    id: '00000000-0000-4000-8000-000000000001', listing_id: 'l1', buyer_id: 'buyer', seller_id: 'seller', stripe_mode: 'test',
    rank: 1, status: 'en_attente_paiement', hand_delivery: false, fee_snapshot: snap, price_cents: 10_000, shipping_cents: 600,
    buyer_total_cents: null, seller_net_cents: null, payment_intent_id: null, charge_id: null, transfer_id: null, refund_id: null,
    card_dispute_id: null, pay_by: new Date(T0 + 2 * DAY).toISOString(), paid_at: null, ship_by: null, shipped_at: null,
    release_at: null, released_at: null, ...over,
  }
}

function setup(o: OrderRecord, now = T0) {
  const mem = memoryStore([o])
  const s = fakeStripe()
  let clock = now
  const d: EngineDeps = { store: mem.store, stripe: s.stripe, cfg, taxRateId: 'txr_20', now: () => clock }
  return { d, mem, s, get: () => mem.map.get(o.id)!, at: (ms: number) => { clock = ms } }
}

const amounts = orderAmounts(10_000, 600, snap)
const paid = (over = {}) => ({ orderId: order().id, sessionId: 'cs_1', paymentIntent: 'pi_1', chargeId: 'ch_1', amountTotal: amounts.buyerTotalCents, shippingAddress: { line1: '1 rue' }, ...over })

describe('paiement', () => {
  test('paiement attendu : commande payée, délai d’expédition, annonce vendue, deux e-mails', async () => {
    const { d, mem, get, s } = setup(order())
    expect(await markPaid(d, paid())).toBe('payée')
    expect(get().status).toBe('paye')
    expect(get().ship_by).toBe(new Date(T0 + cfg.shipDays * DAY).toISOString())
    expect(get().buyer_total_cents).toBe(10_600)
    expect(get().seller_net_cents).toBe(10_100)
    expect(mem.listing.sold).toBe(1)
    expect([...mem.notifications.keys()].sort()).toEqual([`paid_buyer:${order().id}`, `paid_seller:${order().id}`])
    expect(s.real('/v1/refunds')).toHaveLength(0)
  })

  test('même webhook reçu deux fois : rien de plus', async () => {
    const { d, mem } = setup(order())
    await markPaid(d, paid())
    expect(await markPaid(d, paid())).toBe('déjà enregistré')
    expect(mem.log).toHaveLength(1)
  })

  test('paiement arrivé après expiration : remboursé, la commande reste expirée', async () => {
    const { d, get, s } = setup(order({ status: 'expire' }))
    expect(await markPaid(d, paid())).toMatch(/^remboursé/)
    expect(get().status).toBe('expire')
    expect(s.real('/v1/refunds')).toHaveLength(1)
  })

  test('montant différent du total attendu : remboursé', async () => {
    const { d, get, s } = setup(order())
    expect(await markPaid(d, paid({ amountTotal: 100 }))).toMatch(/^remboursé/)
    expect(get().status).toBe('en_attente_paiement')
    expect(s.real('/v1/refunds')).toHaveLength(1)
  })
})

const paidOrder = (over: Partial<OrderRecord> = {}) => order({
  status: 'paye', payment_intent_id: 'pi_1', charge_id: 'ch_1', paid_at: new Date(T0).toISOString(),
  ship_by: new Date(T0 + cfg.shipDays * DAY).toISOString(), ...over,
})

describe('libération des fonds', () => {
  test('« J’ai bien reçu » : transfert du net au vendeur, rattaché au paiement, puis factures', async () => {
    const { d, get, s, mem } = setup(paidOrder())
    await declareShipment(d, (await d.store.getOrder(order().id))!, 'seller')
    expect(get().status).toBe('expedie')
    expect(get().release_at).toBe(new Date(T0 + cfg.releaseDays * DAY).toISOString())
    await confirmReceived(d, (await d.store.getOrder(order().id))!, 'buyer')
    expect(get().status).toBe('fonds_verses')
    const [t] = s.real('/v1/transfers')
    expect(t.params).toMatchObject({ amount: 10_100, destination: 'acct_seller', source_transaction: 'ch_1', transfer_group: `market_${order().id}` })
    expect(t.key).toBe(`market-transfer-${order().id}`)
    expect(s.real('/v1/invoices')).toHaveLength(1) // pas de frais acheteur : une seule facture, au vendeur
    expect(mem.invoices.size).toBe(1)
    expect(mem.log.map(l => l.to)).toEqual(['expedie', 'recu', 'fonds_verses'])
  })

  test('seul l’acheteur confirme la réception', async () => {
    const { d } = setup(paidOrder({ status: 'expedie' }))
    await expect(confirmReceived(d, (await d.store.getOrder(order().id))!, 'seller')).rejects.toThrow('NOT_BUYER')
  })

  test('libération automatique 10 jours après l’expédition, une seule fois', async () => {
    const shipped = T0 + DAY
    const { d, get, s, at } = setup(paidOrder({ status: 'expedie', shipped_at: new Date(shipped).toISOString(), release_at: new Date(shipped + cfg.releaseDays * DAY).toISOString() }))
    at(shipped + cfg.releaseDays * DAY - 60_000)
    expect((await tick(d)).released).toBe(0)
    expect(get().status).toBe('expedie')
    at(shipped + cfg.releaseDays * DAY + 60_000)
    expect((await tick(d)).released).toBe(1)
    expect(get().status).toBe('fonds_verses')
    expect((await tick(d)).released).toBe(0)
    expect(s.real('/v1/transfers')).toHaveLength(1)
  })

  test('un litige ouvert suspend la libération automatique', async () => {
    const { d, get, mem, at, s } = setup(paidOrder({ status: 'expedie', release_at: new Date(T0 + DAY).toISOString() }))
    await markDisputed(d, (await d.store.getOrder(order().id))!, 'buyer')
    mem.disputes.set(order().id, 'open')
    at(T0 + 30 * DAY)
    await tick(d)
    expect(get().status).toBe('litige')
    expect(s.real('/v1/transfers')).toHaveLength(0)
    await expect(releaseFunds(d, get(), 'cron')).rejects.toThrow('DISPUTED')
  })

  test('une contestation bancaire suspend aussi la libération', async () => {
    const { d, get, at, s } = setup(paidOrder({ status: 'expedie', release_at: new Date(T0 + DAY).toISOString(), card_dispute_id: 'dp_1' }))
    at(T0 + 30 * DAY)
    await tick(d)
    expect(get().status).toBe('expedie')
    expect(s.real('/v1/transfers')).toHaveLength(0)
  })

  test('transfert fait mais statut non écrit (panne) : le passage suivant ne verse pas deux fois', async () => {
    const { d, get, s } = setup(paidOrder({ status: 'recu' }))
    // Premier essai : le transfert part, puis l'écriture du statut « échoue ».
    const store = d.store
    const failing: MarketStore = { ...store, updateOrder: async () => { throw new Error('base indisponible') } }
    await expect(releaseFunds({ ...d, store: failing }, get(), 'buyer')).rejects.toThrow('base indisponible')
    expect(get().transfer_id).toBeTruthy()
    await releaseFunds(d, get(), 'buyer')
    expect(get().status).toBe('fonds_verses')
    expect(s.real('/v1/transfers')).toHaveLength(1)
  })
})

describe('remboursement', () => {
  test('non expédié dans les 5 jours : remboursement intégral automatique, annonce rendue au vendeur', async () => {
    const { d, get, s, mem, at } = setup(paidOrder())
    at(T0 + cfg.shipDays * DAY + 60_000)
    const r = await tick(d)
    expect(r.refunded).toBe(1)
    expect(get().status).toBe('rembourse')
    const [refund] = s.real('/v1/refunds')
    expect(refund.params).toMatchObject({ payment_intent: 'pi_1' })
    expect(refund.params.amount).toBeUndefined() // intégral, commission acheteur comprise
    expect(mem.listing.back).toBe(1)
    expect(mem.notifications.has(`refunded_buyer:${order().id}`)).toBe(true)
    expect(mem.notifications.has(`refunded_seller:${order().id}`)).toBe(true)
    await tick(d)
    expect(s.real('/v1/refunds')).toHaveLength(1)
  })

  test('admin : litige tranché pour l’acheteur', async () => {
    const { d, get, mem, s } = setup(paidOrder({ status: 'litige' }))
    mem.disputes.set(order().id, 'open')
    expect(await adminDecide(d, order().id, 'refund', 'colis jamais arrivé')).toBe('refunded')
    expect(get().status).toBe('rembourse')
    expect(mem.disputes.get(order().id)).toBe('refund')
    expect(s.real('/v1/transfers')).toHaveLength(0)
  })

  test('admin : litige tranché pour le vendeur', async () => {
    const { d, get, mem, s } = setup(paidOrder({ status: 'litige' }))
    mem.disputes.set(order().id, 'open')
    expect(await adminDecide(d, order().id, 'release', 'suivi : livré')).toBe('released')
    expect(get().status).toBe('fonds_verses')
    expect(mem.disputes.get(order().id)).toBe('release')
    expect(s.real('/v1/transfers')).toHaveLength(1)
  })

  test('admin : remboursement après versement → le transfert est d’abord annulé', async () => {
    const { d, get, s } = setup(paidOrder({ status: 'fonds_verses', transfer_id: 'tr_9' }))
    expect(await adminDecide(d, order().id, 'refund', 'fraude')).toBe('refunded')
    const paths = s.calls.map(c => c.path)
    expect(paths.indexOf('/v1/transfers/tr_9/reversals')).toBeLessThan(paths.indexOf('/v1/refunds'))
    expect(get().status).toBe('rembourse')
  })

  test('remboursement après versement : la facture de commission est annulée par un avoir, une seule fois', async () => {
    const { d, get, s, mem } = setup(paidOrder({ status: 'recu' }))
    await releaseFunds(d, get(), 'buyer')
    expect(mem.invoices.has(`${order().id}:seller`)).toBe(true)
    expect(await adminDecide(d, order().id, 'refund', 'colis perdu')).toBe('refunded')
    const [note] = s.real('/v1/credit_notes')
    expect(note.params).toMatchObject({ reason: 'order_change', lines: [{ type: 'invoice_line_item', invoice_line_item: 'il_1', quantity: 1 }] })
    expect(note.key).toBe(`market-credit-seller-${order().id}`)
    expect(mem.credited.has(`${order().id}:seller`)).toBe(true)
    expect(get().invoice_error ?? null).toBeNull()
    // Rejoué (clic ou webhook) : pas de second avoir.
    expect(await adminDecide(d, order().id, 'refund', 'colis perdu')).toBe('already')
    expect(s.real('/v1/credit_notes')).toHaveLength(1)
  })

  test('DAC7 : vendeur sans informations fiscales après relances → versement retenu, puis versé', async () => {
    const { d, get, s, mem } = setup(paidOrder({ status: 'recu' }))
    mem.held.add(get().seller_id)
    expect(await releaseFunds(d, get(), 'admin', 'essai')).toBe('held')
    expect(s.real('/v1/transfers')).toHaveLength(0)
    expect(get().status).toBe('recu')
    mem.held.clear()
    expect(await releaseFunds(d, get(), 'cron')).toBe('released')
  })

  test('remboursement avant versement : aucune facture, donc aucun avoir', async () => {
    const { d, s } = setup(paidOrder())
    await adminDecide(d, order().id, 'refund', 'annulé')
    expect(s.real('/v1/credit_notes')).toHaveLength(0)
  })

  test('le cron ne rembourse jamais une commande dont les fonds sont versés', async () => {
    const { d, s, at } = setup(paidOrder({ status: 'fonds_verses', transfer_id: 'tr_9' }))
    at(T0 + 100 * DAY)
    await tick(d)
    expect(s.calls).toHaveLength(0)
  })
})

describe('factures de commission', () => {
  test('TVA facturée : taux 20 % sur chaque facture', async () => {
    const { d, s } = setup(paidOrder({ status: 'recu' }))
    await releaseFunds(d, (await d.store.getOrder(order().id))!, 'buyer')
    for (const c of s.real('/v1/invoiceitems')) expect(c.params.tax_rates).toEqual(['txr_20'])
  })
  test('franchise de TVA : aucune TVA sur la facture, même si un taux est configuré', async () => {
    const { d, s } = setup(paidOrder({ status: 'recu' }))
    const franchise = { ...d, cfg: marketConfig({}) }
    await releaseFunds(franchise, (await d.store.getOrder(order().id))!, 'buyer')
    expect(s.real('/v1/invoiceitems').length).toBeGreaterThan(0)
    for (const c of s.real('/v1/invoiceitems')) expect(c.params.tax_rates).toBeUndefined()
  })
})

describe('paiement non reçu', () => {
  test('délai de 48 h passé : commande expirée, acheteur prévenu', async () => {
    const { d, get, mem, at } = setup(order())
    at(T0 + 2 * DAY + 60_000)
    expect((await tick(d)).expired).toBe(1)
    expect(get().status).toBe('expire')
    expect(mem.notifications.has(`payment_expired:${order().id}`)).toBe(true)
  })
})
