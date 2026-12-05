// Tiroir Market — configuration, lue dans l'environnement du serveur.
// Rien en dur : commissions, minimums, délais et clés Stripe viennent des
// variables MARKET_* (valeurs par défaut validées par le fondateur le
// 05/12/2026 : commissions HT, 8 % vendeur, 3 % acheteur, minimum 2 € HT
// vendeur et 1 € HT acheteur). Voir strategie/tiroir-market.md.
//
// Module sans dépendance Next, testable.
import { vatRate, type Env, type StripeEnv, type StripeMode } from '../stripeConfig'

export type MarketConfig = {
  /** Commission vendeur, en points de base (800 = 8 %), HT. */
  sellerFeeBps: number
  /** Commission acheteur, en points de base (300 = 3 %), HT. */
  buyerFeeBps: number
  /** Minimum de commission vendeur, centimes HT. */
  minSellerFeeCents: number
  /** Minimum de commission acheteur, centimes HT. */
  minBuyerFeeCents: number
  /** TVA sur les commissions (2000 = 20 %, 0 en franchise). */
  vatBps: number
  /** Prix de départ minimal, centimes. */
  minStartCents: number
  /** Pas minimal entre deux enchères, centimes. */
  bidStepCents: number
  /** Anti-sniping : prolongation (et fenêtre) en secondes. */
  antiSnipeSeconds: number
  /** Délai de paiement du gagnant, heures. */
  paymentHours: number
  /** Délai d'expédition, jours. */
  shipDays: number
  /** Libération automatique après l'expédition déclarée, jours. */
  releaseDays: number
  /** Adresses de livraison effacées N jours après la clôture de la commande. */
  addressRetentionDays: number
  /** Alerte admin : fonds conservés depuis plus de N jours (Stripe : 90 j au plus). */
  holdAlertDays: number
}

const num = (raw: string | undefined, fallback: number, min: number, max: number): number => {
  const n = Number(String(raw ?? '').trim().replace(',', '.'))
  return raw !== undefined && raw.trim() !== '' && Number.isFinite(n) && n >= min && n <= max ? n : fallback
}

export function marketConfig(env: Env = process.env): MarketConfig {
  return {
    sellerFeeBps: Math.round(num(env.MARKET_SELLER_FEE_PERCENT, 8, 0, 50) * 100),
    buyerFeeBps: Math.round(num(env.MARKET_BUYER_FEE_PERCENT, 3, 0, 50) * 100),
    minSellerFeeCents: Math.round(num(env.MARKET_MIN_SELLER_FEE_EUR, 2, 0, 100) * 100),
    minBuyerFeeCents: Math.round(num(env.MARKET_MIN_BUYER_FEE_EUR, 1, 0, 100) * 100),
    vatBps: Math.round(vatRate(env) * 10000),
    minStartCents: Math.round(num(env.MARKET_MIN_START_EUR, 5, 1, 10000) * 100),
    bidStepCents: Math.round(num(env.MARKET_BID_STEP_EUR, 1, 0.01, 1000) * 100),
    antiSnipeSeconds: Math.round(num(env.MARKET_ANTI_SNIPE_SECONDS, 120, 0, 3600)),
    paymentHours: Math.round(num(env.MARKET_PAYMENT_HOURS, 48, 1, 24 * 14)),
    shipDays: Math.round(num(env.MARKET_SHIP_DAYS, 5, 1, 30)),
    releaseDays: Math.round(num(env.MARKET_RELEASE_DAYS, 10, 1, 60)),
    addressRetentionDays: Math.round(num(env.MARKET_ADDRESS_RETENTION_DAYS, 90, 1, 3650)),
    holdAlertDays: Math.round(num(env.MARKET_HOLD_ALERT_DAYS, 60, 1, 89)),
  }
}

/** Interrupteur global : `MARKET_ENABLED=1`. Sans lui, le Market n'existe pour personne. */
export function marketSwitchOn(env: Env = process.env): boolean {
  return env.MARKET_ENABLED?.trim() === '1'
}

export type MarketStripeEnv = StripeEnv & {
  /** Secret du second endpoint, « comptes connectés » (account.updated…). */
  connectWebhookSecret: string | null
  /** Taux de TVA Stripe (HT + 20 %) pour les factures de commission. */
  taxRateId: string | null
}

/**
 * Clés Stripe du Market, distinctes de celles des abonnements : le Market
 * se teste en mode test sur tiroir.app pendant que les abonnements
 * tournent en réel. MARKET_STRIPE_MODE doit correspondre à la clé.
 */
export function marketStripeEnv(env: Env = process.env): MarketStripeEnv | null {
  const secretKey = env.MARKET_STRIPE_SECRET_KEY?.trim()
  const mode = env.MARKET_STRIPE_MODE?.trim()
  if (!secretKey || (mode !== 'test' && mode !== 'live')) return null
  const keyMode: StripeMode | null = /^(sk|rk)_live_/.test(secretKey) ? 'live' : /^(sk|rk)_test_/.test(secretKey) ? 'test' : null
  if (keyMode !== mode) {
    console.error(`[market] MARKET_STRIPE_MODE=${mode} ne correspond pas à la clé (${keyMode ?? 'inconnue'}) : Market fermé.`)
    return null
  }
  const tax = env.MARKET_STRIPE_TAX_RATE_ID?.trim()
  return {
    secretKey,
    mode,
    webhookSecret: env.MARKET_STRIPE_WEBHOOK_SECRET?.trim() || null,
    connectWebhookSecret: env.MARKET_STRIPE_CONNECT_WEBHOOK_SECRET?.trim() || null,
    taxRateId: tax && tax.startsWith('txr_') ? tax : null,
  }
}
