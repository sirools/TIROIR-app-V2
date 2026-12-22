// POST /api/shares/sale-link { objectId } — le lien de vente public d'une
// pièce du compte, créé s'il n'existe pas (lib/shareJoin.ts, ensurePublicSale).
// Appelé quand le vendeur partage la pièce au quartier (Nextdoor).
import type { NextApiRequest, NextApiResponse } from 'next'
import { createPagesServerClient } from '@supabase/auth-helpers-nextjs'
import { adminSupabase } from '../../../lib/supabase'
import { ensurePublicSale } from '../../../lib/shareJoin'

const STATUS = { INVALID_INPUT: 400, NOT_FOUND: 404, NOT_AVAILABLE: 409, FULL: 409, DB: 500 } as const

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' })
  }
  // getUser() et non getSession() : le jeton est vérifié auprès de Supabase.
  const { data: { user } } = await createPagesServerClient({ req, res }).auth.getUser()
  if (!user) return res.status(401).json({ error: 'AUTH_REQUIRED' })
  const r = await ensurePublicSale(adminSupabase(), user.id, (req.body ?? {}).objectId)
  return r.ok ? res.status(200).json({ token: r.token }) : res.status(STATUS[r.error]).json({ error: r.error })
}
