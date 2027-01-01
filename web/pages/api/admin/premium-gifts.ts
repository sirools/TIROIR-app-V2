// Premium à vie offert depuis le back-office.
//
// GET  → accès à vie en cours, et leur nombre
// POST { action: 'grant',  email | user_id, note? } → offrir
// POST { action: 'revoke', email | user_id }        → retirer
//
// Réservé aux admins (requireAdminApi : jeton revalidé, is_admin relu côté
// serveur). La clé de service ne sert qu'ici, côté serveur. Logique et
// messages : lib/premiumGifts.ts.
import type { NextApiRequest, NextApiResponse } from 'next'
import { requireAdminApi } from '../../../lib/adminAuth'
import { adminSupabase } from '../../../lib/supabase'
import { handleGiftAction, listLifetime } from '../../../lib/premiumGifts'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const user = await requireAdminApi(req, res)
  if (!user) return

  const db = adminSupabase()
  if (req.method === 'GET') {
    const { status, body } = await listLifetime(db)
    return res.status(status).json(body)
  }
  if (req.method === 'POST') {
    const { status, body } = await handleGiftAction(db, user.id, (req.body ?? {}) as Record<string, unknown>)
    return res.status(status).json(body)
  }
  return res.status(405).end()
}
