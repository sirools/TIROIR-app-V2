// POST /api/mon-compte/assureurs/{consentId}/revoke — coupe l'accès de
// l'assureur, avec effet immédiat (l'API relit le consentement à chaque
// requête). Un e-mail confirme la coupure à l'assuré.
import type { NextApiRequest, NextApiResponse } from 'next'
import { createServerSupabaseClient } from '@supabase/auth-helpers-nextjs'
import { adminSupabase } from '../../../../../lib/supabase'
import { revokeConsent } from '../../../../../lib/insurersAccount'
import { notifyRevoked } from '../../../../../lib/insurersEmails'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'METHOD' }) }
  const { data: { user } } = await createServerSupabaseClient({ req, res }).auth.getUser()
  if (!user) return res.status(401).json({ error: 'AUTH' })
  const db = adminSupabase()
  const consentId = String(req.query.consentId)
  try {
    const insurerName = await revokeConsent(db, user.id, consentId)
    if (insurerName === null) return res.status(404).json({ error: 'introuvable' })
    await notifyRevoked(db, user.id, insurerName, consentId).catch(e => console.error('[mon-compte/assureurs] e-mail', e))
    return res.status(200).json({ ok: true })
  } catch (e) {
    console.error('[mon-compte/assureurs] coupure', e)
    return res.status(500).json({ error: 'generique' })
  }
}
