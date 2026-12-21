// pages/api/shares/[token]/stats.ts — les statistiques d'un partage, pour
// son vendeur seulement (lib/shareStats.ts). GET ?moi=<identifiant de
// visiteur de cet appareil> : ses propres visites sont écartées, et
// comptées à part.
import type { NextApiRequest, NextApiResponse } from 'next'
import { createPagesServerClient } from '@supabase/auth-helpers-nextjs'
import { adminSupabase } from '../../../../lib/supabase'
import { loadShareStats, ownedShare } from '../../../../lib/shareStatsServer'

const VISITOR = /^[A-Za-z0-9-]{8,80}$/

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' })
  }
  res.setHeader('Cache-Control', 'private, no-store')
  // getUser() et non getSession() : le jeton est vérifié auprès de Supabase.
  const { data: { user } } = await createPagesServerClient({ req, res }).auth.getUser()
  if (!user) return res.status(401).json({ error: 'UNAUTHENTICATED' })

  const admin = adminSupabase()
  const link = await ownedShare(admin, String(req.query.token ?? '').trim(), user.id)
  // Le partage d'un autre répond comme un partage introuvable.
  if (!link) return res.status(404).json({ error: 'NOT_FOUND' })

  const moi = typeof req.query.moi === 'string' && VISITOR.test(req.query.moi) ? req.query.moi : null
  try {
    return res.status(200).json(await loadShareStats(admin, link, moi))
  } catch (e) {
    console.error('[stats]', (e as Error).message)
    return res.status(500).json({ error: 'DB' })
  }
}
