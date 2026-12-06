// Coupon de Noël 2026 : −24 % sur Premium (mensuel ou annuel), sur la
// première échéance seulement, jusqu'au 31 janvier 2027 inclus (heure de
// Paris). Offert à la sortie du labyrinthe Torix 360°, utilisable par
// quiconque a le code (décision de Clément, 06/12/2026).
//
// Le coupon et son code existent dans Stripe (scripts/stripe-setup.mjs, qui
// reprend ces valeurs ; le test web/__tests__/promoNoel.test.ts les compare).
// Stripe applique lui-même la réduction et ses limites : ce module ne sert
// qu'à afficher le prix réduit et à refuser tôt un code hors offre.
import type { PlanTier } from './stripeConfig'

export const PROMO_NOEL = {
  code: 'NOEL24',
  /** Identifiant du coupon dans Stripe (le code client pointe dessus). */
  couponId: 'tiroir_noel_2026_premium',
  percentOff: 24,
  tier: 'premium' as PlanTier,
  /** Fin de validité : 1er février 2027, 0 h, heure de Paris (exclu). */
  until: Date.parse('2027-02-01T00:00:00+01:00'),
} as const

export type Promo = typeof PROMO_NOEL

/** Le code lu dans l'adresse (?code=NOEL24), s'il vaut pour ce palier aujourd'hui. */
export function promoFor(raw: unknown, tier: PlanTier, now = Date.now()): Promo | null {
  const value = Array.isArray(raw) ? raw[0] : raw
  if (typeof value !== 'string') return null
  if (value.trim().toUpperCase() !== PROMO_NOEL.code) return null
  if (tier !== PROMO_NOEL.tier || now >= PROMO_NOEL.until) return null
  return PROMO_NOEL
}

/** Montant après réduction, arrondi au centime. */
export function discounted(amount: number, promo: Promo | null): number {
  return promo ? Math.round(amount * (100 - promo.percentOff)) / 100 : amount
}
