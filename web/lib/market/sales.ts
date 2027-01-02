// Paiement en ligne des ventes de Tiroir — côté serveur (clé service).
//
// Une vente se paie en ligne quand elle a un acheteur désigné et un prix :
//   · offre acceptée          → l'acheteur du fil de l'offre ;
//   · enchère gagnée          → le gagnant (puis le second, s'il ne paie pas) ;
//   · prix affiché (« Acheter maintenant ») → le premier qui paie.
// Elle devient une commande du Market (market_orders, source offer /
// auction / fixed) : le moteur (engine.ts) fait le reste — paiement reçu,
// versement retenu jusqu'à la remise, remboursement.
//
// Tant que le vendeur n'a pas activé « Recevoir les paiements en ligne »
// (compte Stripe actif, et compte ouvert au Market), rien ne change : la
// vente se règle en main propre. Règles pures : saleRules.ts.
import { CHARITY, donationColumns, donationPercentOf } from '../charity'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { StripeCall } from '../stripe/api'
import { stripeClient } from '../stripe/api'
import { outcome, type BidRow } from '../auction'
import { loadAuctionByToken, type AuctionRecord } from '../auctionServer'
import { loadOfferTarget } from '../offerServer'
import { formatAmount, openPurchaseThread, openWinnerThread } from '../messagingServer'
import { COPIES, fill } from '../../locales'
import { localePrefix, type Locale } from '../localeRouting'
import { marketAllowed } from './access'
import { marketConfig, marketStripeEnv, type MarketConfig, type MarketStripeEnv } from './config'
import { amountsOf, markDisputed, MarketError, type EngineDeps, type OrderRecord } from './engine'
import { alertFounder } from './alerts'
import { DISPUTE_MAX, isDisputeReason } from './rules'
import { orderAmounts, snapshotOf } from './fees'
import { loadSeller } from './server'
import { afterGone } from '../saleLock'
import { sellerStatus, checkoutExpiry } from './stripe'
import { deliveryOf, nextBidder, payBlock, payByOf, toCents, type PayBlock, type SaleSource } from './saleRules'
import { sellerInvoices } from './saleInvoiceServer'
import { NO_SHIPPING, ZONE_COUNTRIES, type ShippingRates, type ShipZone } from './shippingZones'

export const LIVE = ['en_attente_paiement', 'paye', 'expedie', 'recu', 'litige'] as const
const SALE_ORDER_COLUMNS = 'id, source, object_id, sale_offer_id, auction_id, title, listing_id, buyer_id, seller_id, stripe_mode, rank, status, hand_delivery, shipping_zone, fee_snapshot, price_cents, shipping_cents, buyer_total_cents, seller_net_cents, payment_intent_id, charge_id, transfer_id, refund_id, card_dispute_id, pay_by, paid_at, ship_by, shipped_at, release_at, released_at, checkout_session_id, checkout_url, checkout_expires_at, created_at, donation_cents'

export type SaleOrder = OrderRecord & {
  source: SaleSource | 'market'
  object_id: string | null
  sale_offer_id: string | null
  auction_id: string | null
  title: string | null
  /** Zone d'envoi payée ; null : main propre, ou commande d'avant les zones (France). */
  shipping_zone?: ShipZone | null
  checkout_session_id: string | null
  checkout_url: string | null
  checkout_expires_at: string | null
  created_at: string
}

