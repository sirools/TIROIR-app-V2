// Paiement en ligne des ventes de Tiroir (offre acceptée, enchère gagnée,
// achat au prix affiché) — règles pures, sans base ni Stripe, testées dans
// web/__tests__/salePayment.test.ts. Le côté serveur est lib/market/sales.ts.
import { MARKETPLACE_MAX_EUR, MARKETPLACE_MIN_EUR } from '../offers'

export type SaleSource = 'offer' | 'auction' | 'fixed'
export const SALE_SOURCES: SaleSource[] = ['offer', 'auction', 'fixed']

/** Montant en devise (numeric de la base) → centimes entiers. */
export const toCents = (amount: number) => Math.round(amount * 100)

export type PayBlock = 'SELLER_INACTIVE' | 'CURRENCY' | 'TOO_LOW' | 'TOO_HIGH'

/**
 * Peut-on payer cette vente en ligne ? Seulement si le vendeur a un compte
 * Stripe actif, en euros, de 20 € à 5 000 € (décision du 16/12/2026).
 * Sinon, la vente se règle en main propre, comme avant.
 */
export function payBlock(p: { priceCents: number; currency: string; sellerActive: boolean }): PayBlock | null {
  if (!p.sellerActive) return 'SELLER_INACTIVE'
  if (p.currency.toUpperCase() !== 'EUR') return 'CURRENCY'
  if (p.priceCents < MARKETPLACE_MIN_EUR * 100) return 'TOO_LOW'
  if (p.priceCents > MARKETPLACE_MAX_EUR * 100) return 'TOO_HIGH'
  return null
}

/** Achat au prix affiché : l'objet est bloqué 1 h le temps de payer, pas 48 h. */
/** Vente payée en ligne, remise en main propre : délai pour se retrouver, en jours. */
export const HAND_DAYS = 14

export const FIXED_PAY_MS = 3600_000

/** Date limite de paiement d'une commande ouverte à `now`. */
export function payByOf(source: SaleSource, now: number, paymentHours: number): string {
  return new Date(now + (source === 'fixed' ? FIXED_PAY_MS : paymentHours * 3600_000)).toISOString()
}

export type Delivery = 'hand' | 'post'

/**
 * Livraison choisie par l'acheteur : main propre (sans port) ou envoi
 * postal au prix fixé par le vendeur (null = le vendeur n'envoie pas).
 */
export function deliveryOf(choice: unknown, sellerShippingCents: number | null): { ok: true; handDelivery: boolean; shippingCents: number } | { ok: false; error: 'NO_SHIPPING' | 'DELIVERY' } {
  if (choice === 'hand') return { ok: true, handDelivery: true, shippingCents: 0 }
  if (choice !== 'post') return { ok: false, error: 'DELIVERY' }
  if (sellerShippingCents === null) return { ok: false, error: 'NO_SHIPPING' }
  return { ok: true, handDelivery: false, shippingCents: sellerShippingCents }
}

/** Port saisi par le vendeur : '' ou null = pas d'envoi ; sinon 0 à 1 000 €. */
export function parseShipping(raw: unknown): { ok: true; cents: number | null } | { ok: false } {
  if (raw === null || raw === undefined || raw === '') return { ok: true, cents: null }
  const text = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw.replace(/[\s  €]/g, '').replace(',', '.') : ''
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return { ok: false }
  const cents = toCents(Number(text))
  return cents >= 0 && cents <= 100_000 ? { ok: true, cents } : { ok: false }
}

export type BidLite = { bidder_id: string; amount: number; created_at: string }

/**
 * Second enchérisseur quand le gagnant n'a pas payé : la meilleure offre de
 * chaque membre qui n'a pas encore eu sa chance, la plus haute d'abord (à
 * égalité, la première arrivée) ; seulement si elle atteint la réserve.
 */
export function nextBidder(bids: BidLite[], alreadyAsked: Iterable<string>, reserve: number | null): BidLite | null {
  const asked = new Set(alreadyAsked)
  const best = new Map<string, BidLite>()
  for (const b of bids) {
    if (asked.has(b.bidder_id)) continue
    const cur = best.get(b.bidder_id)
    if (!cur || b.amount > cur.amount || (b.amount === cur.amount && b.created_at < cur.created_at)) best.set(b.bidder_id, b)
  }
  const next = [...best.values()].sort((a, b) => b.amount - a.amount || a.created_at.localeCompare(b.created_at))[0] ?? null
  return next && (reserve === null || next.amount >= reserve) ? next : null
}
