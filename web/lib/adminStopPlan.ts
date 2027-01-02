// Retirer un palier payant depuis le back-office (Comptes › « Gratuit »)
// sans laisser courir le paiement. Trois cas, selon qui encaisse :
//   stripe  abonnement du site en cours : on programme sa fin à la fin de
//           la période payée (lib/stripe/cancel.ts), l'accès reste jusque-là ;
//   store   abonnement Apple ou Google en cours : seul le client peut
//           l'arrêter chez Apple ; le palier ne bouge pas, on rend le lien
//           à lui envoyer, et la fin de l'accès suivra par le webhook ;
//   direct  rien ne se paie (offert, facture, abonnement terminé) : le
//           palier change tout de suite.
// Module sans accès à la base ni à Stripe, testable.
import { STORE_MANAGE_URL, type Store, type StoreRow } from './subscriptionState'

export type StopProfile = {
  plan: string | null
  plan_source: string | null
  subscription_status: string | null
  stripe_subscription_id: string | null
}
export const STOP_COLUMNS = 'plan, plan_source, subscription_status, stripe_subscription_id, stripe_customer_id, stripe_livemode'

export type StopRoute =
  | { kind: 'direct' }
  | { kind: 'stripe' }
  | { kind: 'store'; store: Store; periodEnd: string | null; cancelled: boolean; manageUrl: string }

const LIVE = ['active', 'trialing', 'past_due']

/** Abonnement d'un store encore payé : vivant au journal, période non échue. */
export function liveStoreSubscription(rows: StoreRow[], now: Date = new Date()): (StoreRow & { source: Store }) | null {
  return rows
    .filter((r): r is StoreRow & { source: Store } => (r.source === 'apple' || r.source === 'google') && LIVE.includes(r.status))
    // En retard de paiement : le store réessaie encore, même période échue.
    .filter(r => r.status === 'past_due' || !r.current_period_end || new Date(r.current_period_end) > now)
    .sort((a, b) => (b.current_period_end ?? '').localeCompare(a.current_period_end ?? ''))[0] ?? null
}

export function stopRoute(profile: StopProfile, storeRows: StoreRow[], now: Date = new Date()): StopRoute {
  if (profile.plan_source === 'web' && profile.stripe_subscription_id && LIVE.includes(profile.subscription_status ?? '')) {
    return { kind: 'stripe' }
  }
  const sub = liveStoreSubscription(storeRows, now)
  if (sub) {
    return {
      kind: 'store', store: sub.source, periodEnd: sub.current_period_end,
      cancelled: !!sub.cancel_at_period_end, manageUrl: STORE_MANAGE_URL[sub.source],
    }
  }
  return { kind: 'direct' }
}

/** Le changement demandé baisse-t-il le palier (Pro → Premium, ou → gratuit) ? */
const RANK: Record<string, number> = { free: 0, premium: 1, pro: 2 }
export const lowersPlan = (from: string | null, to: string) => (RANK[to] ?? 0) < (RANK[from ?? 'free'] ?? 0)

const day = (iso: string | null) => iso
  ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' })
  : null

/** Ce que le back-office répond quand le store encaisse encore. */
export function storeRefusal(route: Extract<StopRoute, { kind: 'store' }>): string {
  const name = route.store === 'apple' ? 'Apple' : 'Google'
  const end = day(route.periodEnd)
  if (route.cancelled) {
    return `Rien à faire : l’abonnement ${name} est déjà résilié. L’accès s’arrêtera tout seul${end ? ` le ${end}` : ' à la fin de la période payée'}.`
  }
  return `Palier inchangé : ce compte paie encore par ${name}${end ? ` (période jusqu’au ${end})` : ''}, et seul le client peut arrêter ce paiement. Envoyez-lui le lien ci-dessous ; l’accès s’arrêtera tout seul à la fin de la période payée.`
}
