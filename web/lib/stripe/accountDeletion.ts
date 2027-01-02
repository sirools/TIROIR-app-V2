// Suppression d'un compte : arrêter tout de suite ses abonnements du site,
// pour qu'un compte effacé ne soit plus jamais prélevé. Appelé par la
// fonction Supabase delete-account, AVANT d'effacer quoi que ce soit
// (POST /api/stripe/end-for-deletion) : si Stripe ne répond pas, le compte
// n'est pas supprimé.
//
// À la différence de « Résilier » (cancel.ts), l'arrêt est immédiat : il
// n'y a plus de compte pour profiter de la fin de la période. Rien n'est
// remboursé ni facturé en plus.
//
// On part du client Stripe du compte, pas du seul abonnement noté : un
// doublon oublié serait prélevé lui aussi. Les abonnements Business, d'une
// organisation, ne sont pas touchés (individualSubscription les écarte).
import { StripeApiError, type StripeCall } from './api'
import { individualSubscription, readSubscription } from './subscriptions'

export const DELETION_COLUMNS = 'stripe_customer_id, stripe_livemode'
export type DeletionAccount = { userId: string; stripe_customer_id: string | null; stripe_livemode: boolean | null }

const ENDED = ['canceled', 'incomplete_expired']

/** Arrête les abonnements du compte ; renvoie leurs identifiants. */
export async function endForDeletion(account: DeletionAccount, { stripe, livemode }: { stripe: StripeCall; livemode: boolean }): Promise<string[]> {
  // Jamais client, ou client de l'autre mode (test) : rien n'est prélevé.
  if (!account.stripe_customer_id || account.stripe_livemode !== livemode) return []

  let list: { data: { id: string; status: string }[] }
  try {
    list = await stripe('GET', '/v1/subscriptions', { customer: account.stripe_customer_id, status: 'all', limit: 100 })
  } catch (e) {
    if (e instanceof StripeApiError && e.code === 'resource_missing') return [] // client effacé chez Stripe
    throw e
  }

  const ended: string[] = []
  for (const { id, status } of list.data) {
    if (ENDED.includes(status)) continue
    // Relu en entier : le palier d'un prix archivé se lit sur son produit.
    const sub = individualSubscription(await readSubscription(stripe, id))
    if (!sub || ENDED.includes(sub.status)) continue
    if (sub.userId !== null && sub.userId !== account.userId) continue
    await stripe('DELETE', `/v1/subscriptions/${sub.id}`, { invoice_now: false, prorate: false })
    ended.push(sub.id)
  }
  return ended
}
