// POST /api/admin/market — décisions manuelles du back-office sur une
// commande du Market : libérer les fonds au vendeur, ou rembourser
// l'acheteur. Réservé au fondateur (même garde que Torix : admin ET
// adresse du propriétaire). Chaque décision est journalisée (acteur
// « admin », note), et le litige ouvert est clos.
//   { order: uuid, decision: 'release' | 'refund', note }
import type { NextApiRequest, NextApiResponse } from 'next'
import { requireTorixOwnerApi } from '../../../lib/adminAuth'
import { adminSupabase } from '../../../lib/supabase'
import { marketConfig, marketStripeEnv } from '../../../lib/market/config'
import { engineDeps } from '../../../lib/market/deps'
import { adminDecide, MarketError } from '../../../lib/market/engine'
import { isUuid } from '../../../lib/market/rules'
import { flushNotifications } from '../../../lib/market/emails'
import { siteUrl } from '../../../lib/stripeConfig'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const user = await requireTorixOwnerApi(req, res)
  if (!user) return
  if (req.method !== 'POST') return res.status(405).json({ error: 'METHOD' })
  const env = marketStripeEnv()
  if (!env) return res.status(503).json({ error: 'NOT_CONFIGURED' })
  const body = (req.body ?? {}) as Record<string, unknown>
  const decision = body.decision === 'release' || body.decision === 'refund' ? body.decision : null
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : ''
  if (!isUuid(body.order) || !decision) return res.status(400).json({ error: 'INPUT' })
  const admin = adminSupabase()
  try {
    const result = await adminDecide(engineDeps(admin, env, marketConfig()), body.order, decision, note)
    await admin.from('market_disputes').update({ decided_by: user.id }).eq('order_id', body.order).is('decided_by', null).not('decision', 'is', null)
    await flushNotifications(admin, siteUrl(), marketConfig(), 10)
    return res.status(200).json({ result })
  } catch (e) {
    if (e instanceof MarketError) return res.status(409).json({ error: e.code })
    console.error('[admin/market]', (e as Error).message)
    return res.status(502).json({ error: (e as Error).message.slice(0, 200) })
  }
}
