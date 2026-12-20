// Chiffres des conditions des ventes, tirés du code qui les applique : un
// changement de commission, de plafond ou de délai change le texte (et le
// test legalVentes.test.ts vérifie que chaque langue les affiche).
import { marketConfig } from '../../../lib/market/config'
import { FIXED_PAY_MS, HAND_DAYS } from '../../../lib/market/saleRules'
import { DAC7_MAX_EXCLUDED_CENTS, DAC7_MIN_SALES } from '../../../lib/market/dac7'
import { MARKETPLACE_FEE_RATE, MARKETPLACE_MAX_EUR, MARKETPLACE_MIN_EUR } from '../../../lib/offers'

// Délais par défaut (sans variable d'environnement) : ceux de la production.
const cfg = marketConfig({})

export const SALES_TERMS = {
  feePercent: Math.round(MARKETPLACE_FEE_RATE * 100),
  minEuros: MARKETPLACE_MIN_EUR,
  maxEuros: MARKETPLACE_MAX_EUR,
  payHours: cfg.paymentHours,
  fixedPayHours: Math.round(FIXED_PAY_MS / 3_600_000),
  handDays: HAND_DAYS,
  shipDays: cfg.shipDays,
  releaseDays: cfg.releaseDays,
  /** CGI art. 150 UA : plus-value exonérée sous ce prix de cession. */
  taxExemptEuros: 5000,
  /** CGI art. 1649 ter A (DAC7) : seuils de déclaration du vendeur. */
  dac7Sales: DAC7_MIN_SALES,
  dac7Euros: DAC7_MAX_EXCLUDED_CENTS / 100,
} as const

/** Date de la dernière mise à jour du texte français (AAAA-MM-JJ). */
export const SALES_TERMS_UPDATED = '2026-12-20'
