// Tiroir Market — le moteur des commandes : paiement reçu, expédition,
// réception, litige, libération des fonds, remboursement, échéances.
//
// Chaque étape :
//   1. relit la commande et vérifie son statut ;
//   2. fait l'appel Stripe avec une clé d'idempotence dérivée de la
//      commande (un transfert ou un remboursement rejoué ne part qu'une fois) ;
//   3. change le statut en base « si le statut est toujours X » (deux
//      exécutions concurrentes : une seule gagne) ; la base valide la
//      transition et la journalise (déclencheurs de market.sql) ;
//   4. met en file les e-mails (clé unique : jamais deux fois le même).
//
// La base est derrière MarketStore : la route et le cron passent
// l'implémentation Supabase (store.ts), les tests une implémentation en
// mémoire (web/__tests__/marketEngine.test.ts).
import type { StripeCall } from '../stripe/api'
import type { MarketConfig } from './config'
import { orderAmounts, parseSnapshot, type OrderAmounts } from './fees'
import { dueAction, releaseAtFrom, shipByFrom, type OrderStatus } from './rules'
import { HAND_DAYS } from './saleRules'
import {
  chargeOfPaymentIntent, commissionCreditNote, commissionInvoice, refundBuyer, reverseTransfer, transferToSeller, type PaidSession,
} from './stripe'

export type Actor = 'buyer' | 'seller' | 'admin' | 'cron' | 'stripe' | 'system'

export type OrderRecord = {
  id: string
  /** Don de l'acheteur à une association (lib/charity.ts), en plus du total ; 0 sans don. Absent des anciens tests. */
  donation_cents?: number | null
  /** Nul pour une vente de Tiroir payée en ligne (offre, enchère, prix affiché : lib/market/sales.ts). */
  listing_id: string | null
  /** 'market' (annonce du Market) ou la vente d'où vient la commande. Absent des anciens tests. */
  source?: 'market' | 'offer' | 'auction' | 'fixed'
  buyer_id: string
  seller_id: string
  stripe_mode: 'test' | 'live'
  rank: number
  status: OrderStatus
  hand_delivery: boolean
  fee_snapshot: unknown
  price_cents: number
  shipping_cents: number
  buyer_total_cents: number | null
  seller_net_cents: number | null
  payment_intent_id: string | null
  charge_id: string | null
  transfer_id: string | null
  refund_id: string | null
  card_dispute_id: string | null
  pay_by: string
  paid_at: string | null
  ship_by: string | null
  shipped_at: string | null
  release_at: string | null
  released_at: string | null
}

export type OrderPatch = Partial<Omit<OrderRecord, 'id' | 'listing_id' | 'buyer_id' | 'seller_id'>> & Record<string, unknown>

export type Notification = { key: string; userId: string; kind: NotificationKind; payload?: Record<string, unknown> }
export type NotificationKind =
  | 'outbid' | 'won' | 'ended_sold' | 'ended_unsold' | 'second_chance' | 'payment_expired'
  | 'paid_buyer' | 'paid_seller' | 'shipped' | 'received_seller' | 'funds_released'
  | 'refunded_buyer' | 'refunded_seller' | 'dispute_seller' | 'dispute_decided'
  | 'tax_request' | 'tax_reminder' | 'tax_held' | 'tax_recap'
  | 'sale_invoice'

