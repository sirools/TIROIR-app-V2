// GET /api/messages/annonces — les pièces « En vente » du compte, à joindre à
// un message (lib/messageListings.ts).
import type { NextApiRequest, NextApiResponse } from 'next'
import { createPagesServerClient } from '@supabase/auth-helpers-nextjs'
import { adminSupabase } from '../../../lib/supabase'
import { listAttachable } from '../../../lib/messageListings'
import { signedFirstPhotos } from '../../../lib/messagingServer'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' })
  }
  res.setHeader('Cache-Control', 'private, no-store')
  // getUser() et non getSession() : le jeton est vérifié auprès de Supabase.
  const { data: { user } } = await createPagesServerClient({ req, res }).auth.getUser()
  if (!user) return res.status(401).json({ error: 'AUTH_REQUIRED' })
  return res.status(200).json({ listings: await listAttachable(adminSupabase(), user.id, signedFirstPhotos) })
}
