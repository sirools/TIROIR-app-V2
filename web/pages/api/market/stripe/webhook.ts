// Webhook Stripe du Market : /api/market/stripe/webhook (deux endpoints
// dans Stripe : « votre compte » et « comptes connectés », un secret
// chacun). Distinct du webhook des abonnements : clés et mode propres au
// Market (MARKET_STRIPE_*), pour tester le Market en mode test sur la prod.
//
//   1. signature vérifiée sur le corps brut ;
//   2. mode vérifié : un événement de test n'est jamais traité par un
//      serveur en mode réel, et inversement ;
//   3. chaque événement n'est traité qu'une fois (market_stripe_events) ;
//      en cas d'erreur, 500 : Stripe renvoie l'événement, le traitement
//      reprend sans double effet (clés d'idempotence, statuts conditionnels).
import type { NextApiRequest, NextApiResponse } from 'next'
import { marketConfig, marketStripeEnv } from '../../../../lib/market/config'
import { stripeClient } from '../../../../lib/stripe/api'
import { handleMarketEvent, verifyMarketSignature, type MarketEvent } from '../../../../lib/market/webhook'
import { adminSupabase } from '../../../../lib/supabase'

export const config = { api: { bodyParser: false } }

async function rawBody(req: NextApiRequest): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
  return Buffer.concat(chunks).toString('utf8')
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).end()
  const env = marketStripeEnv()
  if (!env || (!env.webhookSecret && !env.connectWebhookSecret)) return res.status(503).json({ error: 'not configured' })

  const payload = await rawBody(req)
  const header = req.headers['stripe-signature']
  if (!verifyMarketSignature(payload, Array.isArray(header) ? header[0] : header, env)) {
    console.warn('[market-webhook] signature invalide')
    return res.status(400).json({ error: 'signature' })
  }
  let event: MarketEvent
  try {
    event = JSON.parse(payload)
  } catch {
    return res.status(400).json({ error: 'json' })
  }
  if (event.livemode !== (env.mode === 'live')) {
    console.warn(`[market-webhook] ${event.id} : mode ${event.livemode ? 'réel' : 'test'} refusé (serveur en ${env.mode})`)
    return res.status(400).json({ error: 'mode' })
  }

  const db = adminSupabase()
  const { data: seen, error: seenError } = await db.from('market_stripe_events').select('processed_at').eq('id', event.id).maybeSingle()
  if (seenError) return res.status(500).json({ error: 'db' })
  if (seen?.processed_at) return res.status(200).json({ received: true, duplicate: true })
  if (!seen) await db.from('market_stripe_events').upsert({ id: event.id, type: event.type, livemode: event.livemode }, { onConflict: 'id', ignoreDuplicates: true })

  try {
    const outcome = await handleMarketEvent(event, { db, stripe: stripeClient(env), cfg: marketConfig(), env })
    await db.from('market_stripe_events').update({ processed_at: new Date().toISOString(), error: null }).eq('id', event.id)
    console.log(`[market-webhook] ${event.type} ${event.id} → ${outcome}`)
    return res.status(200).json({ received: true })
  } catch (e) {
    const message = (e as Error).message
    console.error(`[market-webhook] ${event.type} ${event.id}`, message)
    await db.from('market_stripe_events').update({ error: message.slice(0, 500) }).eq('id', event.id)
    return res.status(500).json({ error: 'processing' })
  }
}
