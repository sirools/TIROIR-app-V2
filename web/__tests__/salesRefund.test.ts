// Remboursements et litiges des ventes payées en ligne (PR « remboursements-
// litiges ») : le vendeur rembourse, l'acheteur signale un problème, un
// remboursement fait depuis le tableau de bord Stripe, une contestation
// bancaire. Base en mémoire (support/fakeDb), faux Stripe idempotent comme
// le vrai, e-mails au fondateur interceptés.
import { beforeEach, describe, expect, test, vi } from 'vitest'

vi.mock('../lib/supabase', () => ({ supabase: null, adminSupabase: () => null, serverSupabase: () => null }))
const alerts: { subject: string; lines: string[] }[] = []
vi.mock('../lib/market/alerts', () => ({
  BACKOFFICE_MARKET: 'https://backoffice.tiroir.app/admin/market',
  alertFounder: async (subject: string, lines: string[]) => { alerts.push({ subject, lines }); return true },
}))

import { marketConfig, type MarketStripeEnv } from '../lib/market/config'
import { confirmReceived, MarketError, releaseFunds, sellerRefund, type EngineDeps } from '../lib/market/engine'
import { snapshotOf } from '../lib/market/fees'
import { openSaleDispute, type SaleOrder } from '../lib/market/sales'
import { supabaseMarketStore } from '../lib/market/store'
import { handleMarketEvent, type MarketEvent } from '../lib/market/webhook'
import type { StripeCall } from '../lib/stripe/api'
import { fakeDb } from './support/fakeDb'

const cfg = marketConfig({ BILLING_VAT_MODE: 'assujetti' })
const env = { mode: 'test', secretKey: 'sk_test_x', webhookSecret: 'whsec_x', connectWebhookSecret: null, taxRateId: 'txr_20' } as unknown as MarketStripeEnv
const ID = '00000000-0000-4000-8000-0000000000aa'

function fakeStripe() {
  const calls: { path: string; params: Record<string, unknown> }[] = []
  const byKey = new Map<string, unknown>()
  let n = 0
  const stripe = (async (_m: string, path: string, params: Record<string, unknown> = {}, opts: { idempotencyKey?: string } = {}) => {
    if (opts.idempotencyKey && byKey.has(opts.idempotencyKey)) return byKey.get(opts.idempotencyKey)
    calls.push({ path, params })
    const out = { id: path === '/v1/refunds' ? `re_${++n}` : `obj_${++n}` }
    if (opts.idempotencyKey) byKey.set(opts.idempotencyKey, out)
    return out
  }) as StripeCall
  return { stripe, calls, of: (p: string) => calls.filter(c => c.path.startsWith(p)) }
}

function saleOrder(over: Partial<SaleOrder> = {}): SaleOrder {
  return {
    id: ID, source: 'offer', object_id: 'obj1', sale_offer_id: 'off1', auction_id: null, title: 'Commode',
    listing_id: null, buyer_id: 'buyer', seller_id: 'seller', stripe_mode: 'test', rank: 1, status: 'paye', hand_delivery: true,
    fee_snapshot: snapshotOf(cfg), price_cents: 300_000, shipping_cents: 0, buyer_total_cents: 300_000, seller_net_cents: 285_000,
    payment_intent_id: 'pi_1', charge_id: 'ch_1', transfer_id: null, refund_id: null, card_dispute_id: null,
    pay_by: new Date().toISOString(), paid_at: new Date().toISOString(), ship_by: null, shipped_at: null, release_at: null, released_at: null,
    checkout_session_id: null, checkout_url: null, checkout_expires_at: null, created_at: new Date().toISOString(),
    ...over,
  } as SaleOrder
}

function setup(over: Partial<SaleOrder> = {}) {
  const { admin, tables } = fakeDb({
    market_orders: [{ ...saleOrder(over) }],
    objects: [{ id: 'obj1', user_id: 'seller', status: 'sold', listing_platform: 'tiroir', sold_price: 3000 }],
    sale_offers: [{ id: 'off1', status: 'accepted' }],
    market_disputes: [], market_notifications: [], market_order_events: [],
  }, {})
  const s = fakeStripe()
  const engine: EngineDeps = { store: supabaseMarketStore(admin), stripe: s.stripe, cfg, taxRateId: 'txr_20' }
  const order = () => ({ ...tables.market_orders[0] }) as unknown as SaleOrder
  const event = (type: string, object: Record<string, unknown>): MarketEvent => ({ id: `evt_${type}`, type, livemode: false, data: { object } })
  const hook = (e: MarketEvent) => handleMarketEvent(e, { db: admin, stripe: s.stripe, cfg, env })
  const kinds = () => tables.market_notifications.map(n => n.kind).sort()
  return { admin, tables, s, engine, order, event, hook, kinds }
}

