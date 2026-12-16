// Tiroir Market — règles pures : formulaire de mise en vente, enchères,
// statuts des commandes et échéances. La base applique les mêmes règles
// au moment d'agir (supabase/drafts/market.sql : verrou sur l'annonce,
// transitions validées par déclencheur) ; ici, ce que les pages affichent
// et ce que les routes vérifient avant d'écrire.
//
// Module pur, testé (web/__tests__/marketRules.test.ts).
import type { MarketConfig } from './config'
import { eurosToCents } from './fees'

export const LISTING_DAYS = [3, 5, 7] as const
export const TITLE_MAX = 100
export const DESCRIPTION_MAX = 4000
export const PHOTOS_MAX = 12
export const SHIPPING_MAX_CENTS = 100_000
/** Fin choisie par le vendeur : au moins 1 h, au plus 14 jours. */
export const MIN_DURATION_MS = 3600_000
export const MAX_DURATION_MS = 14 * 86_400_000

export type ListingMode = 'open' | 'invite'
export type ListingStatus = 'live' | 'ended_unsold' | 'awaiting_payment' | 'sold' | 'cancelled'
export type OrderStatus =
  | 'en_attente_paiement' | 'paye' | 'expedie' | 'recu' | 'fonds_verses' | 'rembourse' | 'litige' | 'expire'

export const ORDER_STATUSES: readonly OrderStatus[] = [
  'en_attente_paiement', 'paye', 'expedie', 'recu', 'fonds_verses', 'rembourse', 'litige', 'expire',
]

/** Transitions permises — copie de market_transition_allowed (le test compare les deux). */
export const TRANSITIONS: readonly (readonly [OrderStatus, OrderStatus])[] = [
  ['en_attente_paiement', 'paye'],
  ['en_attente_paiement', 'expire'],
  ['paye', 'expedie'],
  ['paye', 'recu'],
  ['paye', 'litige'],
  ['paye', 'rembourse'],
  ['expedie', 'recu'],
  ['expedie', 'litige'],
  ['expedie', 'fonds_verses'],
  ['expedie', 'rembourse'],
  ['recu', 'fonds_verses'],
  ['recu', 'litige'],
  ['recu', 'rembourse'],
  ['litige', 'fonds_verses'],
  ['litige', 'rembourse'],
  ['fonds_verses', 'rembourse'],
]

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return TRANSITIONS.some(([a, b]) => a === from && b === to)
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)

export type NewListing = {
  objectId: string
  title: string
  description: string | null
  photoPaths: string[]
  startCents: number
  reserveCents: number | null
  shippingCents: number
  handDelivery: boolean
  endsAt: string
  mode: ListingMode
}
export type NewListingError =
  | 'objectId' | 'title' | 'description' | 'photos' | 'startPrice' | 'reservePrice' | 'shipping' | 'endsAt' | 'mode'

/**
 * Contrôle du formulaire « Mettre en vente sur Tiroir Market », côté
 * navigateur comme côté serveur. La fin est choisie par le vendeur (3, 5
 * ou 7 jours proposés, heure libre) ; le serveur vérifie seulement qu'elle
 * tombe entre 1 h et 14 jours après SON heure.
 */