export interface MarketStore {
  getOrder(id: string): Promise<OrderRecord | null>
  /** Écrit le patch seulement si le statut est toujours `from`. Vrai si la ligne a changé. */
  updateOrder(id: string, from: OrderStatus, patch: OrderPatch, actor: Actor, note?: string): Promise<boolean>
  /** Écrit des champs sans changer le statut (identifiants Stripe, erreurs). */
  annotateOrder(id: string, patch: Record<string, unknown>): Promise<void>
  hasOpenDispute(orderId: string): Promise<boolean>
  closeOpenDisputes(orderId: string, decision: 'release' | 'refund', by: string | null, note: string | null): Promise<void>
  sellerAccount(userId: string, mode: 'test' | 'live'): Promise<string | null>
  /**
   * Client Stripe d'un membre, pour ses factures de commission. Avec `stripe`,
   * créé s'il n'existe pas : un vendeur qui n'a jamais enregistré de carte
   * n'en a pas (sans quoi sa facture n'était jamais émise).
   */
  customerOf(userId: string, mode: 'test' | 'live', stripe?: StripeCall): Promise<string | null>
  /** Listing et objet suivent la commande : vendu, ou remis en vente possible. */
  listingSold(order: OrderRecord, at: string): Promise<void>
  listingBackToSeller(order: OrderRecord): Promise<void>
  /** Commandes dont une échéance peut être passée (le moteur trie). */
  dueOrders(now: string): Promise<OrderRecord[]>
  closeDue(paymentHours: number): Promise<{ listing_id: string; order_id: string | null; outcome: 'won' | 'unsold' }[]>
  expireOrder(id: string, paymentHours: number): Promise<{ expired: boolean; next_order: string | null }>
  listingInfo(listingId: string): Promise<{ seller_id: string; title: string; bidders: string[] } | null>
  saveInvoice(orderId: string, party: 'seller' | 'buyer', inv: { id: string; number: string | null; htCents: number; vatCents: number; hostedUrl: string | null; pdfUrl: string | null }): Promise<void>
  hasInvoice(orderId: string, party: 'seller' | 'buyer'): Promise<boolean>
  /** Factures de commission de la commande pas encore annulées par un avoir. */
  invoicesToCredit(orderId: string): Promise<{ party: 'seller' | 'buyer'; stripe_invoice_id: string }[]>
  saveCreditNote(orderId: string, party: 'seller' | 'buyer', note: { id: string; number: string | null; pdfUrl: string | null }): Promise<void>
  /** DAC7 : versements retenus tant que le vendeur n'a pas donné ses informations fiscales (après deux relances). */
  payoutHeld(sellerId: string): Promise<boolean>
  purgeAddresses(now: string): Promise<number>
  enqueue(n: Notification): Promise<void>
  /** Vente de Tiroir facturée par le vendeur : avoir au remboursement (saleInvoiceServer). */
  creditSaleInvoice?(orderId: string): Promise<void>
}

export type EngineDeps = {
  store: MarketStore
  stripe: StripeCall
  cfg: MarketConfig
  taxRateId: string | null
  now?: () => number
}

/** Vente de Tiroir payée en ligne et remise en main propre : délai pour se retrouver, en jours (saleRules). */
export { HAND_DAYS }

const nowOf = (d: EngineDeps) => (d.now ? d.now() : Date.now())
const iso = (ms: number) => new Date(ms).toISOString()

export class MarketError extends Error {
  constructor(readonly code: string) { super(code) }
}

/** Montants d'une commande, depuis les taux figés sur l'annonce. */
export function amountsOf(o: Pick<OrderRecord, 'price_cents' | 'shipping_cents' | 'fee_snapshot'>): OrderAmounts {
  const snap = parseSnapshot(o.fee_snapshot)
  if (!snap) throw new MarketError('FEE_SNAPSHOT')
  return orderAmounts(o.price_cents, o.shipping_cents, snap)
}

/** Colonnes de montants à écrire sur la commande. */
export function amountColumns(a: OrderAmounts): Record<string, number> {
  return {
    buyer_fee_ht_cents: a.buyerFeeHtCents, buyer_fee_vat_cents: a.buyerFeeVatCents,
    seller_fee_ht_cents: a.sellerFeeHtCents, seller_fee_vat_cents: a.sellerFeeVatCents,
    buyer_total_cents: a.buyerTotalCents, seller_net_cents: a.sellerNetCents,
  }
}

