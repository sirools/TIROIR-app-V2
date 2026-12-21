// Tiroir Market — côté serveur des pages et des routes : annonces,
// enchères, commandes, vendeurs et clients Stripe. Tout passe par la clé
// service, après la garde du drapeau (access.ts). Un membre ne reçoit que
// ce que ces vues composent : jamais le prix de réserve (sauf le vendeur),
// jamais l'adresse de l'acheteur (sauf le vendeur de cette commande, tant
// qu'elle n'est pas effacée), jamais l'adresse e-mail de personne.
import { randomBytes } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { StripeCall } from '../stripe/api'
import { messagingNames } from '../messagingServer'
import { pseudoKey } from '../messaging'
import type { MarketConfig } from './config'
import { orderAmounts, parseSnapshot, snapshotOf, type FeeSnapshot, type OrderAmounts } from './fees'
import {
  buyerActions, canCancelListing, canRelist, minNextBidCents, sellerActions, topBid, trackingUrl,
  type ListingMode, type ListingStatus, type NewListing, type OrderStatus,
} from './rules'
import { createConnectedAccount, createCustomer, sellerReady, sellerStateOf, type SellerState } from './stripe'
import type { Notification } from './engine'
import { ORDER_COLUMNS } from './store'

type Mode = 'test' | 'live'
const D = 86_400_000

async function signPaths(admin: SupabaseClient, bucket: string, paths: string[], seconds = 3600): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  const unique = Array.from(new Set(paths.filter(Boolean)))
  if (!unique.length) return out
  const { data } = await admin.storage.from(bucket).createSignedUrls(unique, seconds)
  for (const s of data ?? []) if (s.path && s.signedUrl) out.set(s.path, s.signedUrl)
  return out
}

export async function enqueue(admin: SupabaseClient, n: Notification): Promise<void> {
  const { error } = await admin.from('market_notifications')
    .upsert({ dedupe_key: n.key, user_id: n.userId, kind: n.kind, payload: n.payload ?? {} }, { onConflict: 'dedupe_key', ignoreDuplicates: true })
  if (error) console.error('[market] file d’e-mails', error.message)
}

// ── Vendeurs ────────────────────────────────────────────────────────
export type SellerRow = SellerState & { stripe_account_id: string }

export async function loadSeller(admin: SupabaseClient, userId: string, mode: Mode): Promise<SellerRow | null> {
  const { data } = await admin.from('market_sellers')
    .select('stripe_account_id, details_submitted, transfers_active, payouts_enabled, requirements_due')
    .eq('user_id', userId).eq('stripe_mode', mode).maybeSingle()
  return (data as SellerRow | null) ?? null
}

export async function saveSellerState(admin: SupabaseClient, accountId: string, state: SellerState): Promise<void> {
  const { error } = await admin.from('market_sellers')
    .update({ ...state, updated_at: new Date().toISOString() }).eq('stripe_account_id', accountId)
  if (error) throw new Error(`market_sellers : ${error.message}`)
}

/** Compte connecté du membre (créé au premier passage), à jour de son état chez Stripe. */
export async function ensureSeller(admin: SupabaseClient, stripe: StripeCall, userId: string, email: string | null, mode: Mode): Promise<SellerRow> {
  const existing = await loadSeller(admin, userId, mode)
  if (existing) return syncSeller(admin, stripe, existing.stripe_account_id)
  const accountId = await createConnectedAccount(stripe, { userId, email })
  const { error } = await admin.from('market_sellers').upsert({ user_id: userId, stripe_mode: mode, stripe_account_id: accountId }, { onConflict: 'user_id,stripe_mode', ignoreDuplicates: true })
  if (error) throw new Error(`market_sellers : ${error.message}`)
  // Deux essais simultanés : le premier compte enregistré l'emporte.
  const saved = await loadSeller(admin, userId, mode)
  if (saved) return saved
  return { stripe_account_id: accountId, details_submitted: false, transfers_active: false, payouts_enabled: false, requirements_due: [] }
}

export async function syncSeller(admin: SupabaseClient, stripe: StripeCall, accountId: string): Promise<SellerRow> {
  const account = await stripe('GET', `/v1/accounts/${accountId}`)
  const state = sellerStateOf(account)
  await saveSellerState(admin, accountId, state)
  return { stripe_account_id: accountId, ...state }
}

// ── Clients (moyen de paiement pour enchérir) ──────────────────────
export async function loadCustomer(admin: SupabaseClient, userId: string, mode: Mode): Promise<{ stripe_customer_id: string; payment_method_ready_at: string | null } | null> {
  const { data } = await admin.from('market_customers').select('stripe_customer_id, payment_method_ready_at').eq('user_id', userId).eq('stripe_mode', mode).maybeSingle()
  return (data as { stripe_customer_id: string; payment_method_ready_at: string | null } | null) ?? null
}