export type SaleRef =
  | { source: 'offer'; offerId: string }
  | { source: 'auction'; token: string }
  | { source: 'fixed'; shareToken: string; objectId: string }
  /** Reprendre le paiement d'une commande déjà ouverte (page /achats/<id>). */
  | { source: 'order'; orderId: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Lit la référence d'une vente envoyée par le navigateur. */
export function parseSaleRef(body: Record<string, unknown>): SaleRef | null {
  if (body.source === 'offer' && typeof body.offerId === 'string' && UUID.test(body.offerId)) return { source: 'offer', offerId: body.offerId }
  if (body.source === 'auction' && typeof body.token === 'string' && /^[a-z0-9]{6,32}$/.test(body.token)) return { source: 'auction', token: body.token }
  if (body.source === 'order' && typeof body.orderId === 'string' && UUID.test(body.orderId)) return { source: 'order', orderId: body.orderId }
  if (body.source === 'fixed' && typeof body.shareToken === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(body.shareToken)
    && typeof body.objectId === 'string' && UUID.test(body.objectId)) return { source: 'fixed', shareToken: body.shareToken, objectId: body.objectId }
  return null
}

/** Paiement en ligne configuré sur ce serveur (clés Stripe du Market). */
export function salesPayments(): { env: MarketStripeEnv; cfg: MarketConfig } | null {
  const env = marketStripeEnv()
  return env ? { env, cfg: marketConfig() } : null
}

/** Le vendeur peut-il être payé en ligne ? Compte ouvert au Market et compte Stripe actif. */
export async function sellerPayable(admin: SupabaseClient, env: MarketStripeEnv, sellerId: string): Promise<boolean> {
  if (!(await marketAllowed(admin, sellerId))) return false
  return sellerStatus(await loadSeller(admin, sellerId, env.mode)) === 'active'
}

/** Port fixé par le vendeur pour cet objet, zone par zone (null : pas d'envoi dans la zone). */
export async function shippingOf(admin: SupabaseClient, objectId: string | null): Promise<ShippingRates> {
  if (!objectId) return NO_SHIPPING
  const { data } = await admin.from('market_sale_settings').select('shipping_cents, shipping_eu_cents, shipping_world_cents').eq('object_id', objectId).maybeSingle()
  const n = (v: unknown) => typeof v === 'number' ? v : null
  return { fr: n(data?.shipping_cents), eu: n(data?.shipping_eu_cents), world: n(data?.shipping_world_cents) }
}

export async function saveShipping(admin: SupabaseClient, sellerId: string, objectId: string, rates: ShippingRates): Promise<boolean> {
  const { data: o } = await admin.from('objects').select('user_id').eq('id', objectId).maybeSingle()
  if (!o || o.user_id !== sellerId) return false
  const { error } = await admin.from('market_sale_settings')
    .upsert({
      object_id: objectId, seller_id: sellerId, shipping_cents: rates.fr, shipping_eu_cents: rates.eu, shipping_world_cents: rates.world,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'object_id' })
  if (error) console.error('[ventes] port', error.message)
  return !error
}

export async function getSaleOrder(admin: SupabaseClient, id: string): Promise<SaleOrder | null> {
  if (!UUID.test(id)) return null
  const { data } = await admin.from('market_orders').select(SALE_ORDER_COLUMNS).eq('id', id).maybeSingle()
  return (data as SaleOrder | null) ?? null
}

async function liveOrder(admin: SupabaseClient, column: 'sale_offer_id' | 'auction_id' | 'object_id', id: string): Promise<SaleOrder | null> {
  const { data } = await admin.from('market_orders').select(SALE_ORDER_COLUMNS)
    .eq(column, id).neq('source', 'market').in('status', [...LIVE]).order('created_at', { ascending: false }).limit(1)
  return ((data ?? [])[0] as SaleOrder | undefined) ?? null
}

/** Les commandes d'un compte, acheteur ou vendeur (Mes ventes). */
export async function ordersOf(admin: SupabaseClient, userId: string): Promise<SaleOrder[]> {
  const { data } = await admin.from('market_orders').select(SALE_ORDER_COLUMNS)
    .neq('source', 'market').or(`buyer_id.eq.${userId},seller_id.eq.${userId}`)
    .neq('status', 'expire').order('created_at', { ascending: false }).limit(50)
  return (data ?? []) as SaleOrder[]
}

// ── Ce qui est à vendre, et à qui ─────────────────────────────────────

export type Sale = {
  source: SaleSource
  title: string
  priceCents: number
  currency: string
  sellerId: string
  /** L'acheteur désigné ; null au prix affiché (le premier qui paie). */
  buyerId: string | null
  objectId: string | null
  offerId: string | null
  auctionId: string | null
  /** Commande vivante de cette vente, s'il y en a une. */
  order: SaleOrder | null
}

type SaleError = 'NOT_FOUND' | 'NOT_BUYER' | 'NOT_AVAILABLE' | 'OWN_SALE'

async function auctionBids(admin: SupabaseClient, auctionId: string): Promise<BidRow[]> {
  const { data } = await admin.from('auction_bids').select('id, bidder_id, amount, created_at').eq('auction_id', auctionId).limit(2000)
  return (data ?? []).map(b => ({ id: b.id as string, bidder_id: b.bidder_id as string, amount: Number(b.amount), created_at: b.created_at as string }))
}

async function offerSale(admin: SupabaseClient, offerId: string): Promise<Sale | null> {
  const { data: offer } = await admin.from('sale_offers').select('id, thread_id, object_id, amount, currency, status').eq('id', offerId).maybeSingle()
  if (!offer || offer.status !== 'accepted') return null
  const [{ data: people }, { data: object }] = await Promise.all([
    admin.from('thread_participants').select('role, user_id').eq('thread_id', offer.thread_id),
    admin.from('objects').select('title, user_id').eq('id', offer.object_id).maybeSingle(),
  ])
  const seller = (people ?? []).find(p => p.role === 'seller')?.user_id as string | undefined
  const buyer = (people ?? []).find(p => p.role === 'buyer')?.user_id as string | undefined
  if (!seller || !object || object.user_id !== seller) return null
  return {
    source: 'offer', title: (object.title as string | null) ?? 'Tiroir', priceCents: toCents(Number(offer.amount)),
    currency: offer.currency as string, sellerId: seller, buyerId: buyer ?? null,
    objectId: offer.object_id as string, offerId: offer.id as string, auctionId: null,
    order: await liveOrder(admin, 'sale_offer_id', offer.id as string),
  }
}

async function auctionSale(admin: SupabaseClient, auction: AuctionRecord, now: number): Promise<Sale | null> {
  const bids = await auctionBids(admin, auction.id)
  const result = outcome(auction, bids, now)
  if (result.state !== 'won' || !result.winner) return null
  const order = await liveOrder(admin, 'auction_id', auction.id)
  // Le gagnant ; ou, s'il n'a pas payé, le membre à qui la vente a été proposée ensuite.
  const { data: last } = await admin.from('market_orders').select('buyer_id, price_cents, rank')
    .eq('auction_id', auction.id).order('rank', { ascending: false }).limit(1)
  const current = order ?? null
  const lastAsked = (last ?? [])[0] as { buyer_id: string; price_cents: number } | undefined
  return {
    source: 'auction', title: auction.title, currency: auction.currency, sellerId: auction.user_id,
    priceCents: current ? current.price_cents : lastAsked ? lastAsked.price_cents : toCents(result.winner.amount),
    buyerId: current ? current.buyer_id : lastAsked ? null : result.winner.bidder_id,
    objectId: auction.object_ids[0] ?? null, offerId: null, auctionId: auction.id, order: current,
  }
}

async function fixedSale(admin: SupabaseClient, shareToken: string, objectId: string): Promise<Sale | null> {
  const target = await loadOfferTarget(admin, shareToken, objectId)
  if (!target.ok || target.target.closed || target.target.reserved || target.target.auctionToken) return null
  const { data: o } = await admin.from('objects').select('status, sale_price, sale_price_lot, quantity').eq('id', objectId).maybeSingle()
  if (!o || o.status !== 'for_sale') return null
  const lot = o.sale_price_lot !== null && o.sale_price_lot !== undefined ? Number(o.sale_price_lot)
    : o.sale_price !== null && o.sale_price !== undefined ? Number(o.sale_price) * (Number(o.quantity) || 1) : null
  if (!lot || lot <= 0) return null
  return {
    source: 'fixed', title: target.target.title, priceCents: toCents(lot), currency: target.target.currency,
    sellerId: target.target.sellerId, buyerId: null, objectId, offerId: null, auctionId: null,
    order: await liveOrder(admin, 'object_id', objectId),
  }
}

export async function loadSale(admin: SupabaseClient, ref: SaleRef, now: number = Date.now()): Promise<Sale | null> {
  if (ref.source === 'order') {
    const o = await getSaleOrder(admin, ref.orderId)
    if (!o || o.source === 'market') return null
    return {
      source: o.source, title: o.title ?? 'Tiroir', priceCents: o.price_cents, currency: 'EUR', sellerId: o.seller_id,
      buyerId: o.buyer_id, objectId: o.object_id, offerId: o.sale_offer_id, auctionId: o.auction_id,
      order: (LIVE as readonly string[]).includes(o.status) ? o : null,
    }
  }
  if (ref.source === 'offer') return offerSale(admin, ref.offerId)
  if (ref.source === 'auction') {
    const auction = await loadAuctionByToken(admin, ref.token)
    return auction ? auctionSale(admin, auction, now) : null
  }
  return fixedSale(admin, ref.shareToken, ref.objectId)
}

export type PayState =
  | { can: false; why: PayBlock | SaleError | 'OFF' }
  | { can: true; sale: Sale; shipping: ShippingRates; sellerNetCents: number }

/**
 * Ce que voit ce compte : peut-il payer cette vente en ligne, et pourquoi
 * pas. Le bouton « Payer » n'apparaît que si `can` est vrai.
 */
export async function payState(admin: SupabaseClient, ref: SaleRef, viewerId: string | null, now: number = Date.now()): Promise<PayState> {
  const pay = salesPayments()
  if (!pay) return { can: false, why: 'OFF' }
  const sale = await loadSale(admin, ref, now)
  if (!sale) return { can: false, why: 'NOT_FOUND' }
  if (viewerId && viewerId === sale.sellerId) return { can: false, why: 'OWN_SALE' }
  if (sale.order && viewerId !== sale.order.buyer_id) return { can: false, why: 'NOT_AVAILABLE' }
  if (!sale.order && sale.buyerId && viewerId && viewerId !== sale.buyerId) return { can: false, why: 'NOT_BUYER' }
  const block = payBlock({ priceCents: sale.priceCents, currency: sale.currency, sellerActive: await sellerPayable(admin, pay.env, sale.sellerId) })
  if (block) return { can: false, why: block }
  const net = orderAmounts(sale.priceCents, 0, snapshotOf(pay.cfg)).sellerNetCents
  return { can: true, sale, shipping: await shippingOf(admin, sale.objectId), sellerNetCents: net }
}

/** Ce dont le bouton « Payer » a besoin (page de vente, fil d'une offre, enchère). */
export type PayBoxData = {
  ref: SaleRef
  priceCents: number
  /** Port par zone ; tout à null : remise en main propre seulement. */
  shipping: ShippingRates
  orderId: string | null
  orderStatus: string | null
  payBy: string | null
  testMode: boolean
}

/** Données du bouton « Payer » pour ce visiteur ; null s'il ne peut pas payer cette vente en ligne. */
export async function payBoxData(admin: SupabaseClient, ref: SaleRef, viewerId: string | null): Promise<PayBoxData | null> {
  try {
    const state = await payState(admin, ref, viewerId)
    if (!state.can) return null
    const { sale } = state
    const pay = salesPayments()!
    return {
      ref, priceCents: sale.priceCents, shipping: state.shipping,
      orderId: sale.order?.id ?? null, orderStatus: sale.order?.status ?? null, payBy: sale.order?.pay_by ?? null,
      testMode: pay.env.mode === 'test',
    }
  } catch (e) {
    console.error('[ventes] bouton payer', (e as Error).message)
    return null
  }
}

// ── Commande ──────────────────────────────────────────────────────────

/**
 * Ouvre la commande de cette vente pour cet acheteur (ou rend celle qui
 * existe). Une seule commande vivante par vente : l'index unique
 * market_orders_one_live_sale tranche entre deux clics simultanés.
 */
export async function ensureOrder(
  admin: SupabaseClient, env: MarketStripeEnv, cfg: MarketConfig, sale: Sale, buyerId: string, now: number = Date.now(),
): Promise<{ ok: true; order: SaleOrder } | { ok: false; error: SaleError | 'DB' }> {
  if (buyerId === sale.sellerId) return { ok: false, error: 'OWN_SALE' }
  if (sale.order) return sale.order.buyer_id === buyerId ? { ok: true, order: sale.order } : { ok: false, error: 'NOT_AVAILABLE' }
  if (sale.buyerId && sale.buyerId !== buyerId) return { ok: false, error: 'NOT_BUYER' }
  if (sale.source === 'auction' && !sale.buyerId) return { ok: false, error: 'NOT_AVAILABLE' }
  // Une commande tombée ne se rouvre pas par son numéro.
  if (!sale.offerId && !sale.auctionId && !sale.objectId) return { ok: false, error: 'NOT_AVAILABLE' }
  const { data, error } = await admin.from('market_orders').insert({
    source: sale.source, object_id: sale.objectId, sale_offer_id: sale.offerId, auction_id: sale.auctionId,
    title: sale.title.slice(0, 120), buyer_id: buyerId, seller_id: sale.sellerId, stripe_mode: env.mode, status: 'en_attente_paiement',
    hand_delivery: true, fee_snapshot: snapshotOf(cfg), price_cents: sale.priceCents, shipping_cents: 0,
    pay_by: payByOf(sale.source, now, cfg.paymentHours), last_actor: 'system',
  }).select(SALE_ORDER_COLUMNS).single()
  // Vendu, parti ailleurs ou promis entre-temps (verrou_vente.sql).
  if (error?.message?.includes('SALE_LOCKED')) return { ok: false, error: 'NOT_AVAILABLE' }
  if (error?.code === '23505') {
    // Deux clics simultanés : l'autre commande a gagné.
    const again = sale.auctionId ? await liveOrder(admin, 'auction_id', sale.auctionId) : sale.objectId ? await liveOrder(admin, 'object_id', sale.objectId) : null
    return again?.buyer_id === buyerId ? { ok: true, order: again } : { ok: false, error: 'NOT_AVAILABLE' }
  }
  if (error || !data) { console.error('[ventes] commande', error?.message); return { ok: false, error: 'DB' } }
  return { ok: true, order: data as SaleOrder }
}

/**
 * Ouvre d'office la commande d'une offre acceptée ou d'une enchère gagnée
 * (le délai de 48 h part de là). Sans effet si le vendeur ne peut pas être
 * payé en ligne : la vente se règle en main propre.
 */
export async function openOrderFor(admin: SupabaseClient, ref: SaleRef, now: number = Date.now()): Promise<SaleOrder | null> {
  const pay = salesPayments()
  if (!pay) return null
  try {
    const sale = await loadSale(admin, ref, now)
    if (!sale || !sale.buyerId || sale.order) return sale?.order ?? null
    if (payBlock({ priceCents: sale.priceCents, currency: sale.currency, sellerActive: await sellerPayable(admin, pay.env, sale.sellerId) })) return null
    const r = await ensureOrder(admin, pay.env, pay.cfg, sale, sale.buyerId, now)
    return r.ok ? r.order : null
  } catch (e) {
    console.error('[ventes] commande d’office', (e as Error).message)
    return null
  }
}

/** L'offre a-t-elle été payée en ligne (commande au-delà de « à payer ») ? */
export async function offerPaid(admin: SupabaseClient, offerId: string): Promise<boolean> {
  const { data } = await admin.from('market_orders').select('id').eq('sale_offer_id', offerId)
    .in('status', ['paye', 'expedie', 'recu', 'litige', 'fonds_verses']).limit(1)
  return !!data?.length
}

/** Le vendeur libère la réservation (ou vend autrement) : la commande non payée tombe. */
export async function dropUnpaidOrder(admin: SupabaseClient, offerId: string, note: string): Promise<void> {
  const { error } = await admin.from('market_orders').update({ status: 'expire', last_actor: 'seller', last_note: note })
    .eq('sale_offer_id', offerId).eq('status', 'en_attente_paiement')
  if (error) console.error('[ventes] commande abandonnée', error.message)
}

// ── Paiement (Stripe Checkout) ────────────────────────────────────────

export type CheckoutLabels = { shipping: string; description: string }

/**
 * Session Checkout de la commande : carte (Apple Pay, Google Pay), adresse
 * demandée seulement pour un envoi postal. La charge reste chez Tiroir
 * (charges et transferts séparés, transfer_group = la commande) jusqu'au
 * versement au vendeur. L'acheteur paie le prix et le port, rien d'autre.
 */
export async function createSaleCheckout(stripe: StripeCall, p: {
  order: SaleOrder; amountsTotal: number; labels: CheckoutLabels; locale: Locale; successUrl: string; cancelUrl: string; expiresAt: number; email: string | null
  /** Le vendeur facture (fiche de facturation) : adresse de facturation et n° de TVA demandés. */
  invoicing?: boolean
  /** Don de l'acheteur à une association (lib/charity.ts) : une ligne à part. */
  donation?: { cents: number; label: string } | null
}): Promise<{ id: string; url: string }> {
  const { order } = p
  const meta = { kind: 'market_order', order_id: order.id }
  const line = (name: string, cents: number) => ({ price_data: { currency: 'eur', unit_amount: cents, product_data: { name } }, quantity: 1 })
  const lines = [line(order.title ?? 'Tiroir', order.price_cents)]
  if (order.shipping_cents > 0) lines.push(line(p.labels.shipping, order.shipping_cents))
  if (p.donation && p.donation.cents > 0) lines.push(line(p.donation.label, p.donation.cents))
  return stripe<{ id: string; url: string }>('POST', '/v1/checkout/sessions', {
    mode: 'payment',
    // « Managed Payments » est activé par défaut sur le compte Stripe : il refuse
    // payment_method_types. Carte seulement (un moyen asynchrone, SEPA, ne se
    // prête pas au transfert depuis la charge), donc désactivé ici.
    managed_payments: { enabled: false },
    payment_method_types: ['card'],
    line_items: lines,
    customer_email: p.email ?? undefined,
    payment_intent_data: { transfer_group: `market_${order.id}`, metadata: meta, description: p.labels.description },
    // L'adresse n'est acceptée que dans les pays de la zone payée (ancienne commande sans zone : la France).
    ...(order.hand_delivery ? {} : { shipping_address_collection: { allowed_countries: ZONE_COUNTRIES[order.shipping_zone ?? 'fr'] } }),
    // Facture du vendeur : nom et adresse de l'acheteur, et sa raison sociale
    // et son n° de TVA s'il achète pour une entreprise (facultatifs : Apple Pay reste en tête).
    ...(p.invoicing ? { billing_address_collection: 'required', tax_id_collection: { enabled: true } } : {}),
    metadata: { ...meta, expected_total: String(p.amountsTotal) },
    client_reference_id: order.id,
    expires_at: p.expiresAt,
    locale: (['fr', 'en', 'de', 'es'] as string[]).includes(p.locale) ? p.locale : 'fr',
    success_url: p.successUrl,
    cancel_url: p.cancelUrl,
  }, { idempotencyKey: `sale-checkout-${order.id}-${order.hand_delivery ? 'h' : `p${order.shipping_zone ?? 'fr'}`}-${order.shipping_cents}-${p.expiresAt}${p.invoicing ? '-f' : ''}` })
}

export type PayError = SaleError | PayBlock | 'OFF' | 'DB' | 'NO_SHIPPING' | 'DELIVERY' | 'EXPIRED' | 'PAID' | 'STRIPE'

/**
 * « Payer » : commande ouverte (ou reprise), livraison choisie, session
 * Checkout neuve (l'ancienne est fermée pour qu'on ne paie pas deux fois).
 */
export async function startSalePayment(admin: SupabaseClient, input: {
  ref: SaleRef; buyerId: string; buyerEmail: string | null; delivery: unknown; locale: Locale; origin: string; now?: number
  /** Palier de don choisi par l'acheteur (lib/charity.ts) ; ramené à 0 tant que le don n'est pas ouvert. */
  donationPercent?: unknown
}): Promise<{ ok: true; url: string; orderId: string } | { ok: false; error: PayError }> {
  const now = input.now ?? Date.now()
  const pay = salesPayments()
  if (!pay) return { ok: false, error: 'OFF' }
  const sale = await loadSale(admin, input.ref, now)
  if (!sale) return { ok: false, error: 'NOT_FOUND' }
  const block = payBlock({ priceCents: sale.priceCents, currency: sale.currency, sellerActive: await sellerPayable(admin, pay.env, sale.sellerId) })
  if (block) return { ok: false, error: block }
  const opened = await ensureOrder(admin, pay.env, pay.cfg, sale, input.buyerId, now)
  if (!opened.ok) return opened
  let order = opened.order
  if (order.status !== 'en_attente_paiement') return { ok: false, error: 'PAID' }
  if (Date.parse(order.pay_by) <= now) return { ok: false, error: 'EXPIRED' }

  const delivery = deliveryOf(input.delivery, await shippingOf(admin, sale.objectId))
  if (!delivery.ok) return delivery
  const stripe = stripeClient(pay.env)
  // Une seule session ouverte à la fois.
  if (order.checkout_session_id) {
    await stripe('POST', `/v1/checkout/sessions/${order.checkout_session_id}/expire`).catch(() => null)
  }
  // Don : écrit seulement quand il est ouvert (sinon les colonnes, peut-être absentes, ne sont pas touchées).
  const donation = CHARITY.liveForBuyers ? donationColumns(order.price_cents, donationPercentOf(input.donationPercent)) : null
  const { data: changed, error } = await admin.from('market_orders')
    .update({ hand_delivery: delivery.handDelivery, shipping_cents: delivery.shippingCents, shipping_zone: delivery.zone, last_actor: 'buyer', ...(donation ?? {}) })
    .eq('id', order.id).eq('status', 'en_attente_paiement').select(SALE_ORDER_COLUMNS)
  if (error || !changed?.length) return { ok: false, error: error ? 'DB' : 'PAID' }
  order = changed[0] as SaleOrder

  const t = COPIES[input.locale].sales
  const page = `${input.origin}${localePrefix(input.locale)}/achats/${order.id}`
  try {
    const session = await createSaleCheckout(stripe, {
      order, amountsTotal: amountsOf(order).buyerTotalCents + (order.donation_cents ?? 0), locale: input.locale, email: input.buyerEmail,
      invoicing: await sellerInvoices(admin, sale.sellerId),
      donation: order.donation_cents ? { cents: order.donation_cents, label: fill(t.checkoutDonation, { name: CHARITY.name }) } : null,
      labels: { shipping: t.checkoutShipping, description: `Tiroir — ${order.title ?? ''}`.slice(0, 200) },
      successUrl: `${page}?paye=1`, cancelUrl: page, expiresAt: checkoutExpiry(Date.parse(order.pay_by), now),
    })
    await admin.from('market_orders').update({
      checkout_session_id: session.id, checkout_url: session.url, checkout_expires_at: new Date(checkoutExpiry(Date.parse(order.pay_by), now) * 1000).toISOString(),
    }).eq('id', order.id)
    return { ok: true, url: session.url, orderId: order.id }
  } catch (e) {
    console.error('[ventes] checkout', (e as Error).message)
    return { ok: false, error: 'STRIPE' }
  }
}

// ── Après le paiement, et à l'échéance (appelés par le moteur) ─────────

/** Paiement reçu : l'objet est vendu (à remettre), vendeur et acheteur mis en relation. */
export async function saleSold(admin: SupabaseClient, order: SaleOrder | OrderRecord, at: string): Promise<void> {
  const o = order as SaleOrder
  const price = o.price_cents / 100
  let objectIds: string[] = o.object_id ? [o.object_id] : []
  if (o.auction_id) {
    const { data } = await admin.from('auctions').select('object_ids').eq('id', o.auction_id).maybeSingle()
    if (Array.isArray(data?.object_ids)) objectIds = data!.object_ids as string[]
  }
  if (objectIds.length) {
    const { error } = await admin.from('objects')
      .update({ status: 'sold', sold_at: at, sold_price: objectIds.length === 1 ? price : null, listing_platform: 'tiroir' })
      .in('id', objectIds).eq('user_id', o.seller_id)
    if (error) console.error('[ventes] objet vendu', error.message)
    // Payé ici : l'annonce eBay éventuelle est retirée, plus aucun autre paiement ouvert.
    await afterGone({ admin, userId: o.seller_id }, objectIds, 'vendu en ligne')
  }
  // Fil de la vente : le vendeur y voit que c'est payé ; au prix affiché, le fil est ouvert ici.
  const text = (locale: Locale) => {
    const t = COPIES[locale].sales
    return (o.hand_delivery ? t.linePaidHand : t.linePaidPost).replace('{amount}', formatAmount(locale, price, 'EUR'))
  }
  // Le message va dans le fil de la vente (celui de l'offre, du gagnant), ouvert ici au prix affiché.
  const posted = o.source === 'auction' && o.auction_id
    ? await openWinnerThread(admin, { auction: { id: o.auction_id, user_id: o.seller_id }, winnerId: o.buyer_id, text }).catch(() => null)
    : o.object_id
      ? await openPurchaseThread(admin, { objectId: o.object_id, sellerId: o.seller_id, buyerId: o.buyer_id, text }).catch(() => null)
      : null
  if (!posted?.ok) console.error(`[ventes] message de paiement non posté (commande ${o.id})`)
}

/**
 * Délai de paiement passé : la commande tombe et la vente revient au
 * vendeur — l'offre est libérée ; à l'enchère, la vente est proposée au
 * membre suivant (48 h à son tour), s'il y en a un au-dessus de la réserve.
 */
export async function expireSaleOrder(admin: SupabaseClient, cfg: MarketConfig, order: SaleOrder | OrderRecord, now: number = Date.now()): Promise<{ expired: boolean; next_order: string | null }> {
  const o = order as SaleOrder
  const { data: changed, error } = await admin.from('market_orders').update({ status: 'expire', last_actor: 'cron', last_note: 'délai de paiement passé' })
    .eq('id', o.id).eq('status', 'en_attente_paiement').lte('pay_by', new Date(now).toISOString()).select('id')
  if (error) throw new Error(`expiration : ${error.message}`)
  if (!changed?.length) return { expired: false, next_order: null }

  if (o.source === 'offer' && o.sale_offer_id) {
    await admin.from('sale_offers').update({ status: 'closed' }).eq('id', o.sale_offer_id).eq('status', 'accepted')
    return { expired: true, next_order: null }
  }
  if (o.source === 'auction' && o.auction_id) {
    const [{ data: auction }, { data: asked }] = await Promise.all([
      admin.from('auctions').select('reserve_price, title, user_id, object_ids').eq('id', o.auction_id).maybeSingle(),
      admin.from('market_orders').select('buyer_id, rank').eq('auction_id', o.auction_id),
    ])
    if (!auction) return { expired: true, next_order: null }
    const bids = await auctionBids(admin, o.auction_id)
    const next = nextBidder(bids, (asked ?? []).map(a => a.buyer_id as string), auction.reserve_price === null ? null : Number(auction.reserve_price))
    if (!next) return { expired: true, next_order: null }
    const rank = Math.max(0, ...(asked ?? []).map(a => Number(a.rank))) + 1
    const { data: created, error: insertError } = await admin.from('market_orders').insert({
      source: 'auction', auction_id: o.auction_id, object_id: (auction.object_ids as string[])[0] ?? null, title: o.title,
      buyer_id: next.bidder_id, seller_id: o.seller_id, stripe_mode: o.stripe_mode, rank, status: 'en_attente_paiement', hand_delivery: true,
      fee_snapshot: snapshotOf(cfg), price_cents: toCents(next.amount), shipping_cents: 0,
      pay_by: payByOf('auction', now, cfg.paymentHours), last_actor: 'cron', last_note: 'second enchérisseur',
    }).select('id').single()
    if (insertError) console.error('[ventes] second enchérisseur', insertError.message)
    return { expired: true, next_order: (created?.id as string | undefined) ?? null }
  }
  return { expired: true, next_order: null }
}

/** Lien de la page de commande, pour les e-mails. */
export const orderLink = (origin: string, locale: Locale, orderId: string) => `${origin}${localePrefix(locale)}/achats/${orderId}`

/**
 * L'acheteur signale un problème (objet pas reçu, pas conforme) : la commande
 * passe en litige, le versement automatique est suspendu, le vendeur est
 * prévenu et le fondateur reçoit un e-mail (il tranche depuis le back-office :
 * verser au vendeur ou rembourser). Possible jusqu'au versement.
 */
export async function openSaleDispute(admin: SupabaseClient, d: EngineDeps, order: SaleOrder, buyerId: string, reason: unknown, body: unknown): Promise<void> {
  if (order.buyer_id !== buyerId) throw new MarketError('NOT_BUYER')
  if (!isDisputeReason(reason)) throw new MarketError('REASON')
  const text = typeof body === 'string' ? body.trim() : ''
  if (!text || text.length > DISPUTE_MAX) throw new MarketError('BODY')
  if (!['paye', 'expedie'].includes(order.status)) throw new MarketError('BAD_STATUS')
  const { error } = await admin.from('market_disputes').insert({ order_id: order.id, opened_by: buyerId, reason, body: text })
  if (error) throw new MarketError('BAD_STATUS')
  await markDisputed(d, order, buyerId)
  await alertFounder(`Litige ouvert — ${order.title ?? 'vente'} (${order.id.slice(0, 8)})`, [
    `Commande : ${order.id}`,
    `Motif : ${reason === 'not_received' ? 'objet pas reçu' : 'objet pas conforme'}`,
    `Montant : ${((order.buyer_total_cents ?? order.price_cents) / 100).toFixed(2)} €, ${order.hand_delivery ? 'main propre' : 'envoi postal'}`,
    'Le message de l’acheteur est dans le back-office. Versement gelé jusqu’à ta décision.',
  ])
}
