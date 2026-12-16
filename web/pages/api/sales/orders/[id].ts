// POST /api/sales/orders/<id> — étapes d'une vente payée en ligne :
//   { action: 'handed' }   vendeur : objet remis en main propre ou envoyé
//                          (le versement part à la confirmation de l'acheteur,
//                          ou quelques jours après sans litige : cron) ;
//   { action: 'received' } acheteur : « J'ai bien reçu » → versement au vendeur.
import type { NextApiRequest, NextApiResponse } from 'next'
import { createServerSupabaseClient } from '@supabase/auth-helpers-nextjs'
import { adminSupabase } from '../../../../lib/supabase'
import { getSaleOrder, salesPayments } from '../../../../lib/market/sales'
import { engineDeps } from '../../../../lib/market/deps'
import { confirmReceived, declareShipment, MarketError } from '../../../../lib/market/engine'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'POST') return res.status(405).json({ error: 'METHOD' })
  const pay = salesPayments()
  if (!pay) return res.status(404).json({ error: 'NOT_FOUND' })
  const { data: { user } } = await createServerSupabaseClient({ req, res }).auth.getUser()
  if (!user) return res.status(401).json({ error: 'LOGIN' })
  const admin = adminSupabase()
  const order = await getSaleOrder(admin, String(req.query.id ?? ''))
  if (!order || order.source === 'market' || (order.buyer_id !== user.id && order.seller_id !== user.id)) return res.status(404).json({ error: 'NOT_FOUND' })
  const action = (req.body ?? {}).action
  const d = engineDeps(admin, pay.env, pay.cfg)
  try {
    if (action === 'handed') await declareShipment(d, order, user.id)
    else if (action === 'received') await confirmReceived(d, order, user.id)
    else return res.status(400).json({ error: 'ACTION' })
    return res.status(200).json({ ok: true })
  } catch (e) {
    if (e instanceof MarketError) return res.status(409).json({ error: e.code })
    console.error('[ventes] étape', (e as Error).message)
    return res.status(502).json({ error: 'STRIPE' })
  }
}