export function parseNewListing(
  body: Record<string, unknown>, cfg: Pick<MarketConfig, 'minStartCents'> & Partial<Pick<MarketConfig, 'maxPriceCents'>>, now: number = Date.now(),
): { ok: true; value: NewListing } | { ok: false; error: NewListingError } {
  if (!isUuid(body.objectId)) return { ok: false, error: 'objectId' }
  const title = typeof body.title === 'string' ? body.title.replace(/\s+/g, ' ').trim() : ''
  if (!title || title.length > TITLE_MAX) return { ok: false, error: 'title' }
  const description = typeof body.description === 'string' ? body.description.trim() : ''
  if (description.length > DESCRIPTION_MAX) return { ok: false, error: 'description' }
  const photos = Array.isArray(body.photoPaths) ? Array.from(new Set(body.photoPaths.filter((p): p is string => typeof p === 'string' && p.length > 0 && p.length < 400))) : []
  if (photos.length > PHOTOS_MAX || (Array.isArray(body.photoPaths) && photos.length !== body.photoPaths.length)) return { ok: false, error: 'photos' }
  const startCents = eurosToCents(body.startPrice)
  const max = cfg.maxPriceCents ?? Infinity
  if (startCents === null || startCents < cfg.minStartCents || startCents > max) return { ok: false, error: 'startPrice' }
  const hasReserve = body.reservePrice !== undefined && body.reservePrice !== null && body.reservePrice !== ''
  const reserveCents = hasReserve ? eurosToCents(body.reservePrice) : null
  if (hasReserve && (reserveCents === null || reserveCents < startCents || reserveCents > max)) return { ok: false, error: 'reservePrice' }
  const handDelivery = body.handDelivery === true
  let shippingCents = 0
  if (!handDelivery) {
    const raw = body.shipping
    const free = raw === 0 || raw === '0' || raw === '0,00' || raw === '0.00'
    const s = free ? 0 : eurosToCents(raw)
    if (s === null || s > SHIPPING_MAX_CENTS) return { ok: false, error: 'shipping' }
    shippingCents = s
  }
  const ends = typeof body.endsAt === 'string' ? Date.parse(body.endsAt) : NaN
  if (!Number.isFinite(ends) || ends - now < MIN_DURATION_MS || ends - now > MAX_DURATION_MS) return { ok: false, error: 'endsAt' }
  const mode = body.mode === 'invite' ? 'invite' : body.mode === 'open' ? 'open' : null
  if (!mode) return { ok: false, error: 'mode' }
  return {
    ok: true,
    value: {
      objectId: body.objectId as string, title, description: description || null, photoPaths: photos,
      startCents, reserveCents, shippingCents, handDelivery, endsAt: new Date(ends).toISOString(), mode,
    },
  }
}

/** Fin par défaut : dans `days` jours, à la même heure, arrondie au quart d'heure. */
export function defaultEndsAt(days: number, now: number = Date.now()): string {
  const q = 15 * 60_000
  return new Date(Math.ceil((now + days * 86_400_000) / q) * q).toISOString()
}

export type BidLite = { bidder_id: string; amount_cents: number; created_at: string; id?: string }

/** Meilleure enchère : la plus haute, à montant égal la première (même ordre que la base). */
export function topBid<T extends BidLite>(bids: T[]): T | null {
  return [...bids].sort((a, b) => b.amount_cents - a.amount_cents || a.created_at.localeCompare(b.created_at) || String(a.id ?? '').localeCompare(String(b.id ?? '')))[0] ?? null
}

/** Montant minimal de la prochaine enchère. */
export function minNextBidCents(startCents: number, bids: BidLite[], stepCents: number): number {
  const top = topBid(bids)
  return top ? top.amount_cents + Math.max(stepCents, 1) : startCents
}

/** Fin d'annonce après une enchère posée à `bidAt` (anti-sniping, même règle que la base). */
export function endsAfterBid(endsAt: number, bidAt: number, snipeSeconds: number): number {
  return endsAt - bidAt < snipeSeconds * 1000 ? endsAt + snipeSeconds * 1000 : endsAt
}

export type ReserveOutcome = { winner: BidLite | null; reserveMet: boolean }

/** Issue d'une clôture : réserve atteinte → le meilleur gagne ; sinon personne. */
export function closingOutcome(reserveCents: number | null, bids: BidLite[]): ReserveOutcome {
  const top = topBid(bids)
  const reserveMet = !!top && (reserveCents === null || top.amount_cents >= reserveCents)
  return { winner: reserveMet ? top : null, reserveMet }
}

// ── Échéances ───────────────────────────────────────────────────────
const H = 3600_000
const D = 86_400_000
export const payByFrom = (closedAt: number, cfg: Pick<MarketConfig, 'paymentHours'>) => new Date(closedAt + cfg.paymentHours * H).toISOString()
export const shipByFrom = (paidAt: number, cfg: Pick<MarketConfig, 'shipDays'>) => new Date(paidAt + cfg.shipDays * D).toISOString()
export const releaseAtFrom = (shippedAt: number, cfg: Pick<MarketConfig, 'releaseDays'>) => new Date(shippedAt + cfg.releaseDays * D).toISOString()