// ── Paiement reçu (webhook) ─────────────────────────────────────────
export async function markPaid(d: EngineDeps, paid: PaidSession): Promise<string> {
  const order = await d.store.getOrder(paid.orderId)
  if (!order) return 'commande inconnue'
  if (order.payment_intent_id === paid.paymentIntent && order.status !== 'en_attente_paiement') return 'déjà enregistré'
  const amounts = amountsOf(order)
  // Le don à une association (lib/charity.ts) s'ajoute au total ; il ne change ni la commission ni la part du vendeur.
  const expected = amounts.buyerTotalCents + (order.donation_cents ?? 0)
  // Payé trop tard (commande expirée entre-temps) ou payé deux fois : on rend l'argent.
  if (order.status !== 'en_attente_paiement' || paid.amountTotal !== expected) {
    const why = order.status !== 'en_attente_paiement' ? `paiement reçu au statut ${order.status}` : `montant ${paid.amountTotal} ≠ ${expected}`
    await refundBuyer(d.stripe, `${order.id}-${paid.paymentIntent}`, paid.paymentIntent, why)
    console.warn(`[market] ${order.id} : ${why} → remboursé`)
    return `remboursé (${why})`
  }
  const now = nowOf(d)
  const ok = await d.store.updateOrder(order.id, 'en_attente_paiement', {
    status: 'paye',
    ...amountColumns(amounts),
    checkout_session_id: paid.sessionId,
    payment_intent_id: paid.paymentIntent,
    charge_id: paid.chargeId,
    amount_paid_cents: paid.amountTotal,
    shipping_address: paid.shippingAddress,
    paid_at: iso(now),
    // Remise en main propre : le temps de se retrouver (14 jours) ; envoi postal : shipDays.
    ship_by: order.hand_delivery && order.source && order.source !== 'market' ? iso(now + HAND_DAYS * 86_400_000) : shipByFrom(now, d.cfg),
  }, 'stripe')
  if (!ok) return 'déjà traité'
  await d.store.listingSold(order, iso(now))
  await d.store.enqueue({ key: `paid_buyer:${order.id}`, userId: order.buyer_id, kind: 'paid_buyer', payload: { orderId: order.id } })
  await d.store.enqueue({ key: `paid_seller:${order.id}`, userId: order.seller_id, kind: 'paid_seller', payload: { orderId: order.id } })
  return 'payée'
}

// ── Expédition, réception, litige ───────────────────────────────────
export async function declareShipment(d: EngineDeps, order: OrderRecord, sellerId: string): Promise<void> {
  if (order.seller_id !== sellerId) throw new MarketError('NOT_SELLER')
  const now = nowOf(d)
  const ok = await d.store.updateOrder(order.id, 'paye', {
    status: 'expedie', shipped_at: iso(now), release_at: releaseAtFrom(now, d.cfg),
  }, 'seller')
  if (!ok) throw new MarketError('BAD_STATUS')
  await d.store.enqueue({ key: `shipped:${order.id}`, userId: order.buyer_id, kind: 'shipped', payload: { orderId: order.id } })
}

/** « J'ai bien reçu le colis » : la libération part tout de suite. */
export async function confirmReceived(d: EngineDeps, order: OrderRecord, buyerId: string): Promise<void> {
  if (order.buyer_id !== buyerId) throw new MarketError('NOT_BUYER')
  if (order.status !== 'paye' && order.status !== 'expedie') throw new MarketError('BAD_STATUS')
  const ok = await d.store.updateOrder(order.id, order.status, { status: 'recu', received_at: iso(nowOf(d)) }, 'buyer')
  if (!ok) throw new MarketError('BAD_STATUS')
  await d.store.enqueue({ key: `received_seller:${order.id}`, userId: order.seller_id, kind: 'received_seller', payload: { orderId: order.id } })
  const fresh = await d.store.getOrder(order.id)
  if (fresh) await releaseFunds(d, fresh, 'buyer')
}

/** Litige ouvert par l'acheteur tant que les fonds ne sont pas versés : la libération est suspendue. */
export async function markDisputed(d: EngineDeps, order: OrderRecord, buyerId: string): Promise<void> {
  if (order.buyer_id !== buyerId) throw new MarketError('NOT_BUYER')
  if (!['paye', 'expedie', 'recu'].includes(order.status)) throw new MarketError('BAD_STATUS')
  const ok = await d.store.updateOrder(order.id, order.status, { status: 'litige' }, 'buyer')
  if (!ok) throw new MarketError('BAD_STATUS')
  await d.store.enqueue({ key: `dispute_seller:${order.id}`, userId: order.seller_id, kind: 'dispute_seller', payload: { orderId: order.id } })
}

