// GET /api/cron/assureurs — ménage nocturne de l'API assureurs : fenêtres
// de limite de requêtes de plus d'une heure, et lignes du journal des accès
// de plus de trois ans (durée de conservation, docs/PLAN-API-ASSUREURS.md
// Q6). Appelée par Vercel Cron (web/vercel.json) avec CRON_SECRET.
import type { NextApiRequest, NextApiResponse } from 'next'
import { adminSupabase } from '../../../lib/supabase'
import { cronAuthorized } from '../../../lib/studentsServer'

export const LOG_RETENTION_DAYS = 3 * 365

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (!cronAuthorized(req.headers.authorization, process.env.CRON_SECRET)) return res.status(404).end()
  const db = adminSupabase()
  const now = Date.now()
  try {
    const windows = await db.from('insurer_rate_windows').delete({ count: 'exact' })
      .lt('window_start', new Date(now - 3_600_000).toISOString())
    if (windows.error) throw windows.error
    const logs = await db.from('insurer_access_log').delete({ count: 'exact' })
      .lt('created_at', new Date(now - LOG_RETENTION_DAYS * 86_400_000).toISOString())
    if (logs.error) throw logs.error
    return res.status(200).json({ ok: true, windows: windows.count ?? 0, logs: logs.count ?? 0 })
  } catch (e) {
    console.error('[cron/assureurs]', e)
    return res.status(500).json({ error: 'purge' })
  }
}
