// Partage avec un assureur, côté assuré (/mon-compte/assureurs).
//
// GET   → assureurs partenaires, collections du compte, partages actifs
//         (avec leurs collections, le début du journal et les rapports)
// POST  → nouveau partage { insurer_id, display_name, policy_ref?,
//         collection_ids, include_unfiled, share_purchase_prices, accepted }
//
// Session vérifiée par Supabase (getUser) ; écritures avec la clé service
// (lib/insurersAccount.ts).
import type { NextApiRequest, NextApiResponse } from 'next'
import { createServerSupabaseClient } from '@supabase/auth-helpers-nextjs'
import { adminSupabase } from '../../../../lib/supabase'
import { accountView, createConsent, parseConsentInput } from '../../../../lib/insurersAccount'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store')
  const { data: { user } } = await createServerSupabaseClient({ req, res }).auth.getUser()
  if (!user) return res.status(401).json({ error: 'AUTH' })
  const db = adminSupabase()
  try {
    if (req.method === 'GET') return res.status(200).json(await accountView(db, user.id))
    if (req.method === 'POST') {
      const parsed = parseConsentInput(req.body, true)
      if (!parsed.ok) return res.status(400).json({ error: parsed.error })
      const result = await createConsent(db, user.id, parsed.input)
      return result.ok ? res.status(201).json({ id: result.id }) : res.status(result.status).json({ error: result.error })
    }
    res.setHeader('Allow', 'GET, POST')
    return res.status(405).json({ error: 'METHOD' })
  } catch (e) {
    console.error('[mon-compte/assureurs]', e)
    return res.status(500).json({ error: 'generique' })
  }
}