// ── Libération des fonds ────────────────────────────────────────────
export async function releaseFunds(d: EngineDeps, order: OrderRecord, actor: Actor, note?: string): Promise<'released' | 'already' | 'held'> {
  if (order.status === 'fonds_verses') return 'already'
  if (!['expedie', 'recu', 'litige'].includes(order.status)) throw new MarketError('BAD_STATUS')
  // DAC7 (CGI art. 1649 ter A) : versement retenu, même par l'admin, jusqu'aux
  // informations fiscales ; la commande reste due et part au passage suivant.
  if (!order.transfer_id && await d.store.payoutHeld(order.seller_id)) return 'held'
  if (order.status === 'litige' && actor !== 'admin') throw new MarketError('DISPUTED')
  if (order.card_dispute_id && actor !== 'admin') throw new MarketError('CARD_DISPUTE')
  const destination = await d.store.sellerAccount(order.seller_id, order.stripe_mode)
  if (!destination) throw new MarketError('NO_SELLER_ACCOUNT')
  if (!order.payment_intent_id) throw new MarketError('NOT_PAID')
  const amounts = amountsOf(order)
  const chargeId = order.charge_id ?? await chargeOfPaymentIntent(d.stripe, order.payment_intent_id)
  if (!chargeId) throw new MarketError('NO_CHARGE')

  const transferId = order.transfer_id ?? await transferToSeller(d.stripe, {
    orderId: order.id, amountCents: amounts.sellerNetCents, destination, chargeId,
    description: `Tiroir Market — vente ${order.id.slice(0, 8)}`,
  })
  // Noté tout de suite : si l'étape suivante échoue, le transfert n'est pas refait.
  if (!order.transfer_id) await d.store.annotateOrder(order.id, { transfer_id: transferId, charge_id: chargeId })

  const now = nowOf(d)
  const ok = await d.store.updateOrder(order.id, order.status, {
    status: 'fonds_verses', transfer_id: transferId, charge_id: chargeId, released_at: iso(now),
    purge_after: iso(now + d.cfg.addressRetentionDays * 86_400_000),
  }, actor, note)
  if (!ok) return 'already'
  if (order.status === 'litige') await d.store.closeOpenDisputes(order.id, 'release', null, note ?? null)
  await issueInvoices(d, order, amounts)
  await d.store.enqueue({ key: `funds_released:${order.id}`, userId: order.seller_id, kind: 'funds_released', payload: { orderId: order.id } })
  if (order.status === 'litige') await d.store.enqueue({ key: `dispute_decided:${order.id}`, userId: order.buyer_id, kind: 'dispute_decided', payload: { orderId: order.id, decision: 'release' } })
  return 'released'
}

/** Factures de commission (vendeur, acheteur). Une erreur n'empêche pas le versement : elle est notée pour l'admin. */
/**
 * Vente remboursée après versement : la commission, déjà facturée, est rendue.
 * Chaque facture de la commande est annulée par un avoir (une seule fois :
 * enregistré, et clé d'idempotence chez Stripe). Une erreur ne bloque pas le
 * remboursement : elle est notée sur la commande (back-office) et l'avoir est
 * retenté si le remboursement repasse (webhook rejoué, clic de l'admin).
 */
async function creditInvoices(d: EngineDeps, order: OrderRecord): Promise<void> {
  // Facture du vendeur à l'acheteur : annulée par un avoir (jamais bloquant).
  if (d.store.creditSaleInvoice) await d.store.creditSaleInvoice(order.id).catch(e => console.error(`[market] avoir de vente ${order.id}`, (e as Error).message))
  const errors: string[] = []
  for (const inv of await d.store.invoicesToCredit(order.id)) {
    try {
      const note = await commissionCreditNote(d.stripe, {
        orderId: order.id, party: inv.party, invoiceId: inv.stripe_invoice_id,
        memo: `Vente ${order.id.slice(0, 8)} remboursée : commission rendue.`,
      })
      await d.store.saveCreditNote(order.id, inv.party, note)
    } catch (e) {
      errors.push(`avoir ${inv.party}: ${(e as Error).message}`)
    }
  }
  if (errors.length) {
    console.error(`[market] avoirs ${order.id}`, errors)
    await d.store.annotateOrder(order.id, { invoice_error: errors.join(' | ').slice(0, 500) })
  }
}

async function issueInvoices(d: EngineDeps, order: OrderRecord, a: OrderAmounts): Promise<void> {
  const parties: { party: 'seller' | 'buyer'; userId: string; ht: number; label: string }[] = [
    { party: 'seller', userId: order.seller_id, ht: a.sellerFeeHtCents, label: 'Commission Tiroir Market (vendeur)' },
    { party: 'buyer', userId: order.buyer_id, ht: a.buyerFeeHtCents, label: 'Frais de service Tiroir Market (acheteur)' },
  ]
  const errors: string[] = []
  for (const p of parties) {
    if (p.ht <= 0 || await d.store.hasInvoice(order.id, p.party)) continue
    try {
      const customer = await d.store.customerOf(p.userId, order.stripe_mode, d.stripe)
      if (!customer) throw new Error('client Stripe absent')
      const inv = await commissionInvoice(d.stripe, {
        orderId: order.id, party: p.party, customer, htCents: p.ht, taxRateId: d.cfg.vatBps > 0 ? d.taxRateId : null, // franchise : pas de TVA sur la facture
        description: `${p.label} — vente ${order.id.slice(0, 8)}`,
      })
      await d.store.saveInvoice(order.id, p.party, inv)
    } catch (e) {
      errors.push(`${p.party}: ${(e as Error).message}`)
    }
  }
  if (errors.length) {
    console.error(`[market] factures ${order.id}`, errors)
    await d.store.annotateOrder(order.id, { invoice_error: errors.join(' | ').slice(0, 500) })
  }
}

