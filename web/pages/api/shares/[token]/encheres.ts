// pages/api/shares/[token]/encheres.ts — les enchères par objet d'un partage
// (lib/shareAuctions.ts, lib/auctionServer.ts).
//
//   POST  le propriétaire met tout le partage aux enchères : une vente par
//         objet, même fin, même clé que le partage. Session vérifiée.
//   GET   ?a=<vente>  le visiteur entre dans la vente d'un objet depuis le
//         partage déjà ouvert avec sa clé, sans la retaper : la clé de la
//         vente est posée (cookie signé, comme après son mot de passe) et le
//         visiteur est envoyé sur /ventes/<vente>. Sinon, simple renvoi vers
//         la vente, qui demande sa clé.
import { canSellPro } from '../../../../lib/proSalesServer'
import { BILLING_REQUIRED } from '../../../../lib/proSales'
import type { NextApiRequest, NextApiResponse } from 'next'
import { createPagesServerClient } from '@supabase/auth-helpers-nextjs'
import { serialize } from 'cookie'
import { adminSupabase } from '../../../../lib/supabase'
import { COOKIE_MAX_AGE_SEC, makeCookieName } from '../../../../lib/shareAuth'
import { hasSignedCookie, signedCookieValue } from '../../../../lib/shareCookieSignature'
import { auctionsEnabled } from '../../../../lib/auction'
import { auctionCookieKey, auctionFromShare, createShareAuctions } from '../../../../lib/auctionServer'
import { parseBulkAuction } from '../../../../lib/shareAuctions'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!auctionsEnabled()) return res.status(404).json({ error: 'NOT_FOUND' })
  const token = String(req.query.token ?? '')

  if (req.method === 'GET') {
    const auctionToken = String(req.query.a ?? '')
    if (!/^[a-z0-9]{6,32}$/.test(auctionToken)) return res.status(404).json({ error: 'NOT_FOUND' })
    const auction = await auctionFromShare(adminSupabase(), token, auctionToken, hash => hasSignedCookie(token, req, hash))
    if (auction?.password_hash) {
      const key = auctionCookieKey(auction.token)
      res.setHeader('Set-Cookie', serialize(makeCookieName(key), signedCookieValue(key, Date.now(), auction.password_hash), {
        httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: COOKIE_MAX_AGE_SEC,
      }))
    }
    res.setHeader('Cache-Control', 'no-store')
    res.redirect(302, `/ventes/${encodeURIComponent(auctionToken)}`)
    return
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST')
    return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' })
  }
  const parsed = parseBulkAuction((req.body ?? {}) as Record<string, unknown>)
  if (!parsed.ok) return res.status(400).json({ error: 'INVALID_INPUT', field: parsed.error })

  // getUser() et non getSession() : le jeton est vérifié auprès de Supabase.
  const { data: { user } } = await createPagesServerClient({ req, res }).auth.getUser()
  if (!user) return res.status(401).json({ error: 'AUTH_REQUIRED' })
  // Vente entre professionnels (lib/proSales.ts) : le vendeur a sa fiche de facturation.
  if (!(await canSellPro(adminSupabase(), user.id))) return res.status(409).json({ error: BILLING_REQUIRED })

  const out = await createShareAuctions(adminSupabase(), user.id, token, parsed.value)
  if (!out.ok) return res.status(out.error === 'EMPTY' ? 409 : 404).json({ error: out.error })
  return res.status(200).json(out.result)
}
