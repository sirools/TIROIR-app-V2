// lib/shareAuctions.ts — « Tout mettre aux enchères » depuis un partage :
// une vente aux enchères par objet (une enchère Tiroir vend un lot à un seul
// prix : pour enchérir vêtement par vêtement, il en faut une par vêtement).
//
// Règles pures, sans base (testées par __tests__/shareAuctions.test.ts) ;
// la création est dans lib/auctionServer.ts (createShareAuctions), la page
// dans pages/s/[token].tsx, la route dans pages/api/shares/[token]/encheres.ts.
//
// Prix de départ : un pourcentage du prix de vente de l'objet (le lot entier
// si c'est un lot), arrondi à l'euro, au moins 1 €. Prix de réserve, au choix :
// le prix de vente (en dessous, l'objet n'est pas vendu). Un objet sans prix
// de vente prend le prix de départ commun s'il est donné, sinon il est laissé
// de côté. Jamais un objet vendu, donné, perdu, ni déjà dans une vente ouverte.
import { onOtherPlatform } from './bridges'
import { CUSTOM_END_MAX_MS, CUSTOM_END_MIN_MS, DURATIONS, TITLE_MAX, parseAmount } from './auction'

export type BulkAuctionInput = {
  /** Prix de départ, en % du prix de vente (10 à 100). */
  percent: number
  /** Prix de réserve = prix de vente. */
  reserveAtSalePrice: boolean
  /** Prix de départ des objets sans prix de vente ; null : ils sont laissés de côté. */
  fallbackStart: number | null
  /** Fin choisie (ISO) ; prime sur `days`. */
  endsAt: string | null
  days: (typeof DURATIONS)[number]
}

export type BulkAuctionError = 'percent' | 'fallbackStart' | 'endsAt' | 'days'

export const PERCENT_MIN = 10
export const PERCENT_MAX = 100

export function parseBulkAuction(body: Record<string, unknown>, now: number = Date.now()):
  { ok: true; value: BulkAuctionInput } | { ok: false; error: BulkAuctionError } {
  const percent = Number(body.percent)
  if (!Number.isInteger(percent) || percent < PERCENT_MIN || percent > PERCENT_MAX) return { ok: false, error: 'percent' }
  const hasFallback = body.fallbackStart !== undefined && body.fallbackStart !== null && body.fallbackStart !== ''
  const fallbackStart = hasFallback ? parseAmount(body.fallbackStart) : null
  if (hasFallback && fallbackStart === null) return { ok: false, error: 'fallbackStart' }
  let endsAt: string | null = null
  let days = Number(body.days)
  if (typeof body.endsAt === 'string' && body.endsAt.trim()) {
    const at = Date.parse(body.endsAt)
    if (!Number.isFinite(at) || at < now + CUSTOM_END_MIN_MS || at > now + CUSTOM_END_MAX_MS) return { ok: false, error: 'endsAt' }
    endsAt = new Date(at).toISOString()
    if (!(DURATIONS as readonly number[]).includes(days)) days = DURATIONS[0]
  } else if (!(DURATIONS as readonly number[]).includes(days)) return { ok: false, error: 'days' }
  return { ok: true, value: { percent, reserveAtSalePrice: body.reserveAtSalePrice === true, fallbackStart, endsAt, days: days as BulkAuctionInput['days'] } }
}

export type AuctionableObject = {
  id: string
  title: string | null
  status: string | null
  quantity: number | null
  sale_price: number | null
  sale_price_lot: number | null
  /** 'vinted' ou 'vestiaire_collective' : en vente ailleurs, laissé de côté (lib/bridges.ts). */
  listing_platform?: string | null
}

export type PlannedAuction = { id: string; title: string; startPrice: number; reservePrice: number | null }
export type SkipReason = 'unavailable' | 'running' | 'noPrice'

/** Le prix de vente de l'objet entier : le prix du lot, sinon le prix unitaire × la quantité. */
export function wholePrice(o: AuctionableObject): number | null {
  if (o.sale_price_lot !== null && o.sale_price_lot > 0) return Number(o.sale_price_lot)
  if (o.sale_price !== null && o.sale_price > 0) return Number(o.sale_price) * Math.max(1, o.quantity ?? 1)
  return null
}

export function planShareAuctions(
  objects: AuctionableObject[], running: Set<string>, input: BulkAuctionInput,
): { create: PlannedAuction[]; skipped: { id: string; reason: SkipReason }[] } {
  const create: PlannedAuction[] = []
  const skipped: { id: string; reason: SkipReason }[] = []
  for (const o of objects) {
    if (['sold', 'given', 'lost'].includes(o.status ?? '') || onOtherPlatform(o)) { skipped.push({ id: o.id, reason: 'unavailable' }); continue }
    if (running.has(o.id)) { skipped.push({ id: o.id, reason: 'running' }); continue }
    const price = wholePrice(o)
    let startPrice: number
    let reservePrice: number | null = null
    if (price === null) {
      if (input.fallbackStart === null) { skipped.push({ id: o.id, reason: 'noPrice' }); continue }
      startPrice = input.fallbackStart
    } else {
      startPrice = Math.max(1, Math.round(price * input.percent / 100))
      if (input.reserveAtSalePrice && price > startPrice) reservePrice = Math.round(price * 100) / 100
    }
    const title = (o.title ?? '').replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX).trim() || 'Tiroir'
    create.push({ id: o.id, title, startPrice, reservePrice })
  }
  return { create, skipped }
}

/** Ce que le partage montre d'une enchère sur un objet : en cours, ou adjugée. */
export type ShareAuctionBadge = {
  token: string
  /** Le montant à battre : la meilleure enchère, ou le prix de départ ; adjugée, le prix de vente. */
  price: number
  currency: string
  bids: number
  endsAt: string
  /** Terminée (ou adjugée avant la fin) avec un gagnant, pas encore remise : on n'enchérit plus, on n'offre plus. */
  sold?: boolean
}