// ── Remboursement ───────────────────────────────────────────────────
/**
 * Remboursement intégral de l'acheteur, commission comprise. Après un
 * versement (décision de l'admin seulement), le transfert est d'abord
 * annulé (reversal).
 */
export async function refundOrder(d: EngineDeps, order: OrderRecord, actor: Actor, reason: string): Promise<'refunded' | 'already'> {
  if (order.status === 'rembourse') { await creditInvoices(d, order); return 'already' }
  if (!['paye', 'expedie', 'recu', 'litige', 'fonds_verses'].includes(order.status)) throw new MarketError('BAD_STATUS')
  if (order.status === 'fonds_verses' && actor !== 'admin') throw new MarketError('ALREADY_RELEASED')
  if (!order.payment_intent_id) throw new MarketError('NOT_PAID')
  if (order.transfer_id) await reverseTransfer(d.stripe, order.id, order.transfer_id)
  const refundId = order.refund_id ?? await refundBuyer(d.stripe, order.id, order.payment_intent_id, reason)
  if (!order.refund_id) await d.store.annotateOrder(order.id, { refund_id: refundId })
  const now = nowOf(d)
  const ok = await d.store.updateOrder(order.id, order.status, {
    status: 'rembourse', refund_id: refundId, refunded_at: iso(now),
    purge_after: iso(now + d.cfg.addressRetentionDays * 86_400_000),
  }, actor, reason)
  if (!ok) return 'already'
  if (order.status === 'litige') await d.store.closeOpenDisputes(order.id, 'refund', null, reason)
  await creditInvoices(d, order)
  await d.store.listingBackToSeller(order)
  await d.store.enqueue({ key: `refunded_buyer:${order.id}`, userId: order.buyer_id, kind: 'refunded_buyer', payload: { orderId: order.id } })
  await d.store.enqueue({ key: `refunded_seller:${order.id}`, userId: order.seller_id, kind: 'refunded_seller', payload: { orderId: order.id } })
  return 'refunded'
}

// ── Échéances (cron) ────────────────────────────────────────────────
export type TickReport = { closed: number; won: number; expired: number; refunded: number; released: number; held: number; purged: number; errors: string[] }

/** Notifications d'une clôture : gagnant, vendeur, enchérisseurs. */
async function notifyClosing(d: EngineDeps, listingId: string | null, orderId: string | null): Promise<void> {
  if (!listingId) {
    // Vente de Tiroir : seul le membre suivant est prévenu (« la vente peut être à toi »).
    const next = orderId ? await d.store.getOrder(orderId) : null
    if (next) await d.store.enqueue({ key: `won:${next.id}`, userId: next.buyer_id, kind: 'second_chance', payload: { orderId: next.id } })
    return
  }
  const info = await d.store.listingInfo(listingId)
  if (!info) return
  if (!orderId) {
    await d.store.enqueue({ key: `ended_unsold:${listingId}`, userId: info.seller_id, kind: 'ended_unsold', payload: { listingId } })
    return
  }
  const order = await d.store.getOrder(orderId)
  if (!order) return
  await d.store.enqueue({ key: `won:${orderId}`, userId: order.buyer_id, kind: order.rank > 1 ? 'second_chance' : 'won', payload: { orderId } })
  if (order.rank === 1) await d.store.enqueue({ key: `ended_sold:${listingId}`, userId: info.seller_id, kind: 'ended_sold', payload: { listingId, orderId } })
}

