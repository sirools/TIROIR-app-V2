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
import { markPaid, noteExternalRefund, type EngineDeps } from './engine'
import { alertFounder } from './alerts'
import { issueSaleInvoice } from './saleInvoiceServer'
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
        if (!paid) return 'session non payée'
        const result = await markPaid(engine, paid)
        // Facture du vendeur professionnel (vente de Tiroir) : idempotente,
        // retentée si Stripe rejoue l'événement ; une erreur est notée, jamais bloquante.
        await issueSaleInvoice(d.db, paid.orderId, paid.buyer ?? null)
        return result
      }
      return 'ignoré (hors Market)'
    }
    case 'charge.refunded': {
      // Remboursement fait hors de Tiroir (tableau de bord Stripe) : on le note.
      const pi = str(o.payment_intent)
      if (!pi || o.refunded !== true) return 'ignoré'
      const { data: row } = await d.db.from('market_orders').select('id').eq('payment_intent_id', pi).maybeSingle()
      if (!row) return 'ignoré (hors Market)'
      const order = await engine.store.getOrder(row.id as string)
      if (!order) return 'ignoré (hors Market)'
      // Remboursé par Tiroir lui-même : la commande est déjà « remboursée ».
      if (order.status === 'rembourse') return 'déjà noté'
      const refunds = obj(o.refunds).data
      const refundId = Array.isArray(refunds) && refunds.length ? str(obj(refunds[0]).id) : null
      const r = await noteExternalRefund(engine, order, refundId)
      if (r === 'noted') await alertFounder(`Remboursement fait depuis Stripe — commande ${order.id.slice(0, 8)}`, [
        `Commande : ${order.id}`, `Paiement : ${pi}`, `Statut avant : ${order.status}`,
        order.transfer_id ? `Versement au vendeur repris (${order.transfer_id}).` : 'Le vendeur n’avait pas encore été payé.',
      ])
      return r === 'noted' ? 'remboursement noté' : r === 'already' ? 'déjà noté' : `ignoré (statut ${order.status})`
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
      // Gel : tant que card_dispute_id est posé, ni versement automatique ni versement par le vendeur (engine.releaseFunds).
      const { error } = await d.db.from('market_orders').update({ card_dispute_id: str(o.id), card_dispute_status: str(o.status) }).eq('id', order.id)
      if (error) throw new Error(error.message)
      const amount = typeof o.amount === 'number' ? `${(o.amount / 100).toFixed(2)} €` : '?'
      // Journal de la commande (le statut ne change pas : l'admin décide).
      await d.db.from('market_order_events').insert({
        order_id: order.id, from_status: order.status, to_status: order.status, actor: 'stripe',
        note: `contestation bancaire ${str(o.id)} : ${str(o.status)} (${str(o.reason) ?? 'motif inconnu'}, ${amount})`,
      })
      if (event.type === 'charge.dispute.created') {
        await enqueue(d.db, { key: `card_dispute:${order.id}`, userId: order.seller_id as string, kind: 'dispute_seller', payload: { orderId: order.id, card: true } })
      }
      if (event.type !== 'charge.dispute.updated') {
        await alertFounder(`Contestation bancaire ${event.type === 'charge.dispute.created' ? 'ouverte' : `close (${str(o.status)})`} — commande ${String(order.id).slice(0, 8)}`, [
          `Commande : ${order.id}`, `Contestation : ${str(o.id)} — ${str(o.reason) ?? 'motif inconnu'}, ${amount}`,
          `Statut de la commande : ${order.status}. Versement au vendeur gelé.`,
          event.type === 'charge.dispute.created' ? 'Répondre dans le tableau de bord Stripe avant la date limite (preuves de remise, messages).' : '',
        ].filter(Boolean))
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
