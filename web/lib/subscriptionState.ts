// État de l'abonnement d'un compte, pour « Mon abonnement » (/abonnement)
// et la carte Abonnement de Mon compte. Module sans dépendance, testable :
// il lit des lignes déjà chargées (profiles, journal subscriptions), il ne
// parle ni à la base ni à Stripe.
//
// Trois origines pour un palier payant, et autant de façons de résilier :
//   web     abonnement du site (Stripe)      → portail client Stripe ;
//   app     achat dans l'app (RevenueCat)    → réglages de l'App Store ou
//                                               de Google Play ;
//   invoice Pro sur facture ou par une équipe → pas de résiliation en ligne ;
//   gift    Premium à vie offert (back-office) → rien à payer ni à résilier.

export type PaidTier = 'premium' | 'pro'
export type SubscriptionSource = 'web' | 'app' | 'invoice' | 'gift'
export type Store = 'apple' | 'google'

/** Colonnes de profiles lues (select PROFILE_COLUMNS). */
export type ProfileRow = {
  plan: string | null
  pro_expires_at: string | null
  pro_invoice_ref: string | null
  plan_source: string | null
  subscription_status: string | null
  subscription_period_end: string | null
  subscription_cancel_at_period_end: boolean | null
  stripe_customer_id: string | null
  stripe_livemode?: boolean | null
}
export const PROFILE_COLUMNS = 'plan, pro_expires_at, pro_invoice_ref, plan_source, subscription_status, subscription_period_end, subscription_cancel_at_period_end, stripe_customer_id, stripe_livemode'

/** Ligne du journal public.subscriptions (achats des stores). */
export type StoreRow = { source: string; status: string; current_period_end: string | null; cancel_at_period_end: boolean | null }

export type SubscriptionState = {
  plan: 'free' | PaidTier
  source: SubscriptionSource | null
  /** État Stripe (active, trialing, past_due…) : abonnement du site seulement. */
  status: string | null
  /** Prochaine échéance, ou fin d'accès si résilié (ISO). Null si inconnue. */
  periodEnd: string | null
  cancelAtPeriodEnd: boolean
  /** Store de l'achat fait dans l'app, quand le journal le connaît. */
  store: Store | null
  /** Un client Stripe existe : le portail (carte, factures, résiliation) peut s'ouvrir. */
  canManage: boolean
}

const LIVE = ['active', 'trialing', 'past_due']

/**
 * Palier effectif et origine. `today` : date du jour (AAAA-MM-JJ), pour
 * un Pro à durée fixe arrivé à son terme (comme effective_plan en base).
 */
export function subscriptionFromProfile(row: ProfileRow, today: string, storeRows: StoreRow[] = []): SubscriptionState {
  const expired = row.plan === 'pro' && !!row.pro_expires_at && row.pro_expires_at < today
  const plan: SubscriptionState['plan'] = !expired && (row.plan === 'premium' || row.plan === 'pro') ? row.plan : 'free'
  const source: SubscriptionState['source'] = plan === 'free' ? null
    : row.plan_source === 'web' ? 'web'
    : row.plan_source === 'gift' ? 'gift'
    : row.pro_invoice_ref ? 'invoice' : 'app'
  const base = { plan, source, status: null, periodEnd: null, cancelAtPeriodEnd: false, store: null, canManage: !!row.stripe_customer_id }

  if (source === 'web') {
    return { ...base, status: row.subscription_status, periodEnd: row.subscription_period_end, cancelAtPeriodEnd: !!row.subscription_cancel_at_period_end }
  }
  if (source === 'invoice') return { ...base, periodEnd: row.pro_expires_at }
  if (source === 'app') {
    // L'achat en cours dans le journal : le plus lointain des abonnements vivants.
    const live = storeRows
      .filter(r => (r.source === 'apple' || r.source === 'google') && LIVE.includes(r.status))
      .sort((a, b) => (b.current_period_end ?? '').localeCompare(a.current_period_end ?? ''))[0]
    if (live) return { ...base, periodEnd: live.current_period_end, cancelAtPeriodEnd: !!live.cancel_at_period_end, store: live.source as Store }
  }
  return base
}

/** Gestion des abonnements chez Apple et chez Google (pages officielles). */
export const STORE_MANAGE_URL: Record<Store, string> = {
  apple: 'https://apps.apple.com/account/subscriptions',
  google: 'https://play.google.com/store/account/subscriptions',
}

/**
 * Ce que /abonnement montre.
 *   offers   retour à la page des offres (visiteur, ou compte gratuit sans offre choisie) ;
 *   signup   offre choisie, pas de compte : création de compte, puis retour ici ;
 *   checkout offre choisie, compte gratuit : récapitulatif et paiement ;
 *   mine     compte déjà abonné : son abonnement, jamais la grille des prix
 *            (même arrivé avec une offre dans l'adresse).
 */
export type SubscriptionView = 'offers' | 'signup' | 'checkout' | 'mine'
export function subscriptionView({ signedIn, paid, offer }: { signedIn: boolean; paid: boolean; offer: boolean }): SubscriptionView {
  if (!signedIn) return offer ? 'signup' : 'offers'
  if (paid) return 'mine'
  return offer ? 'checkout' : 'offers'
}
