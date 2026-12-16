// Tiroir Market — commissions et TVA. Seule source du calcul : la page de
// mise en vente (« tu recevras… »), le champ d'enchère (« total à payer »),
// le Checkout, le transfert au vendeur et les factures appellent cette
// fonction, avec les taux figés sur l'annonce à sa publication.
//
// Règles (décision du 16/12/2026, lib/offers.ts MARKETPLACE_*) :
//   - commission vendeur en pourcentage du prix de vente, TVA COMPRISE :
//     5 % de 3 000 € = 150 € TTC, soit 125 € HT + 25 € de TVA (20 % si Tiroir
//     est assujetti ; en franchise, tout est HT) ;
//   - pas de commission acheteur (taux 0) ; le calcul la garde pour la forme ;
//   - le port n'entre jamais dans l'assiette ;
//   - acheteur : prix + port ;
//   - vendeur  : prix + port − commission TTC.
// Tout en centimes entiers, arrondi au centime le plus proche (0,5 vers le haut).
//
// Module pur, testé (web/__tests__/marketFees.test.ts).
import type { MarketConfig } from './config'

export type FeeSnapshot = {
  sellerBps: number
  buyerBps: number
  minSellerCents: number
  minBuyerCents: number
  vatBps: number
}

export function snapshotOf(cfg: MarketConfig): FeeSnapshot {
  return {
    sellerBps: cfg.sellerFeeBps,
    buyerBps: cfg.buyerFeeBps,
    minSellerCents: cfg.minSellerFeeCents,
    minBuyerCents: cfg.minBuyerFeeCents,
    vatBps: cfg.vatBps,
  }
}

/** Instantané lu en base (jsonb) : refuse tout ce qui n'a pas la bonne forme. */
export function parseSnapshot(raw: unknown): FeeSnapshot | null {
  const o = raw && typeof raw === 'object' ? raw as Record<string, unknown> : null
  if (!o) return null
  const keys = ['sellerBps', 'buyerBps', 'minSellerCents', 'minBuyerCents', 'vatBps'] as const
  if (!keys.every(k => Number.isInteger(o[k]) && (o[k] as number) >= 0)) return null
  return Object.fromEntries(keys.map(k => [k, o[k]])) as FeeSnapshot
}

/** a × bps / 10 000, arrondi au centime (demi vers le haut), sur des entiers. */
export function applyBps(cents: number, bps: number): number {
  return Math.floor((cents * bps + 5000) / 10000)
}

export type OrderAmounts = {
  priceCents: number
  shippingCents: number
  buyerFeeHtCents: number
  buyerFeeVatCents: number
  sellerFeeHtCents: number
  sellerFeeVatCents: number
  /** Ce que l'acheteur paie. */
  buyerTotalCents: number
  /** Ce que le vendeur reçoit (transfert Stripe). */
  sellerNetCents: number
  /** Chiffre d'affaires de Tiroir sur la vente, HT et TVA. */
  platformHtCents: number
  platformVatCents: number
}

export function orderAmounts(priceCents: number, shippingCents: number, s: FeeSnapshot): OrderAmounts {
  if (!Number.isInteger(priceCents) || priceCents <= 0) throw new Error('prix invalide')
  if (!Number.isInteger(shippingCents) || shippingCents < 0) throw new Error('port invalide')
  const buyerFeeHtCents = Math.max(s.minBuyerCents, applyBps(priceCents, s.buyerBps))
  const buyerFeeVatCents = applyBps(buyerFeeHtCents, s.vatBps)
  // Jamais plus que ce que la vente rapporte au vendeur.
  const gross = priceCents + shippingCents
  // Commission TTC d'abord (5 % du prix), puis sa part de TVA : HT = TTC / (1 + taux), arrondi au centime.
  const sellerFeeTtcCents = Math.max(s.minSellerCents, applyBps(priceCents, s.sellerBps))
  let sellerFeeHtCents = Math.floor((sellerFeeTtcCents * 10000 + (10000 + s.vatBps) / 2) / (10000 + s.vatBps))
  let sellerFeeVatCents = sellerFeeTtcCents - sellerFeeHtCents
  if (sellerFeeHtCents + sellerFeeVatCents > gross) {
    sellerFeeHtCents = Math.floor(gross * 10000 / (10000 + s.vatBps))
    sellerFeeVatCents = gross - sellerFeeHtCents
  }
  return {
    priceCents,
    shippingCents,
    buyerFeeHtCents,
    buyerFeeVatCents,
    sellerFeeHtCents,
    sellerFeeVatCents,
    buyerTotalCents: gross + buyerFeeHtCents + buyerFeeVatCents,
    sellerNetCents: gross - sellerFeeHtCents - sellerFeeVatCents,
    platformHtCents: buyerFeeHtCents + sellerFeeHtCents,
    platformVatCents: buyerFeeVatCents + sellerFeeVatCents,
  }
}

/** « 12,5 » ou 12.5 → 1250 centimes ; null si ce n'est pas un montant positif à deux décimales au plus. */
export function eurosToCents(raw: unknown): number | null {
  const text = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw.replace(/[\s  €]/g, '').replace(',', '.') : ''
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null
  const [int, dec = ''] = text.split('.')
  const cents = Number(int) * 100 + Number((dec + '00').slice(0, 2))
  return cents > 0 && cents < 1e10 ? cents : null
}

export const centsToEuros = (cents: number): number => cents / 100
