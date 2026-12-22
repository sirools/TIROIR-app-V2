// /api/objects/listing-link — les liens d'annonces d'un objet du compte
// (lib/listingLinks.ts) : POST { objectId, url } garde, DELETE { objectId, platform } retire.
import type { NextApiRequest, NextApiResponse } from 'next'
import { createPagesServerClient } from '@supabase/auth-helpers-nextjs'
import { adminSupabase } from '../../../lib/supabase'
import { removeListingLink, saveListingLink } from '../../../lib/listingLinks'

const STATUS = { INVALID_LINK: 400, NOT_FOUND: 404, DB: 500 } as const

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST' && req.method !== 'DELETE') {
    res.setHeader('Allow', 'POST, DELETE')
    return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' })
  }
  const body = (req.body ?? {}) as Record<string, unknown>
  const objectId = typeof body.objectId === 'string' ? body.objectId : ''
  if (!/^[0-9a-f-]{36}$/i.test(objectId)) return res.status(400).json({ error: 'INVALID_INPUT' })
  // getUser() et non getSession() : le jeton est vérifié auprès de Supabase.
  const { data: { user } } = await createPagesServerClient({ req, res }).auth.getUser()
  if (!user) return res.status(401).json({ error: 'AUTH_REQUIRED' })
  const admin = adminSupabase()
  const r = req.method === 'POST'
    ? await saveListingLink(admin, user.id, objectId, body.url)
    : await removeListingLink(admin, user.id, objectId, body.platform)
  return r.ok ? res.status(200).json({ links: r.links }) : res.status(STATUS[r.error]).json({ error: r.error })
}
