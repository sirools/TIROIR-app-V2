// Déclaration DAC7 (back-office › Market), réservée au propriétaire :
//  GET  ?year=2026 → CSV des vendeurs à déclarer, fiches déchiffrées
//       (à reporter dans le formulaire en ligne DPI-DAC7 d'impots.gouv.fr) ;
//  POST { year } → note la déclaration comme déposée.
import type { NextApiRequest, NextApiResponse } from 'next'
import { requireTorixOwnerApi } from '../../../lib/adminAuth'
import { adminSupabase } from '../../../lib/supabase'
import { marketStripeEnv } from '../../../lib/market/config'
import { dac7Lines, markDeclared } from '../../../lib/market/dac7Server'
import { dac7Csv } from '../../../lib/market/dac7'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const user = await requireTorixOwnerApi(req, res)
  if (!user) return
  const env = marketStripeEnv()
  if (!env) return res.status(503).json({ error: 'Market non configuré' })
  const raw = req.method === 'GET' ? req.query.year : (req.body ?? {}).year
  const year = Number(raw)
  if (!Number.isInteger(year) || year < 2026 || year > 2100) return res.status(400).json({ error: 'Année attendue' })
  const db = adminSupabase()
  if (req.method === 'POST') {
    await markDeclared(db, env.mode, year)
    return res.status(200).json({ ok: true })
  }
  if (req.method !== 'GET') return res.status(405).end()
  const csv = dac7Csv(await dac7Lines(db, env.mode, year))
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="tiroir-dac7-${year}${env.mode === 'test' ? '-test' : ''}.csv"`)
  return res.status(200).send(csv)
}
