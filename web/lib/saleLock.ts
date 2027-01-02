// lib/saleLock.ts — un objet ne se promet qu'une fois, et une fois parti il
// ne se vend plus nulle part. Le même contrôle pour tous les chemins du site
// (offre, paiement, Vinted, Leboncoin, eBay). La base tranche en dernier,
// app mobile comprise : supabase/migrations/20270102094526_verrou_vente.sql ; ici on prévient
// avant, et on fait ce que la base ne sait pas faire (Stripe, eBay).
import type { SupabaseClient } from '@supabase/supabase-js'
import { ebayClient } from './channels/config'
import { withdrawAfterStatus } from './channels/server'
import { marketStripeEnv } from './market/config'
import { stripeClient, type StripeCall } from './stripe/api'

/** Commandes qui tiennent l'objet : à payer, payées, pas encore conclues. */
const HOLDING = ['en_attente_paiement', 'paye', 'expedie', 'recu', 'litige']

/** Erreur levée par les déclencheurs de verrou_vente.sql. */
export const isSaleLocked = (error: { message?: string } | null | undefined) => !!error?.message?.includes('SALE_LOCKED')

/** Les ventes aux enchères qui contiennent cet objet. */
async function auctionsOf(admin: SupabaseClient, objectId: string): Promise<string[]> {
  const { data, error } = await admin.from('auctions').select('id').contains('object_ids', [objectId])
  if (error) throw new Error(`enchères : ${error.message}`)
  return (data ?? []).map(a => a.id as string)
}

/**
 * L'objet est-il réservé (offre acceptée) ou en cours de paiement ? Lève si
 * la base ne répond pas : sans réponse, on ne prend pas le risque. Les
 * enchères se contrôlent à part (bridgeStateOf).
 */
export async function isPromised(admin: SupabaseClient, objectId: string): Promise<boolean> {
  const { data: offers, error } = await admin.from('sale_offers').select('id').eq('object_id', objectId).eq('status', 'accepted').limit(1)
  if (error) throw new Error(`offres : ${error.message}`)
  if (offers?.length) return true
  const { data: orders, error: orderError } = await admin.from('market_orders').select('id').eq('object_id', objectId).in('status', HOLDING).limit(1)
  if (orderError) throw new Error(`commandes : ${orderError.message}`)
  if (orders?.length) return true
  const auctions = await auctionsOf(admin, objectId)
  if (!auctions.length) return false
  const { data: lots, error: lotError } = await admin.from('market_orders').select('id').in('auction_id', auctions).in('status', HOLDING).limit(1)
  if (lotError) throw new Error(`commandes : ${lotError.message}`)
  return !!lots?.length
}

/**
 * Ferme les paiements pas encore faits de ces objets : la commande tombe, et
 * la page de paiement Stripe se ferme. Un paiement passé juste avant est
 * remboursé par le moteur (market/engine.ts, markPaid). Ne lève jamais.
 */
export async function closePendingPayments(admin: SupabaseClient, objectIds: string[], note: string, stripe?: StripeCall | null): Promise<number> {
  let closed = 0
  try {
    const env = marketStripeEnv()
    const call = stripe === undefined ? (env ? stripeClient(env) : null) : stripe
    for (const objectId of objectIds) {
      const auctions = await auctionsOf(admin, objectId)
      // Le déclencheur de la base a pu faire tomber la commande : sa page Stripe, elle, est encore ouverte.
      const wanted = ['en_attente_paiement', 'expire']
      const columns = 'id, status, checkout_session_id, checkout_expires_at'
      const [own, lots] = await Promise.all([
        admin.from('market_orders').select(columns).eq('object_id', objectId).in('status', wanted),
        auctions.length ? admin.from('market_orders').select(columns).in('auction_id', auctions).in('status', wanted) : { data: [] },
      ])
      const rows = new Map([...(own.data ?? []), ...(lots.data ?? [])].map(o => [o.id as string, o]))
      for (const o of rows.values()) {
        if (o.status === 'en_attente_paiement') {
          const { data } = await admin.from('market_orders').update({ status: 'expire', last_actor: 'system', last_note: note })
            .eq('id', o.id).eq('status', 'en_attente_paiement').select('id')
          if (data?.length) closed++
        }
        const open = o.checkout_session_id && o.checkout_expires_at && Date.parse(o.checkout_expires_at as string) > Date.now()
        if (open && call) await call('POST', `/v1/checkout/sessions/${o.checkout_session_id}/expire`).catch(() => null)
      }
    }
  } catch (e) {
    console.error('[verrou] paiements en cours', (e as Error).message)
  }
  return closed
}

/** Objets vendus, donnés ou perdus : plus rien ne les vend. Ne lève jamais. */
export async function afterGone(ctx: { admin: SupabaseClient; userId: string }, objectIds: string[], note = 'objet vendu ou retiré'): Promise<void> {
  if (!objectIds.length) return
  await closePendingPayments(ctx.admin, objectIds, note)
  await withdrawAfterStatus(ctx, objectIds, ebayClient)
}
