// POST /api/messages/contacts — les contacts de la messagerie (lib/contacts.ts) :
//   { action: 'open', threadId }                 écrire à un contact connu ;
//   { action: 'open', pseudo }                   écrire au membre qui porte ce pseudo exact
//                                                (ou, pour un admin, l'identifiant du compte) ;
//   { action: 'favorite', threadId, favorite }   le garder en tête, ou non.
import type { NextApiRequest, NextApiResponse } from 'next'
import { createPagesServerClient } from '@supabase/auth-helpers-nextjs'
import { adminSupabase } from '../../../lib/supabase'
import { asLocale } from '../../../lib/localeRouting'
import { ACCOUNT_ID } from '../../../lib/adminAccount'
import { openDirect, setFavorite } from '../../../lib/contacts'

const STATUS = { NOT_FOUND: 404, SELF: 400, DB: 500 } as const

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' })
  }
  // getUser() et non getSession() : le jeton est vérifié auprès de Supabase.
  const { data: { user } } = await createPagesServerClient({ req, res }).auth.getUser()
  if (!user) return res.status(401).json({ error: 'AUTH_REQUIRED' })
  const body = (req.body ?? {}) as Record<string, unknown>
  const threadId = typeof body.threadId === 'string' ? body.threadId : ''
  const admin = adminSupabase()
  if (body.action === 'open' && (threadId || typeof body.pseudo === 'string')) {
    const typed = String(body.pseudo ?? '').trim()
    const target = threadId ? { threadId } : ACCOUNT_ID.test(typed) ? { accountId: typed } : { pseudo: typed }
    const r = await openDirect(admin, user.id, target, asLocale(typeof body.locale === 'string' ? body.locale : null))
    return r.ok ? res.status(200).json({ threadId: r.threadId }) : res.status(STATUS[r.error]).json({ error: r.error })
  }
  if (body.action === 'favorite' && threadId && typeof body.favorite === 'boolean') {
    const r = await setFavorite(admin, user.id, threadId, body.favorite)
    return r.ok ? res.status(200).json({ ok: true }) : res.status(STATUS[r.error]).json({ error: r.error })
  }
  return res.status(400).json({ error: 'INVALID_INPUT' })
}
