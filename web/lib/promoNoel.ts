// Coupon de Noël 2026 : −24 % sur Premium (mensuel ou annuel), sur la
// première échéance seulement, jusqu'au 31 janvier 2027 inclus (heure de
// Paris). Offert à la sortie du labyrinthe Torix 360°, utilisable par
// quiconque a le code (décision de Clément, 06/12/2026).
//
// Le coupon et son code existent dans Stripe (scripts/stripe-setup.mjs, qui
// reprend ces valeurs ; le test web/__tests__/promoNoel.test.ts les compare).
// Stripe applique lui-même la réduction et ses limites : ce module ne sert
// qu'à afficher le prix réduit et à refuser tôt un code hors offre.
import type { BillingPeriod, PlanTier } from './stripeConfig'

export const PROMO_NOEL = {
  code: 'NOEL24',
  /** Identifiant du coupon dans Stripe (le code client pointe dessus). */
  couponId: 'tiroir_noel_2026_premium',
  percentOff: 24,
  tier: 'premium' as PlanTier,
  /** Fin de validité : 1er février 2027, 0 h, heure de Paris (exclu). */
  until: Date.parse('2027-02-01T00:00:00+01:00'),
} as const

/**
 * Un an de Premium offert au gagnant du labyrinthe Torix 360° (décision de
 * Clément, 15/12/2026) : un code personnel par compte, PORTE + 8 signes,
 * créé dans Stripe au passage de la porte (lib/labyrintheCadeau.ts) et
 * rattaché au coupon −100 % « une fois » que Clément crée lui-même
 * (variable STRIPE_COUPON_LABYRINTHE). Premium à l'année seulement.
 *
 * Ici, seule la forme du code est reconnue : c'est le paiement
 * (/api/stripe/subscription) qui vérifie en base qu'il appartient bien au
 * compte connecté, et Stripe qu'il n'a pas déjà servi.
 */
export const PROMO_LABYRINTHE = {
  prefixe: 'PORTE',
  percentOff: 100,
  tier: 'premium' as PlanTier,
  period: 'yearly' as BillingPeriod,
  /** Le code personnel s'utilise jusqu'au 31 janvier 2027 inclus, comme NOEL24. */
  until: Date.parse('2027-02-01T00:00:00+01:00'),
} as const

/** Forme d'un code du labyrinthe : PORTE + 8 signes sans ambiguïté (ni 0/O, ni 1/I). */
export const CODE_LABYRINTHE = /^PORTE[A-HJ-NP-Z2-9]{8}$/

export interface Promo {
  code: string
  percentOff: number
  tier: PlanTier
  until: number
  /** 'noel' : NOEL24, partagé ; 'labyrinthe' : code personnel, un an offert. */
  kind: 'noel' | 'labyrinthe'
  /** Période imposée (le code du labyrinthe : l'année seulement). */
  period?: BillingPeriod
}

const NOEL: Promo = { code: PROMO_NOEL.code, percentOff: PROMO_NOEL.percentOff, tier: PROMO_NOEL.tier, until: PROMO_NOEL.until, kind: 'noel' }

/**
 * Le code lu dans l'adresse (?code=NOEL24, ?code=PORTE…), s'il vaut pour ce
 * palier (et cette période) aujourd'hui.
 */
export function promoFor(raw: unknown, tier: PlanTier, now = Date.now(), period?: BillingPeriod): Promo | null {
  const value = Array.isArray(raw) ? raw[0] : raw
  if (typeof value !== 'string') return null
  const code = value.trim().toUpperCase()
  if (code === PROMO_NOEL.code) {
    if (tier !== PROMO_NOEL.tier || now >= PROMO_NOEL.until) return null
    return NOEL
  }
  if (CODE_LABYRINTHE.test(code)) {
    const l = PROMO_LABYRINTHE
    if (tier !== l.tier || period !== l.period || now >= l.until) return null
    return { code, percentOff: l.percentOff, tier: l.tier, until: l.until, kind: 'labyrinthe', period: l.period }
  }
  return null
}

/** Montant après réduction, arrondi au centime. */
export function discounted(amount: number, promo: Promo | null): number {
  return promo ? Math.round(amount * (100 - promo.percentOff)) / 100 : amount
}
