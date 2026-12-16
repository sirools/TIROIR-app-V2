// Tiroir Market — événements Stripe reçus par /api/market/stripe/webhook.
//
// Deux endpoints dans Stripe, une seule route, deux secrets :
//   - « votre compte » : checkout.session.completed (carte enregistrée,
//     paiement), charge.refunded, charge.dispute.created / closed ;
//   - « comptes connectés » : account.updated, payout.failed.
// Signature vérifiée sur le corps brut, mode vérifié (un événement de test
// n'est jamais traité par un serveur réel), chaque événement traité une
// seule fois (market_stripe_events), chaque effet lui-même idempotent.
import type { SupabaseClient } from '@supabase/supabase-js'
import type { StripeCall } from '../stripe/api'
import { verifyStripeSignature } from '../stripe/signature'
import type { MarketConfig, MarketStripeEnv } from './config'
import { markPaid, type EngineDeps } from './engine'
import { canTransition, type OrderStatus } from './rules'
import { paidSession, paymentMethodOfSetupSession, sellerStateOf } from './stripe'
import { enqueue, paymentMethodReady, saveSellerState } from './server'
import { supabaseMarketStore } from './store'

export type MarketEvent = { id: string; type: string; livemode: boolean; account?: string; data: { object: Record<string, unknown> } }

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? v as Record<string, unknown> : {})
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)

/** Signature valide pour l'un des deux secrets du Market. */
export function verifyMarketSignature(payload: string, header: string | null | undefined, env: Pick<MarketStripeEnv, 'webhookSecret' | 'connectWebhookSecret'>, nowS?: number): boolean {
  return [env.webhookSecret, env.connectWebhookSecret].some(secret => !!secret && verifyStripeSignature(payload, header, secret, nowS))
}

export type WebhookDeps = { db: SupabaseClient; stripe: StripeCall; cfg: MarketConfig; env: MarketStripeEnv }

export async function handleMarketEvent(event: MarketEvent, d: WebhookDeps): Promise<string> {
  const o = event.data.object
  const engine: EngineDeps = { store: supabaseMarketStore(d.db), stripe: d.stripe, cfg: d.cfg, taxRateId: d.env.taxRateId }
  switch (event.type) {
    case 'checkout.session.completed': {
      const kind = obj(o.metadata).kind
      if (kind === 'market_setup') {
        const pm = await paymentMethodOfSetupSession(d.stripe, o)
        const customer = str(o.customer)
        if (!pm || !customer) return 'carte non enregistrée'
        await paymentMethodReady(d.db, customer, pm)
        return 'carte enregistrée'
      }
      if (kind === 'market_order') {
        const paid = await paidSession(d.stripe, o)
        return paid ? markPaid(engine, paid) : 'session non payée'
      }
      return 'ignoré (hors Market)'
    }
    case 'charge.refunded': {
      // Remboursement fait hors de Tiroir (tableau de bord Stripe) : on le note.
      const pi = str(o.payment_intent)
      if (!pi || o.refunded !== true) return 'ignoré'
      const { data: order } = await d.db.from('market_orders').select('id, status').eq('payment_intent_id', pi).maybeSingle()
      if (!order) return 'ignoré (hors Market)'
      if (order.status === 'rembourse') return 'déjà noté'
      if (!canTransition(order.status as OrderStatus, 'rembourse')) return `ignoré (statut ${order.status})`
      const { error } = await d.db.from('market_orders').update({ status: 'rembourse', refunded_at: new Date().toISOString(), last_actor: 'stripe', last_note: 'remboursé depuis Stripe' }).eq('id', order.id)
      if (error) throw new Error(error.message)
      return 'remboursement noté'
    }
    case 'charge.dispute.created':
    case 'charge.dispute.updated':
    case 'charge.dispute.closed': {
      // Contestation bancaire : portée par la plateforme (charges séparées).
      // La libération automatique est suspendue ; l'admin décide.
      const charge = str(o.charge)
      const pi = str(o.payment_intent)
      const q = d.db.from('market_orders').select('id, seller_id, status')
      const { data: order } = pi ? await q.eq('payment_intent_id', pi).maybeSingle() : charge ? await q.eq('charge_id', charge).maybeSingle() : { data: null }
      if (!order) return 'ignoré (hors Market)'
      const { error } = await d.db.from('market_orders').update({ card_dispute_id: str(o.id), card_dispute_status: str(o.status) }).eq('id', order.id)
      if (error) throw new Error(error.message)
      if (event.type === 'charge.dispute.created') {
        await enqueue(d.db, { key: `card_dispute:${order.id}`, userId: order.seller_id as string, kind: 'dispute_seller', payload: { orderId: order.id, card: true } })
      }
      return `contestation ${str(o.status)}`
    }
    case 'account.updated': {
      const id = str(o.id)
      if (!id) return 'ignoré'
      await saveSellerState(d.db, id, sellerStateOf(o))
      return 'vendeur à jour'
    }
    case 'payout.failed': {
      console.error(`[market] versement échoué sur ${event.account ?? '?'} : ${str(o.failure_code) ?? ''}`)
      if (event.account) {
        const account = await d.stripe('GET', `/v1/accounts/${event.account}`)
        await saveSellerState(d.db, event.account, sellerStateOf(account))
      }
      return 'versement échoué noté'
    }
    default:
      return 'ignoré'
  }
}
