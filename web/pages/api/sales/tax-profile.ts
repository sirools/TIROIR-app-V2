// POST /api/sales/tax-profile — le vendeur donne ses informations fiscales
// (DAC7) : nom, date de naissance, adresse, numéro fiscal, IBAN (facultatif).
// Vérifiées (lib/market/dac7.ts), chiffrées, jamais renvoyées en clair.
// Réponse : { ok } ou { error: 'INVALID', fields: [...] }.
import type { NextApiRequest, NextApiResponse } from 'next'
import { createServerSupabaseClient } from '@supabase/auth-helpers-nextjs'
import { adminSupabase } from '../../../lib/supabase'
import { saveTaxProfile } from '../../../lib/market/dac7Server'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'POST') return res.status(405).json({ error: 'METHOD' })
  const { data: { user } } = await createServerSupabaseClient({ req, res }).auth.getUser()
  if (!user) return res.status(401).json({ error: 'LOGIN' })
  try {
    const r = await saveTaxProfile(adminSupabase(), user.id, req.body ?? {})
    return r.ok ? res.status(200).json({ ok: true }) : res.status(400).json({ error: 'INVALID', fields: r.fields })
  } catch (e) {
    console.error('[sales/tax-profile]', (e as Error).message)
    return res.status(500).json({ error: 'SERVER' })
  }
}
