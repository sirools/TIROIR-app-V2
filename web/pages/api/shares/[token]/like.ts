// pages/api/shares/[token]/like.ts — aimer (ou ne plus aimer) un objet d'un
// partage en vente : { objectId, like: true | false }. Voir lib/likes.ts.
//
// Sans compte : un identifiant de visiteur est posé en cookie à la première
// fois. Connecté : le « j'aime » porte le nom du compte (le vendeur le voit
// dans Mes ventes). Garde-fous : partage valide et mot de passe s'il en a un,
// objet du partage et à vendre, vendeur exclu, débit par connexion.
// Réponse : { liked, count } — jamais de nom.
import type { NextApiRequest, NextApiResponse } from 'next'
import { createPagesServerClient } from '@supabase/auth-helpers-nextjs'
import { adminSupabase } from '../../../../lib/supabase'
import { hasSignedCookie } from '../../../../lib/shareCookieSignature'
import { isSaleShare } from '../../../../lib/shareSale'
import { auctionsEnabled } from '../../../../lib/auction'
import { shareAuctionBadges } from '../../../../lib/auctionServer'
import type { ShareAuctionBadge } from '../../../../lib/shareAuctions'
import { clientIp } from '../../../../lib/messagingServer'
import { likeable } from '../../../../lib/likes'
import { anonIdOf, newAnonCookie, toggleLike } from '../../../../lib/likesServer'

const UUID = /^[0-9a-f-]{36}$/i

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' })
  }
  const token = String(req.query.token ?? '').trim()
  const body = (req.body ?? {}) as Record<string, unknown>
  const objectId = String(body.objectId ?? '').trim()
  if (!token || !UUID.test(objectId) || typeof body.like !== 'boolean') return res.status(400).json({ error: 'INVALID_INPUT' })

  const admin = adminSupabase()
  const { data: link } = await admin.from('share_links')
    .select('user_id, object_ids, options, expires_at, is_archived').eq('token', token).maybeSingle()
  if (!link) return res.status(404).json({ error: 'NOT_FOUND' })
  if (link.is_archived || (link.expires_at && new Date(link.expires_at).getTime() < Date.now())) return res.status(410).json({ error: 'EXPIRED' })
  const ids: string[] = Array.isArray(link.object_ids) ? link.object_ids : []
  if (!ids.includes(objectId)) return res.status(404).json({ error: 'NOT_FOUND' })
  if (link.options?.password_protected && !hasSignedCookie(token, req, link.options?.password_hash)) {
    return res.status(403).json({ error: 'PASSWORD_REQUIRED' })
  }

  // getUser() et non getSession() : le jeton est vérifié auprès de Supabase.
  const { data: { user } } = await createPagesServerClient({ req, res }).auth.getUser()
  if (user?.id === link.user_id) return res.status(403).json({ error: 'OWN_LISTING' })

  const { data: obj } = await admin.from('objects').select('status, listing_platform').eq('id', objectId).eq('user_id', link.user_id).maybeSingle()
  if (!obj) return res.status(404).json({ error: 'NOT_FOUND' })
  const badges = auctionsEnabled() ? await shareAuctionBadges(admin, link.user_id, [objectId]).catch(() => ({})) : {}
  const badge = (badges as Record<string, ShareAuctionBadge>)[objectId]
  if (badge?.sold) return res.status(409).json({ error: 'NOT_FOR_SALE' })
  const inAuction = Boolean(badge)
  if (!likeable(obj, isSaleShare(link.options), inAuction)) return res.status(409).json({ error: 'NOT_FOR_SALE' })

  let anonId = anonIdOf(req)
  if (!user && !anonId) {
    const fresh = newAnonCookie()
    anonId = fresh.id
    res.setHeader('Set-Cookie', fresh.header)
  }

  const result = await toggleLike(admin, {
    objectId, sellerId: link.user_id, shareToken: token, like: body.like,
    userId: user?.id ?? null, anonId, ip: clientIp(req),
  })
  if (!result.ok) return res.status(result.error === 'RATE_LIMITED' ? 429 : 500).json({ error: result.error })
  return res.status(200).json({ liked: result.state.liked, count: result.state.count })
}
