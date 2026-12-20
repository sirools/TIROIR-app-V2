// pages/api/shares/settings.ts — réglages d'un partage depuis « Mes partages »
// (visibilité, mot de passe, archivage). Les enchères lancées depuis le
// partage suivent sa clé (syncShareAuctionKey) : rendu public, plus de clé.
//
// Session vérifiée ; seuls les partages du compte sont touchés. Les options
// sont fusionnées côté serveur avec celles en base (lib/shareSettings) :
// l'empreinte du mot de passe ne passe jamais par le navigateur, et un
// enregistrement sans nouveau mot de passe garde l'ancien.
import { canSellPro } from '../../../lib/proSalesServer'
import { BILLING_REQUIRED } from '../../../lib/proSales'
import type { NextApiRequest, NextApiResponse } from 'next'
import { createPagesServerClient } from '@supabase/auth-helpers-nextjs'
import { adminSupabase } from '../../../lib/supabase'
import { mergeShareOptions, publicShareOptions } from '../../../lib/shareSettings'
import { shareKeyOf, syncShareAuctionKey } from '../../../lib/auctionServer'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' })
  }
  const body = (req.body ?? {}) as Record<string, unknown>
  const id = typeof body.id === 'string' ? body.id : ''
  if (!/^[0-9a-f-]{36}$/i.test(id) || typeof body.isPrivate !== 'boolean' || typeof body.isArchived !== 'boolean'
    || (body.password != null && typeof body.password !== 'string')
    || (body.welcome != null && typeof body.welcome !== 'string')
    || (body.saleMode !== undefined && typeof body.saleMode !== 'boolean')) {
    return res.status(400).json({ error: 'INVALID_INPUT' })
  }

  // getUser() et non getSession() : le jeton est vérifié auprès de Supabase.
  const { data: { user } } = await createPagesServerClient({ req, res }).auth.getUser()
  if (!user) return res.status(401).json({ error: 'AUTH_REQUIRED' })

  const admin = adminSupabase()
  const { data: link, error: readError } = await admin
    .from('share_links')
    .select('id, options, object_ids')
    .eq('id', id)
    .eq('user_id', user.id)
    .maybeSingle()
  if (readError) {
    console.error('shares/settings', readError.message)
    return res.status(500).json({ error: 'INTERNAL_ERROR' })
  }
  if (!link) return res.status(404).json({ error: 'NOT_FOUND' })
  // Passer un partage en vente : vente entre professionnels (lib/proSales.ts), le vendeur a
  // sa fiche de facturation. Un partage déjà en vente se règle sans être bloqué.
  if (body.saleMode === true && link.options?.sale_mode !== true && !(await canSellPro(admin, user.id))) {
    return res.status(409).json({ error: BILLING_REQUIRED })
  }

  const merged = mergeShareOptions(link.options, {
    isPrivate: body.isPrivate, password: body.password as string | null,
    welcome: 'welcome' in body ? (body.welcome as string | null) : undefined,
    saleMode: body.saleMode as boolean | undefined,
  })
  if (!merged.ok) return res.status(400).json({ error: merged.error })

  const { error } = await admin
    .from('share_links')
    .update({ options: merged.options, is_archived: body.isArchived })
    .eq('id', id)
    .eq('user_id', user.id)
  if (error) {
    console.error('shares/settings', error.message)
    return res.status(500).json({ error: 'INTERNAL_ERROR' })
  }
  // Les enchères lancées depuis ce partage suivent sa clé (lib/auctionServer).
  const objectIds = Array.isArray(link.object_ids) ? (link.object_ids as string[]) : []
  await syncShareAuctionKey(admin, user.id, objectIds, shareKeyOf(link.options), shareKeyOf(merged.options))
    .catch(e => console.error('shares/settings auctions', e instanceof Error ? e.message : e))
  return res.status(200).json({ isArchived: body.isArchived, options: publicShareOptions(merged.options) })
}