export type OrderLite = {
  status: OrderStatus
  pay_by: string
  ship_by: string | null
  release_at: string | null
  paid_at: string | null
  card_dispute_id?: string | null
}

/** Ce que le cron doit faire de cette commande, maintenant. */
export type DueAction = 'expire' | 'refund_not_shipped' | 'release' | null

export function dueAction(o: OrderLite & { hasOpenDispute: boolean }, now: number = Date.now()): DueAction {
  if (o.status === 'en_attente_paiement' && Date.parse(o.pay_by) <= now) return 'expire'
  if (o.status === 'paye' && o.ship_by && Date.parse(o.ship_by) <= now) return 'refund_not_shipped'
  // Un litige (ouvert dans Tiroir ou contestation bancaire) suspend la libération.
  if (o.status === 'expedie' && o.release_at && Date.parse(o.release_at) <= now && !o.hasOpenDispute && !o.card_dispute_id) return 'release'
  return null
}

/** Actions offertes à chacun selon le statut. */
export function buyerActions(status: OrderStatus, payByPassed: boolean): ('pay' | 'received' | 'dispute')[] {
  if (status === 'en_attente_paiement') return payByPassed ? [] : ['pay']
  if (status === 'paye' || status === 'expedie') return ['received', 'dispute']
  if (status === 'recu') return ['dispute']
  return []
}

export function sellerActions(status: OrderStatus): ('ship')[] {
  return status === 'paye' ? ['ship'] : []
}

/** Le vendeur peut retirer son annonce tant qu'il n'y a pas d'enchère. */
export const canCancelListing = (status: ListingStatus, bidCount: number) => status === 'live' && bidCount === 0
/** Relancer : seulement une annonce close sans vente. */
export const canRelist = (status: ListingStatus) => status === 'ended_unsold' || status === 'cancelled'

export const CARRIER_MAX = 60
export const TRACKING_MAX = 80
export const DISPUTE_MAX = 4000
export type DisputeReason = 'not_received' | 'not_as_described'
export const isDisputeReason = (v: unknown): v is DisputeReason => v === 'not_received' || v === 'not_as_described'

/** Expédition déclarée : transporteur obligatoire (sauf remise en main propre), numéro facultatif. */
export function parseShipment(body: Record<string, unknown>, handDelivery: boolean):
  { ok: true; value: { carrier: string; tracking: string | null } } | { ok: false; error: 'carrier' | 'tracking' } {
  const carrier = handDelivery ? 'main_propre' : typeof body.carrier === 'string' ? body.carrier.replace(/\s+/g, ' ').trim() : ''
  if (!carrier || carrier.length > CARRIER_MAX) return { ok: false, error: 'carrier' }
  const tracking = typeof body.tracking === 'string' ? body.tracking.replace(/\s+/g, '').trim() : ''
  if (tracking.length > TRACKING_MAX || (tracking && !/^[A-Za-z0-9-]+$/.test(tracking))) return { ok: false, error: 'tracking' }
  return { ok: true, value: { carrier, tracking: tracking || null } }
}

/** Lien de suivi pour les transporteurs connus (simple lien, aucune API). */
export function trackingUrl(carrier: string, tracking: string | null): string | null {
  if (!tracking) return null
  const c = carrier.toLowerCase()
  const t = encodeURIComponent(tracking)
  if (c.includes('colissimo') || c.includes('poste')) return `https://www.laposte.fr/outils/suivre-vos-envois?code=${t}`
  if (c.includes('chronopost')) return `https://www.chronopost.fr/tracking-no-cms/suivi-page?listeNumerosLT=${t}`
  if (c.includes('mondial')) return `https://www.mondialrelay.fr/suivi-de-colis/?NumeroExpedition=${t}`
  if (c.includes('ups')) return `https://www.ups.com/track?tracknum=${t}`
  if (c.includes('dhl')) return `https://www.dhl.com/fr-fr/home/suivi.html?tracking-id=${t}`
  return null
}