beforeEach(() => { alerts.length = 0 })

describe('le vendeur rembourse', () => {
  test('avant la remise : remboursement intégral, objet de nouveau en vente, offre libérée, deux e-mails', async () => {
    const t = setup()
    expect(await sellerRefund(t.engine, t.order(), 'seller')).toBe('refunded')
    expect(t.order().status).toBe('rembourse')
    const [refund] = t.s.of('/v1/refunds')
    expect(refund.params).toMatchObject({ payment_intent: 'pi_1' })
    expect(refund.params.amount).toBeUndefined() // tout : prix et port, la commission est rendue
    expect(t.s.of('/v1/transfers')).toHaveLength(0)
    expect(t.tables.objects[0]).toMatchObject({ status: 'for_sale', sold_price: null })
    expect(t.tables.sale_offers[0].status).toBe('closed')
    expect(t.kinds()).toEqual(['refunded_buyer', 'refunded_seller'])
    // Deux clics : un seul remboursement.
    expect(await sellerRefund(t.engine, t.order(), 'seller')).toBe('already')
    expect(t.s.of('/v1/refunds')).toHaveLength(1)
  })

  test('refusé à l’acheteur, et une fois l’argent versé', async () => {
    const t = setup()
    await expect(sellerRefund(t.engine, t.order(), 'buyer')).rejects.toThrow(new MarketError('NOT_SELLER'))
    const v = setup({ status: 'fonds_verses', transfer_id: 'tr_1' })
    await expect(sellerRefund(v.engine, v.order(), 'seller')).rejects.toThrow(new MarketError('BAD_STATUS'))
    expect(v.s.calls).toHaveLength(0)
  })
})

describe('l’acheteur signale un problème', () => {
  test('litige : versement gelé, vendeur prévenu, e-mail au fondateur ; le vendeur peut rembourser', async () => {
    const t = setup({ status: 'expedie' })
    await openSaleDispute(t.admin, t.engine, t.order(), 'buyer', 'not_as_described', 'Rayure sur le plateau')
    expect(t.order().status).toBe('litige')
    expect(t.tables.market_disputes).toHaveLength(1)
    expect(t.kinds()).toEqual(['dispute_seller'])
    expect(alerts).toHaveLength(1)
    expect(alerts[0].lines.join('\n')).not.toContain('Rayure') // le message reste dans le back-office
    await expect(releaseFunds(t.engine, t.order(), 'cron')).rejects.toThrow(new MarketError('DISPUTED'))
    expect(await sellerRefund(t.engine, t.order(), 'seller')).toBe('refunded')
    expect(t.tables.market_disputes[0].decision).toBe('refund')
  })

  test('motif, texte, auteur et statut vérifiés', async () => {
    const t = setup()
    await expect(openSaleDispute(t.admin, t.engine, t.order(), 'seller', 'not_received', 'x')).rejects.toThrow(new MarketError('NOT_BUYER'))
    await expect(openSaleDispute(t.admin, t.engine, t.order(), 'buyer', 'autre', 'x')).rejects.toThrow(new MarketError('REASON'))
    await expect(openSaleDispute(t.admin, t.engine, t.order(), 'buyer', 'not_received', '  ')).rejects.toThrow(new MarketError('BODY'))
    const done = setup({ status: 'fonds_verses' })
    await expect(openSaleDispute(done.admin, done.engine, done.order(), 'buyer', 'not_received', 'rien reçu')).rejects.toThrow(new MarketError('BAD_STATUS'))
    expect(t.tables.market_disputes).toHaveLength(0)
    expect(alerts).toHaveLength(0)
  })
})