export async function ensureCustomer(admin: SupabaseClient, stripe: StripeCall, userId: string, email: string | null, mode: Mode): Promise<string> {
  const existing = await loadCustomer(admin, userId, mode)
  if (existing) return existing.stripe_customer_id
  const id = await createCustomer(stripe, { userId, email })
  const { error } = await admin.from('market_customers').upsert({ user_id: userId, stripe_mode: mode, stripe_customer_id: id }, { onConflict: 'user_id,stripe_mode', ignoreDuplicates: true })
  if (error) throw new Error(`market_customers : ${error.message}`)
  return (await loadCustomer(admin, userId, mode))?.stripe_customer_id ?? id
}

export async function paymentMethodReady(admin: SupabaseClient, customerId: string, paymentMethod: string): Promise<void> {
  const { error } = await admin.from('market_customers')
    .update({ payment_method_id: paymentMethod, payment_method_ready_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq('stripe_customer_id', customerId)
  if (error) throw new Error(`market_customers : ${error.message}`)
}

// ── Objet à mettre en vente ─────────────────────────────────────────
export type SellableObject = {
  id: string
  title: string
  description: string | null
  /** Estimation Torix (valeur marché), en centimes, ou null. */
  estimateCents: number | null
  photos: { path: string; src: string }[]
  status: string
}

export async function loadSellableObject(admin: SupabaseClient, userId: string, objectId: string): Promise<SellableObject | null> {
  if (!/^[0-9a-f-]{36}$/i.test(objectId)) return null
  const [{ data: o }, { data: imgs }] = await Promise.all([
    admin.from('objects').select('id, title, description, status, market_value, value_currency').eq('id', objectId).eq('user_id', userId).maybeSingle(),
    admin.from('object_images').select('storage_path').eq('object_id', objectId).eq('user_id', userId).order('position'),
  ])
  if (!o) return null
  const paths = (imgs ?? []).map(i => i.storage_path as string)
  const signed = await signPaths(admin, 'object-images', paths)
  const value = Number(o.market_value)
  const euro = !o.value_currency || o.value_currency === '€' || o.value_currency === 'EUR'
  return {
    id: o.id as string, title: o.title as string, description: (o.description as string | null) ?? null, status: o.status as string,
    estimateCents: euro && value > 0 ? Math.round(value * 100) : null,
    photos: paths.flatMap(p => (signed.get(p) ? [{ path: p, src: signed.get(p)! }] : [])),
  }
}

export type CreateListingError = 'NOT_OWNED' | 'NOT_AVAILABLE' | 'ALREADY_LISTED' | 'PHOTOS' | 'SELLER_NOT_READY' | 'DB'

export async function createListing(
  admin: SupabaseClient, userId: string, input: NewListing, cfg: MarketConfig, mode: Mode, relistedFrom: string | null = null,
): Promise<{ ok: true; id: string } | { ok: false; error: CreateListingError }> {
  const seller = await loadSeller(admin, userId, mode)
  if (!sellerReady(seller)) return { ok: false, error: 'SELLER_NOT_READY' }
  const obj = await loadSellableObject(admin, userId, input.objectId)
  if (!obj) return { ok: false, error: 'NOT_OWNED' }
  if (['sold', 'given', 'lost'].includes(obj.status)) return { ok: false, error: 'NOT_AVAILABLE' }
  const known = new Set(obj.photos.map(p => p.path))
  if (!input.photoPaths.every(p => known.has(p))) return { ok: false, error: 'PHOTOS' }

  const now = new Date()
  const { data, error } = await admin.from('market_listings').insert({
    seller_id: userId, object_id: input.objectId, stripe_mode: mode, mode: input.mode,
    invite_token: randomBytes(12).toString('hex'), title: input.title, description: input.description,
    photo_paths: input.photoPaths, start_cents: input.startCents, reserve_cents: input.reserveCents,
    shipping_cents: input.shippingCents, hand_delivery: input.handDelivery, fee_snapshot: snapshotOf(cfg),
    starts_at: now.toISOString(), ends_at: input.endsAt, original_ends_at: input.endsAt, relisted_from: relistedFrom,
  }).select('id').single()
  if (error) {
    if (error.code === '23505') return { ok: false, error: 'ALREADY_LISTED' }
    console.error('[market] createListing', error.message)
    return { ok: false, error: 'DB' }
  }
  await admin.from('objects').update({ status: 'for_sale', listing_platform: 'tiroir_market', listed_at: now.toISOString(), sold_at: null, sold_price: null })
    .eq('id', input.objectId).eq('user_id', userId)
  return { ok: true, id: data.id as string }
}

// ── Annonces ────────────────────────────────────────────────────────
type ListingRow = {
  id: string; seller_id: string; object_id: string | null; stripe_mode: Mode; mode: ListingMode; invite_token: string
  title: string; description: string | null; photo_paths: string[]; start_cents: number; reserve_cents: number | null
  shipping_cents: number; hand_delivery: boolean; fee_snapshot: unknown; starts_at: string; ends_at: string
  original_ends_at: string; status: ListingStatus; created_at: string
}
const LISTING_COLUMNS = 'id, seller_id, object_id, stripe_mode, mode, invite_token, title, description, photo_paths, start_cents, reserve_cents, shipping_cents, hand_delivery, fee_snapshot, starts_at, ends_at, original_ends_at, status, created_at'

async function loadListingRow(admin: SupabaseClient, id: string): Promise<ListingRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const { data } = await admin.from('market_listings').select(LISTING_COLUMNS).eq('id', id).maybeSingle()
  return (data as ListingRow | null) ?? null
}

/** Une annonce échue est close tout de suite (le cron ne fait que confirmer). */
async function closeIfDue(admin: SupabaseClient, l: ListingRow, cfg: MarketConfig): Promise<ListingRow> {
  if (l.status !== 'live' || Date.parse(l.ends_at) > Date.now()) return l
  const { data } = await admin.rpc('market_close_due', { p_payment_hours: cfg.paymentHours, p_listing: l.id })
  for (const c of (data ?? []) as { order_id: string | null; outcome: string }[]) {
    if (c.order_id) {
      const { data: o } = await admin.from('market_orders').select('buyer_id').eq('id', c.order_id).maybeSingle()
      if (o) await enqueue(admin, { key: `won:${c.order_id}`, userId: o.buyer_id as string, kind: 'won', payload: { orderId: c.order_id } })
      await enqueue(admin, { key: `ended_sold:${l.id}`, userId: l.seller_id, kind: 'ended_sold', payload: { listingId: l.id, orderId: c.order_id } })
    } else {
      await enqueue(admin, { key: `ended_unsold:${l.id}`, userId: l.seller_id, kind: 'ended_unsold', payload: { listingId: l.id } })
    }
  }
  return (await loadListingRow(admin, l.id)) ?? l
}

/** Le membre peut-il voir cette annonce ? Le lien d'invitation l'inscrit comme invité. */
async function canView(admin: SupabaseClient, l: ListingRow, viewerId: string, inviteToken: string | null): Promise<boolean> {
  if (l.seller_id === viewerId || l.mode === 'open') return true
  const { data } = await admin.from('market_invites').select('user_id').eq('listing_id', l.id).eq('user_id', viewerId).maybeSingle()
  if (data) return true
  if (inviteToken && inviteToken === l.invite_token && l.status === 'live') {
    await admin.from('market_invites').upsert({ listing_id: l.id, user_id: viewerId, via: 'link' }, { onConflict: 'listing_id,user_id', ignoreDuplicates: true })
    return true
  }
  // Un enchérisseur ou un acheteur garde l'accès après la fin.
  const { count } = await admin.from('market_bids').select('id', { count: 'exact', head: true }).eq('listing_id', l.id).eq('bidder_id', viewerId)
  return (count ?? 0) > 0
}

export type ListingCard = {
  id: string; title: string; photo: string | null; priceCents: number; bidCount: number; endsAt: string
  status: ListingStatus; mode: ListingMode; role: 'seller' | 'bidder' | 'visitor'; leading: boolean
}

async function cards(admin: SupabaseClient, rows: ListingRow[], viewerId: string, role: (l: ListingRow) => ListingCard['role']): Promise<ListingCard[]> {
  if (!rows.length) return []
  const { data: bids } = await admin.from('market_bids').select('listing_id, bidder_id, amount_cents, created_at, id').in('listing_id', rows.map(r => r.id)).limit(5000)
  const signed = await signPaths(admin, 'object-images', rows.map(r => r.photo_paths[0] ?? ''))
  return rows.map(l => {
    const list = (bids ?? []).filter(b => b.listing_id === l.id) as { bidder_id: string; amount_cents: number; created_at: string; id: string }[]
    const top = topBid(list)
    return {
      id: l.id, title: l.title, photo: signed.get(l.photo_paths[0] ?? '') ?? null, priceCents: top?.amount_cents ?? l.start_cents,
      bidCount: list.length, endsAt: l.ends_at, status: l.status, mode: l.mode, role: role(l), leading: top?.bidder_id === viewerId,
    }
  })
}

/** Accueil du Market : les ventes ouvertes à tous, les miennes, celles où j'ai enchéri. */
export async function loadMarketHome(admin: SupabaseClient, viewerId: string, mode: Mode): Promise<{ open: ListingCard[]; mine: ListingCard[]; bidding: ListingCard[] }> {
  const [{ data: open }, { data: mine }, { data: myBids }, { data: invited }] = await Promise.all([
    admin.from('market_listings').select(LISTING_COLUMNS).eq('stripe_mode', mode).eq('status', 'live').eq('mode', 'open').neq('seller_id', viewerId).order('ends_at').limit(100),
    admin.from('market_listings').select(LISTING_COLUMNS).eq('seller_id', viewerId).eq('stripe_mode', mode).order('created_at', { ascending: false }).limit(100),
    admin.from('market_bids').select('listing_id').eq('bidder_id', viewerId).limit(1000),
    admin.from('market_invites').select('listing_id').eq('user_id', viewerId).limit(1000),
  ])
  const ids = Array.from(new Set([...(myBids ?? []), ...(invited ?? [])].map(b => b.listing_id as string)))
  const { data: joined } = ids.length
    ? await admin.from('market_listings').select(LISTING_COLUMNS).in('id', ids).eq('stripe_mode', mode).neq('seller_id', viewerId).order('ends_at', { ascending: false })
    : { data: [] }
  return {
    open: await cards(admin, (open ?? []) as ListingRow[], viewerId, () => 'visitor'),
    mine: await cards(admin, (mine ?? []) as ListingRow[], viewerId, () => 'seller'),
    bidding: await cards(admin, (joined ?? []) as ListingRow[], viewerId, () => 'bidder'),
  }
}

export type ListingView = {
  id: string; title: string; description: string | null; photos: string[]; status: ListingStatus; mode: ListingMode
  startCents: number; shippingCents: number; handDelivery: boolean; endsAt: string; originalEndsAt: string; serverNow: string
  hasReserve: boolean; reserveMet: boolean; nextBidCents: number; seller: string
  bids: { id: string; amountCents: number; at: string; who: string; mine: boolean }[]
  viewer: 'seller' | 'member'
  /** Montants si l'enchère minimale gagne (affichés avant d'enchérir). */
  fees: FeeSnapshot
  /** Pour le vendeur seulement. */
  reserveCents: number | null
  inviteUrl: string | null
  invited: string[]
  canCancel: boolean
  canRelist: boolean
  /** Commande de ce membre (gagnant) ou du vendeur, s'il y en a une. */
  orderId: string | null
  paymentReady: boolean
}

export async function loadListingView(
  admin: SupabaseClient, id: string, viewerId: string, cfg: MarketConfig, inviteToken: string | null, origin: string,
): Promise<ListingView | null> {
  let l = await loadListingRow(admin, id)
  if (!l || !(await canView(admin, l, viewerId, inviteToken))) return null
  l = await closeIfDue(admin, l, cfg)
  const isSeller = l.seller_id === viewerId
  const [{ data: bidRows }, signed, { data: invites }, { data: orders }, customer] = await Promise.all([
    admin.from('market_bids').select('id, bidder_id, amount_cents, created_at').eq('listing_id', l.id).order('created_at', { ascending: false }).limit(500),
    signPaths(admin, 'object-images', l.photo_paths),
    isSeller ? admin.from('market_invites').select('user_id').eq('listing_id', l.id) : Promise.resolve({ data: [] as { user_id: string }[] }),
    admin.from('market_orders').select('id, buyer_id, status').eq('listing_id', l.id).order('rank', { ascending: false }),
    loadCustomer(admin, viewerId, l.stripe_mode),
  ])
  const bids = (bidRows ?? []) as { id: string; bidder_id: string; amount_cents: number; created_at: string }[]
  const names = await messagingNames(admin, [l.seller_id, ...bids.map(b => b.bidder_id), ...(invites ?? []).map(i => i.user_id as string)])
  const top = topBid(bids)
  const snap = parseSnapshot(l.fee_snapshot) ?? snapshotOf(cfg)
  const myOrder = (orders ?? []).find(o => isSeller ? o.status !== 'expire' : o.buyer_id === viewerId)
  return {
    id: l.id, title: l.title, description: l.description,
    photos: l.photo_paths.flatMap(p => signed.get(p) ?? []),
    status: l.status, mode: l.mode, startCents: l.start_cents, shippingCents: l.shipping_cents, handDelivery: l.hand_delivery,
    endsAt: l.ends_at, originalEndsAt: l.original_ends_at, serverNow: new Date().toISOString(),
    hasReserve: l.reserve_cents !== null,
    reserveMet: !!top && (l.reserve_cents === null || top.amount_cents >= l.reserve_cents),
    nextBidCents: minNextBidCents(l.start_cents, bids, cfg.bidStepCents),
    seller: names.get(l.seller_id) || '—',
    bids: bids.map(b => ({ id: b.id, amountCents: b.amount_cents, at: b.created_at, who: names.get(b.bidder_id) || '—', mine: b.bidder_id === viewerId })),
    viewer: isSeller ? 'seller' : 'member',
    fees: snap,
    reserveCents: isSeller ? l.reserve_cents : null,
    inviteUrl: isSeller && l.mode === 'invite' ? `${origin}/market/${l.id}?invitation=${l.invite_token}` : null,
    invited: (invites ?? []).map(i => names.get(i.user_id as string) || '—'),
    canCancel: isSeller && canCancelListing(l.status, bids.length),
    canRelist: isSeller && canRelist(l.status),
    orderId: (myOrder?.id as string | undefined) ?? null,
    paymentReady: !!customer?.payment_method_ready_at,
  }
}

export type BidError = 'LISTING_NOT_FOUND' | 'LISTING_CLOSED' | 'OWN_LISTING' | 'NOT_INVITED' | 'NO_PAYMENT_METHOD' | 'ALREADY_LEADING' | 'BID_TOO_LOW' | 'DB'
const BID_ERRORS: BidError[] = ['LISTING_NOT_FOUND', 'LISTING_CLOSED', 'OWN_LISTING', 'NOT_INVITED', 'NO_PAYMENT_METHOD', 'ALREADY_LEADING', 'BID_TOO_LOW']

/** Enchérir : toute la règle est dans la base (verrou, horloge, anti-sniping). */
export async function placeBid(admin: SupabaseClient, listingId: string, bidderId: string, amountCents: number, cfg: MarketConfig):
  Promise<{ ok: true; endsAt: string; extended: boolean } | { ok: false; error: BidError }> {
  const { data, error } = await admin.rpc('market_place_bid', {
    p_listing: listingId, p_bidder: bidderId, p_amount_cents: amountCents, p_step_cents: cfg.bidStepCents, p_snipe_seconds: cfg.antiSnipeSeconds,
  })
  if (error) {
    const known = BID_ERRORS.find(e => error.message.includes(e))
    if (!known) console.error('[market] enchère', error.message)
    return { ok: false, error: known ?? 'DB' }
  }
  const r = data as { bid_id: string; ends_at: string; extended: boolean; outbid_user: string | null }
  if (r.outbid_user && r.outbid_user !== bidderId) {
    await enqueue(admin, { key: `outbid:${r.bid_id}`, userId: r.outbid_user, kind: 'outbid', payload: { listingId, amountCents } })
  }
  return { ok: true, endsAt: r.ends_at, extended: r.extended }
}

/** Le vendeur invite un membre par son pseudo (jamais par adresse : on ne révèle pas qui a un compte). */
export async function inviteByPseudo(admin: SupabaseClient, listingId: string, sellerId: string, pseudo: string): Promise<'ok' | 'NOT_FOUND' | 'NOT_ALLOWED'> {
  const l = await loadListingRow(admin, listingId)
  if (!l || l.seller_id !== sellerId || l.mode !== 'invite' || l.status !== 'live') return 'NOT_ALLOWED'
  const key = pseudoKey(pseudo.trim())
  if (!key) return 'NOT_FOUND'
  const { data: p } = await admin.from('profiles').select('id').eq('pseudo_key', key).maybeSingle()
  // Seuls les membres qui voient le Market peuvent être invités ; sinon,
  // même réponse qu'un pseudo inconnu.
  if (!p || p.id === sellerId) return 'NOT_FOUND'
  const { data: access } = await admin.from('market_access').select('user_id').eq('user_id', p.id).maybeSingle()
  if (!access) return 'NOT_FOUND'
  await admin.from('market_invites').upsert({ listing_id: listingId, user_id: p.id, via: 'seller' }, { onConflict: 'listing_id,user_id', ignoreDuplicates: true })
  return 'ok'
}

export async function cancelListing(admin: SupabaseClient, listingId: string, sellerId: string): Promise<boolean> {
  const l = await loadListingRow(admin, listingId)
  if (!l || l.seller_id !== sellerId) return false
  const { count } = await admin.from('market_bids').select('id', { count: 'exact', head: true }).eq('listing_id', listingId)
  if (!canCancelListing(l.status, count ?? 0)) return false
  const { data } = await admin.from('market_listings').update({ status: 'cancelled', closed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq('id', listingId).eq('status', 'live').select('id')
  if (!data?.length) return false
  // Une enchère arrivée entre-temps : on remet l'annonce en ligne.
  const { count: after } = await admin.from('market_bids').select('id', { count: 'exact', head: true }).eq('listing_id', listingId)
  if ((after ?? 0) > 0) {
    await admin.from('market_listings').update({ status: 'live', closed_at: null }).eq('id', listingId)
    return false
  }
  await releaseObject(admin, l.object_id, sellerId)
  return true
}

async function releaseObject(admin: SupabaseClient, objectId: string | null, sellerId: string) {
  if (!objectId) return
  await admin.from('objects').update({ status: 'owned', listing_platform: null, listed_at: null })
    .eq('id', objectId).eq('user_id', sellerId).eq('status', 'for_sale').eq('listing_platform', 'tiroir_market')
}

/** Paramètres d'une annonce close sans vente, pour la relancer (même formulaire, prérempli). */
export async function relistDefaults(admin: SupabaseClient, listingId: string, sellerId: string) {
  const l = await loadListingRow(admin, listingId)
  if (!l || l.seller_id !== sellerId || !canRelist(l.status) || !l.object_id) return null
  return l
}

// ── Commandes ───────────────────────────────────────────────────────
export type OrderView = {
  id: string; listingId: string; title: string; photo: string | null; status: OrderStatus; role: 'buyer' | 'seller'
  counterpart: string; amounts: OrderAmounts; handDelivery: boolean
  payBy: string; paidAt: string | null; shipBy: string | null; shippedAt: string | null; releaseAt: string | null
  releasedAt: string | null; refundedAt: string | null; createdAt: string
  shipment: { carrier: string; tracking: string | null; trackingUrl: string | null; shippedAt: string; labelUrl: string | null } | null
  /** Pour le vendeur, une fois payée, tant qu'elle n'est pas effacée. */
  address: Record<string, string> | null
  dispute: { reason: string; body: string; openedAt: string; decision: string | null; photos: string[] } | null
  invoice: { number: string | null; url: string | null } | null
  actions: string[]
}

type OrderRow = Record<string, unknown> & { id: string; listing_id: string; buyer_id: string; seller_id: string; status: OrderStatus }

async function orderViews(admin: SupabaseClient, rows: OrderRow[], viewerId: string, detail: boolean): Promise<OrderView[]> {
  if (!rows.length) return []
  const ids = rows.map(r => r.id)
  const listingIds = Array.from(new Set(rows.map(r => r.listing_id)))
  const [{ data: listings }, { data: ships }, { data: disputes }, { data: invoices }] = await Promise.all([
    admin.from('market_listings').select('id, title, photo_paths').in('id', listingIds),
    admin.from('market_shipments').select('order_id, carrier, tracking_number, shipped_at, label_photo_path').in('order_id', ids),
    detail ? admin.from('market_disputes').select('order_id, reason, body, opened_at, decision, photo_paths').in('order_id', ids).order('opened_at', { ascending: false }) : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    admin.from('market_invoices').select('order_id, party, number, hosted_url').in('order_id', ids),
  ])
  const names = await messagingNames(admin, rows.flatMap(r => [r.buyer_id, r.seller_id]))
  const photos = await signPaths(admin, 'object-images', (listings ?? []).map(l => (l.photo_paths as string[])[0] ?? ''))
  const marketFiles = detail
    ? await signPaths(admin, 'market', [...(ships ?? []).map(s => (s.label_photo_path as string) ?? ''), ...(disputes ?? []).flatMap(d => (d.photo_paths as string[]) ?? [])], 600)
    : new Map<string, string>()
  return rows.map(r => {
    const role = r.buyer_id === viewerId ? 'buyer' : 'seller'
    const l = (listings ?? []).find(x => x.id === r.listing_id)
    const s = (ships ?? []).find(x => x.order_id === r.id)
    const d = (disputes ?? []).find(x => x.order_id === r.id)
    const inv = (invoices ?? []).find(x => x.order_id === r.id && x.party === role)
    const snap = parseSnapshot(r.fee_snapshot)
    const amounts = orderAmounts(r.price_cents as number, r.shipping_cents as number, snap!)
    const status = r.status
    const payByPassed = Date.parse(r.pay_by as string) <= Date.now()
    const addr = r.shipping_address as Record<string, unknown> | null
    return {
      id: r.id, listingId: r.listing_id, title: (l?.title as string) ?? '—',
      photo: photos.get(((l?.photo_paths as string[] | undefined) ?? [])[0] ?? '') ?? null,
      status, role, counterpart: names.get(role === 'buyer' ? r.seller_id : r.buyer_id) || '—', amounts,
      handDelivery: !!r.hand_delivery,
      payBy: r.pay_by as string, paidAt: (r.paid_at as string) ?? null, shipBy: (r.ship_by as string) ?? null,
      shippedAt: (r.shipped_at as string) ?? null, releaseAt: (r.release_at as string) ?? null, releasedAt: (r.released_at as string) ?? null,
      refundedAt: (r.refunded_at as string) ?? null, createdAt: r.created_at as string,
      shipment: s ? {
        carrier: s.carrier as string, tracking: (s.tracking_number as string) ?? null,
        trackingUrl: trackingUrl(s.carrier as string, (s.tracking_number as string) ?? null), shippedAt: s.shipped_at as string,
        labelUrl: marketFiles.get((s.label_photo_path as string) ?? '') ?? null,
      } : null,
      address: detail && role === 'seller' && addr && ['paye', 'expedie', 'recu', 'litige'].includes(status)
        ? Object.fromEntries(Object.entries(addr).filter(([, v]) => typeof v === 'string' && v).map(([k, v]) => [k, String(v)]))
        : null,
      dispute: d ? {
        reason: d.reason as string, body: d.body as string, openedAt: d.opened_at as string, decision: (d.decision as string) ?? null,
        photos: ((d.photo_paths as string[]) ?? []).flatMap(p => marketFiles.get(p) ?? []),
      } : null,
      invoice: inv ? { number: (inv.number as string) ?? null, url: (inv.hosted_url as string) ?? null } : null,
      actions: role === 'buyer' ? buyerActions(status, payByPassed) : sellerActions(status),
    }
  })
}

const ORDER_VIEW_COLUMNS = `${ORDER_COLUMNS}, shipping_address, refunded_at, created_at`

export async function loadMyOrders(admin: SupabaseClient, userId: string, mode: Mode): Promise<{ purchases: OrderView[]; sales: OrderView[] }> {
  const [{ data: bought }, { data: sold }] = await Promise.all([
    admin.from('market_orders').select(ORDER_VIEW_COLUMNS).eq('buyer_id', userId).eq('stripe_mode', mode).order('created_at', { ascending: false }).limit(200),
    admin.from('market_orders').select(ORDER_VIEW_COLUMNS).eq('seller_id', userId).eq('stripe_mode', mode).order('created_at', { ascending: false }).limit(200),
  ])
  return {
    purchases: await orderViews(admin, (bought ?? []) as unknown as OrderRow[], userId, false),
    sales: await orderViews(admin, (sold ?? []) as unknown as OrderRow[], userId, false),
  }
}

/** Une commande, pour son acheteur ou son vendeur seulement. */
export async function loadOrderView(admin: SupabaseClient, orderId: string, viewerId: string): Promise<OrderView | null> {
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return null
  const { data } = await admin.from('market_orders').select(ORDER_VIEW_COLUMNS).eq('id', orderId).maybeSingle()
  const row = data as unknown as OrderRow | null
  if (!row || (row.buyer_id !== viewerId && row.seller_id !== viewerId)) return null
  return (await orderViews(admin, [row], viewerId, true))[0] ?? null
}

/** Chemin d'un fichier déposé pour une commande (bordereau, pièce de litige), et adresse d'envoi signée. */
export async function uploadSlot(admin: SupabaseClient, orderId: string, kind: 'label' | 'dispute', ext: string): Promise<{ path: string; url: string } | null> {
  const safeExt = ['jpg', 'jpeg', 'png', 'webp', 'heic'].includes(ext) ? ext : 'jpg'
  const path = `${orderId}/${kind}-${randomBytes(8).toString('hex')}.${safeExt}`
  const { data, error } = await admin.storage.from('market').createSignedUploadUrl(path)
  if (error || !data) return null
  return { path, url: data.signedUrl }
}

/** Les fichiers d'une commande sont sous `<commande>/` : on n'accepte que ceux-là. */
export const ownsPath = (orderId: string, path: unknown, kind: 'label' | 'dispute') =>
  typeof path === 'string' && new RegExp(`^${orderId}/${kind}-[0-9a-f]{16}\\.(jpg|jpeg|png|webp|heic)$`).test(path)

// ── Admin ───────────────────────────────────────────────────────────
export type AdminOrderRow = {
  id: string; title: string; status: OrderStatus; mode: Mode; buyer: string; seller: string
  totalCents: number; sellerNetCents: number; platformCents: number
  paidAt: string | null; releaseAt: string | null; heldDays: number | null; holdAlert: boolean
  dispute: { reason: string; body: string; openedAt: string; photos: string[] } | null
  cardDispute: string | null; invoiceError: string | null
  events: { at: string; from: string | null; to: string; actor: string; note: string | null }[]
}

export async function loadAdminMarket(admin: SupabaseClient, cfg: MarketConfig): Promise<{
  listings: { id: string; title: string; status: ListingStatus; mode: Mode; endsAt: string; seller: string; bids: number }[]
  orders: AdminOrderRow[]
}> {
  const [{ data: listings }, { data: orders }] = await Promise.all([
    admin.from('market_listings').select('id, title, status, stripe_mode, ends_at, seller_id').order('created_at', { ascending: false }).limit(200),
    admin.from('market_orders').select(`${ORDER_COLUMNS}, created_at, card_dispute_status, invoice_error`).order('created_at', { ascending: false }).limit(300),
  ])
  const ls = (listings ?? []) as Record<string, unknown>[]
  const os = (orders ?? []) as Record<string, unknown>[]
  const [{ data: bids }, { data: disputes }, { data: events }] = await Promise.all([
    ls.length ? admin.from('market_bids').select('listing_id').in('listing_id', ls.map(l => l.id as string)).limit(10000) : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    os.length ? admin.from('market_disputes').select('order_id, reason, body, opened_at, photo_paths').in('order_id', os.map(o => o.id as string)).is('decision', null) : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    os.length ? admin.from('market_order_events').select('order_id, from_status, to_status, actor, note, created_at').in('order_id', os.map(o => o.id as string)).order('id').limit(5000) : Promise.resolve({ data: [] as Record<string, unknown>[] }),
  ])
  const names = await messagingNames(admin, [...ls.map(l => l.seller_id as string), ...os.flatMap(o => [o.buyer_id as string, o.seller_id as string])])
  const files = await signPaths(admin, 'market', (disputes ?? []).flatMap(d => (d.photo_paths as string[]) ?? []), 600)
  const titles = new Map(ls.map(l => [l.id as string, l.title as string]))
  const missing = os.map(o => o.listing_id as string | null).filter((id): id is string => !!id && !titles.has(id))
  if (missing.length) {
    const { data } = await admin.from('market_listings').select('id, title').in('id', missing)
    for (const l of data ?? []) titles.set(l.id as string, l.title as string)
  }
  const now = Date.now()
  return {
    listings: ls.map(l => ({
      id: l.id as string, title: l.title as string, status: l.status as ListingStatus, mode: l.stripe_mode as Mode,
      endsAt: l.ends_at as string, seller: names.get(l.seller_id as string) || '—',
      bids: (bids ?? []).filter(b => b.listing_id === l.id).length,
    })),
    orders: os.map(o => {
      const snap = parseSnapshot(o.fee_snapshot)
      const a = snap ? orderAmounts(o.price_cents as number, o.shipping_cents as number, snap) : null
      const held = o.paid_at && !o.released_at && ['paye', 'expedie', 'recu', 'litige'].includes(o.status as string)
      const heldDays = held ? Math.floor((now - Date.parse(o.paid_at as string)) / D) : null
      const d = (disputes ?? []).find(x => x.order_id === o.id)
      return {
        id: o.id as string, title: titles.get(o.listing_id as string) ?? (o.title as string | null) ?? '—', status: o.status as OrderStatus, mode: o.stripe_mode as Mode,
        buyer: names.get(o.buyer_id as string) || '—', seller: names.get(o.seller_id as string) || '—',
        totalCents: a?.buyerTotalCents ?? 0, sellerNetCents: a?.sellerNetCents ?? 0, platformCents: a ? a.platformHtCents + a.platformVatCents : 0,
        paidAt: (o.paid_at as string) ?? null, releaseAt: (o.release_at as string) ?? null,
        heldDays, holdAlert: heldDays !== null && heldDays >= cfg.holdAlertDays,
        dispute: d ? { reason: d.reason as string, body: d.body as string, openedAt: d.opened_at as string, photos: ((d.photo_paths as string[]) ?? []).flatMap(p => files.get(p) ?? []) } : null,
        cardDispute: o.card_dispute_id ? `${o.card_dispute_id} (${o.card_dispute_status ?? '?'})` : null,
        invoiceError: (o.invoice_error as string) ?? null,
        events: (events ?? []).filter(e => e.order_id === o.id).map(e => ({
          at: e.created_at as string, from: (e.from_status as string) ?? null, to: e.to_status as string, actor: e.actor as string, note: (e.note as string) ?? null,
        })),
      }
    }),
  }
}

export const D_MS = D
