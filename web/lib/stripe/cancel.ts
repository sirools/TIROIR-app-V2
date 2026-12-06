// Résiliation d'un abonnement du site depuis « Mon abonnement »
// (/abonnement), sans passer par le portail Stripe.
//
// Toujours à la fin de la période déjà payée (cancel_at_period_end) :
// rien n'est coupé ni remboursé sur le moment, et tant que la période
// court l'abonné peut revenir sur sa décision (« reprendre »). Jamais de
// suppression immédiate ici.
//
// L'état renvoyé par Stripe est appliqué au compte par la même porte que
// le webhook (apply_stripe_subscription) : la page est à jour tout de
// suite, et l'événement customer.subscription.updated, qui suit, redonne
// le même résultat.
//
// Seul un abonnement du site se résilie ici. Un achat fait dans l'app se
// résilie dans le store ; une offre sur facture ne se renouvelle pas.
import type { StripeCall } from './api'
import { LIVE_STATUSES, SUBSCRIPTION_EXPAND, individualSubscription, readSubscription, type IndividualSubscription, type SubscriberStore } from './subscriptions'

/** Colonnes de profiles lues par la route (select CANCEL_COLUMNS). */
export const CANCEL_COLUMNS = 'plan_source, subscription_status, stripe_subscription_id, stripe_customer_id, stripe_livemode'
export type CancelAccount = {
  userId: string
  plan_source: string | null
  subscription_status: string | null
  stripe_subscription_id: string | null
  stripe_customer_id: string | null
  stripe_livemode: boolean | null
}

/** Refus, tels que la page les reçoit. */
export type CancelRefusal =
  | 'NOT_WEB'          // palier gratuit, venu de l'app ou d'une facture
  | 'NO_SUBSCRIPTION'  // pas d'abonnement en cours à résilier
  | 'MISMATCH'         // l'abonnement relu chez Stripe n'est pas celui de ce compte
export class CancelError extends Error {
  constructor(readonly code: CancelRefusal) { super(code) }
}

export type CancelResult = { cancelAtPeriodEnd: boolean; periodEnd: string | null; status: string }
export type CancelDeps = { stripe: StripeCall; subscribers: Pick<SubscriberStore, 'apply' | 'logActivity'>; livemode: boolean }

const isLive = (status: string | null) => (LIVE_STATUSES as readonly string[]).includes(status ?? '')

/**
 * Programme la résiliation à la fin de la période (`cancel` = true) ou
 * l'annule (`cancel` = false). Rejouable : demander deux fois la même
 * chose ne rappelle pas Stripe pour rien et renvoie le même état.
 */
export async function setCancellation(account: CancelAccount, cancel: boolean, { stripe, subscribers, livemode }: CancelDeps): Promise<CancelResult> {
  if (account.plan_source !== 'web') throw new CancelError('NOT_WEB')
  if (!account.stripe_subscription_id || !isLive(account.subscription_status) || account.stripe_livemode !== livemode) {
    throw new CancelError('NO_SUBSCRIPTION')
  }

  // L'abonnement est relu chez Stripe avant d'y toucher : c'est bien un
  // abonnement Premium ou Pro, en cours, du client Stripe de CE compte.
  const raw = await readSubscription(stripe, account.stripe_subscription_id)
  const current = individualSubscription(raw)
  if (!current || !isLive(current.status)) throw new CancelError('NO_SUBSCRIPTION')
  if (!owns(account, current)) throw new CancelError('MISMATCH')

  let next = current
  if (current.cancelAtPeriodEnd !== cancel) {
    // Reprise : une fin posée comme date (cancel_at, par le portail) se
    // retire en vidant la date ; sinon on baisse le drapeau.
    const dated = !cancel && (raw as { cancel_at_period_end?: unknown }).cancel_at_period_end !== true
    const updated = individualSubscription(await stripe('POST', `/v1/subscriptions/${current.id}`, {
      ...(dated ? { cancel_at: '' } : { cancel_at_period_end: cancel }),
      ...SUBSCRIPTION_EXPAND,
    }))
    if (!updated || !owns(account, updated)) throw new CancelError('MISMATCH')
    next = updated
  }

  await subscribers.apply(account.userId, next)
  if (next !== current) {
    await subscribers.logActivity(account.userId, cancel ? 'subscription.cancel_scheduled' : 'subscription.resumed', {
      tier: next.tier, store: 'stripe', subscription: next.id, via: 'site',
    })
  }
  return { cancelAtPeriodEnd: next.cancelAtPeriodEnd, periodEnd: next.periodEnd ? next.periodEnd.toISOString() : null, status: next.status }
}

function owns(account: CancelAccount, sub: IndividualSubscription): boolean {
  if (!account.stripe_customer_id || sub.customerId !== account.stripe_customer_id) return false
  // Métadonnée posée à l'achat : si elle est là, elle doit désigner ce compte.
  return sub.userId === null || sub.userId === account.userId
}
