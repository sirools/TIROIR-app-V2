// PATCH /api/mon-compte/assureurs/{consentId} — modifie un partage actif
// (collections, options, nom, n° de contrat). Effet immédiat. Élargir le
// partage demande un nouvel accord (accepted: true).
import type { NextApiRequest, NextApiResponse } from 'next'
import { createServerSupabaseClient } from '@supabase/auth-helpers-nextjs'
import { adminSupabase } from '../../../../../lib/supabase'
import { parseConsentInput, updateConsent } from '../../../../../lib/insurersAccount'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'PATCH') { res.setHeader('Allow', 'PATCH'); return res.status(405).json({ error: 'METHOD' }) }
  const { data: { user } } = await createServerSupabaseClient({ req, res }).auth.getUser()
  if (!user) return res.status(401).json({ error: 'AUTH' })
  const parsed = parseConsentInput(req.body, false)
  if (!parsed.ok) return res.status(400).json({ error: parsed.error })
  try {
    const result = await updateConsent(adminSupabase(), user.id, String(req.query.consentId), parsed.input)
    return result.ok ? res.status(200).json({ id: result.id }) : res.status(result.status).json({ error: result.error })
  } catch (e) {
    console.error('[mon-compte/assureurs] modification', e)
    return res.status(500).json({ error: 'generique' })
  }
}