describe('webhook Stripe', () => {
  test('remboursé depuis le tableau de bord après versement : versement repris, objet rendu, fondateur prévenu, rejoué sans effet', async () => {
    const t = setup({ status: 'fonds_verses', transfer_id: 'tr_1' })
    const e = t.event('charge.refunded', { payment_intent: 'pi_1', refunded: true, refunds: { data: [{ id: 're_dash' }] } })
    expect(await t.hook(e)).toBe('remboursement noté')
    expect(t.order()).toMatchObject({ status: 'rembourse', refund_id: 're_dash' })
    expect(t.s.of('/v1/transfers/tr_1/reversals')).toHaveLength(1)
    expect(t.s.of('/v1/refunds')).toHaveLength(0) // déjà fait chez Stripe
    expect(t.tables.objects[0].status).toBe('for_sale')
    expect(alerts.map(a => a.subject)[0]).toContain('Remboursement fait depuis Stripe')
    expect(await t.hook(e)).toBe('déjà noté')
    expect(t.s.of('/v1/transfers/tr_1/reversals')).toHaveLength(1)
    expect(alerts).toHaveLength(1)
  })

  test('remboursement lancé par Tiroir : l’événement qui suit ne refait rien', async () => {
    const t = setup()
    await sellerRefund(t.engine, t.order(), 'seller')
    expect(await t.hook(t.event('charge.refunded', { payment_intent: 'pi_1', refunded: true }))).toBe('déjà noté')
    expect(t.s.calls).toHaveLength(1)
    expect(alerts).toHaveLength(0)
  })

  test('remboursement partiel depuis Stripe : ignoré (refunded: false)', async () => {
    const t = setup()
    expect(await t.hook(t.event('charge.refunded', { payment_intent: 'pi_1', refunded: false }))).toBe('ignoré')
    expect(t.order().status).toBe('paye')
  })

  test('contestation bancaire : versement gelé, journal, vendeur et fondateur prévenus', async () => {
    const t = setup({ status: 'expedie' })
    const o = { id: 'dp_1', payment_intent: 'pi_1', charge: 'ch_1', status: 'needs_response', reason: 'fraudulent', amount: 300_000 }
    expect(await t.hook(t.event('charge.dispute.created', o))).toBe('contestation needs_response')
    expect(t.order().card_dispute_id).toBe('dp_1')
    expect(t.tables.market_order_events[0].note).toContain('fraudulent')
    expect(t.kinds()).toEqual(['dispute_seller'])
    expect(alerts[0].subject).toContain('Contestation bancaire ouverte')
    await expect(releaseFunds(t.engine, t.order(), 'buyer')).rejects.toThrow(new MarketError('CARD_DISPUTE'))
    // Mise à jour : notée, sans nouvel e-mail ; clôture : e-mail.
    await t.hook(t.event('charge.dispute.updated', { ...o, status: 'under_review' }))
    expect(alerts).toHaveLength(1)
    await t.hook(t.event('charge.dispute.closed', { ...o, status: 'won' }))
    expect(alerts[1].subject).toContain('close (won)')
  })
})

describe('facture de commission au vendeur', () => {
  test('vendeur sans client Stripe (jamais de carte enregistrée) : client créé, facture émise au versement', async () => {
    const { admin, tables } = fakeDb({
      market_orders: [{ ...saleOrder({ status: 'expedie' }) }],
      market_sellers: [{ user_id: 'seller', stripe_mode: 'test', stripe_account_id: 'acct_seller' }],
      market_customers: [], market_invoices: [], market_notifications: [], market_disputes: [],
      objects: [], sale_offers: [],
    }, { seller: 'vendeur@example.test' })
    const s = fakeStripe()
    const engine: EngineDeps = { store: supabaseMarketStore(admin), stripe: s.stripe, cfg, taxRateId: 'txr_20' }
    await confirmReceived(engine, { ...tables.market_orders[0] } as unknown as SaleOrder, 'buyer')
    const order = tables.market_orders[0]
    expect(order.status).toBe('fonds_verses')
    expect(s.of('/v1/customers')).toHaveLength(1)
    expect(s.of('/v1/customers')[0].params).toMatchObject({ email: 'vendeur@example.test' })
    expect(tables.market_customers).toHaveLength(1)
    expect(tables.market_invoices.map(i => i.party)).toEqual(['seller'])
    expect(order.invoice_error ?? null).toBeNull()
  })
})