export async function tick(d: EngineDeps): Promise<TickReport> {
  const report: TickReport = { closed: 0, won: 0, expired: 0, refunded: 0, released: 0, held: 0, purged: 0, errors: [] }
  const fail = (what: string, e: unknown) => report.errors.push(`${what}: ${(e as Error).message}`)

  // 1. Clôtures.
  try {
    for (const c of await d.store.closeDue(d.cfg.paymentHours)) {
      report.closed++
      if (c.outcome === 'won') report.won++
      await notifyClosing(d, c.listing_id, c.order_id).catch(e => fail(`notification ${c.listing_id}`, e))
    }
  } catch (e) { fail('clôture', e) }

  // 2. Échéances des commandes.
  const now = nowOf(d)
  let due: OrderRecord[] = []
  try { due = await d.store.dueOrders(iso(now)) } catch (e) { fail('échéances', e) }
  for (const order of due) {
    try {
      const action = dueAction({ ...order, hasOpenDispute: await d.store.hasOpenDispute(order.id) }, now)
      if (action === 'expire') {
        const r = await d.store.expireOrder(order.id, d.cfg.paymentHours)
        if (!r.expired) continue
        report.expired++
        await d.store.enqueue({ key: `payment_expired:${order.id}`, userId: order.buyer_id, kind: 'payment_expired', payload: { orderId: order.id } })
        await notifyClosing(d, order.listing_id, r.next_order)
      } else if (action === 'refund_not_shipped') {
        if (await refundOrder(d, order, 'cron', 'non expédié dans le délai') === 'refunded') report.refunded++
      } else if (action === 'release') {
        const r = await releaseFunds(d, order, 'cron', 'libération automatique')
        if (r === 'released') report.released++
        else if (r === 'held') report.held++
      }
    } catch (e) { fail(`commande ${order.id}`, e) }
  }

  // 3. Adresses de livraison effacées après la clôture des commandes.
  try { report.purged = await d.store.purgeAddresses(iso(now)) } catch (e) { fail('purge', e) }
  return report
}

// ── Décisions de l'admin ────────────────────────────────────────────
/**
 * Le vendeur rembourse lui-même l'acheteur (objet introuvable, abîmé, ou il
 * donne raison à l'acheteur pendant un litige) : tant que rien ne lui a été
 * versé. Remboursement intégral (prix + port) ; Tiroir rend sa commission.
 */
export async function sellerRefund(d: EngineDeps, order: OrderRecord, sellerId: string): Promise<'refunded' | 'already'> {
  if (order.seller_id !== sellerId) throw new MarketError('NOT_SELLER')
  if (order.status === 'rembourse') return 'already'
  if (!['paye', 'expedie', 'litige'].includes(order.status)) throw new MarketError('BAD_STATUS')
  return refundOrder(d, order, 'seller', 'remboursé par le vendeur')
}

/**
 * Remboursement fait hors de Tiroir (tableau de bord Stripe) : noté sur la
 * commande, et si le vendeur avait déjà été payé, son versement est repris
 * (Tiroir ne paie pas deux fois : 3 000 € rendus à l'acheteur, 2 850 € repris
 * au vendeur, la commission de 150 € rendue avec). Objet de nouveau en vente,
 * e-mails aux deux.
 */
export async function noteExternalRefund(d: EngineDeps, order: OrderRecord, refundId: string | null): Promise<'noted' | 'already' | 'ignored'> {
  if (order.status === 'rembourse') { await creditInvoices(d, order); return 'already' }
  if (!['paye', 'expedie', 'recu', 'litige', 'fonds_verses'].includes(order.status)) return 'ignored'
  if (order.transfer_id) await reverseTransfer(d.stripe, order.id, order.transfer_id)
  const now = nowOf(d)
  const ok = await d.store.updateOrder(order.id, order.status, {
    status: 'rembourse', refund_id: order.refund_id ?? refundId, refunded_at: iso(now),
    purge_after: iso(now + d.cfg.addressRetentionDays * 86_400_000),
  }, 'stripe', 'remboursé depuis le tableau de bord Stripe')
  if (!ok) return 'already'
  if (order.status === 'litige') await d.store.closeOpenDisputes(order.id, 'refund', null, 'remboursé depuis Stripe')
  await creditInvoices(d, order)
  await d.store.listingBackToSeller(order)
  await d.store.enqueue({ key: `refunded_buyer:${order.id}`, userId: order.buyer_id, kind: 'refunded_buyer', payload: { orderId: order.id } })
  await d.store.enqueue({ key: `refunded_seller:${order.id}`, userId: order.seller_id, kind: 'refunded_seller', payload: { orderId: order.id } })
  return 'noted'
}

export async function adminDecide(d: EngineDeps, orderId: string, decision: 'release' | 'refund', note: string): Promise<string> {
  const order = await d.store.getOrder(orderId)
  if (!order) throw new MarketError('NOT_FOUND')
  return decision === 'release' ? releaseFunds(d, order, 'admin', note) : refundOrder(d, order, 'admin', note || 'décision de l’admin')
}
