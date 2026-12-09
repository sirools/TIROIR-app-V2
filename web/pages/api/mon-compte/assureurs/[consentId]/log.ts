// GET /api/mon-compte/assureurs/{consentId}/log?before=<date> — la suite du
// journal des accès d'un assureur (20 lignes, des plus récentes aux plus
// anciennes). L'assuré ne lit que les siennes.
import type { NextApiRequest, NextApiResponse } from 'next'
import { createServerSupabaseClient } from '@supabase/auth-helpers-nextjs'
import { adminSupabase } from '../../../../../lib/supabase'
import { logPage } from '../../../../../lib/insurersAccount'
import { isUuid } from '../../../../../lib/insurersApi'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ error: 'METHOD' }) }
  const { data: { user } } = await createServerSupabaseClient({ req, res }).auth.getUser()
  if (!user) return res.status(401).json({ error: 'AUTH' })
  const consentId = String(req.query.consentId)
  const before = typeof req.query.before === 'string' && !Number.isNaN(Date.parse(req.query.before)) ? req.query.before : null
  if (!isUuid(consentId)) return res.status(404).json({ error: 'introuvable' })
  try {
    return res.status(200).json({ log: await logPage(adminSupabase(), user.id, consentId, before) })
  } catch (e) {
    console.error('[mon-compte/assureurs] journal', e)
    return res.status(500).json({ error: 'generique' })
  }
}
