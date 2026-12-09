// GET /api/mon-compte/assureurs/claims/{claimId} — l'assuré télécharge le
// PDF d'un rapport de sinistre créé à partir de son inventaire. Lecture
// de l'assuré : elle n'est pas notée comme un accès de l'assureur.
import type { NextApiRequest, NextApiResponse } from 'next'
import { createServerSupabaseClient } from '@supabase/auth-helpers-nextjs'
import { adminSupabase } from '../../../../../lib/supabase'
import { claimJson, isUuid } from '../../../../../lib/insurersApi'
import { pdfPhotoUrl, supabaseInsurerStore } from '../../../../../lib/insurersStore'
import { buildClaimPdf, fetchImage } from '../../../../../lib/insurersPdf'

export const config = { runtime: 'nodejs' }

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ error: 'METHOD' }) }
  const { data: { user } } = await createServerSupabaseClient({ req, res }).auth.getUser()
  if (!user) return res.status(401).json({ error: 'AUTH' })
  const claimId = String(req.query.claimId)
  if (!isUuid(claimId)) return res.status(404).json({ error: 'introuvable' })
  const db = adminSupabase()
  const store = supabaseInsurerStore(db)
  try {
    const claim = await store.getClaim(claimId)
    if (!claim || claim.user_id !== user.id) return res.status(404).json({ error: 'introuvable' })
    const [consent, { data: insurer }] = await Promise.all([
      store.getConsent(claim.consent_id),
      db.from('insurers').select('name').eq('id', claim.insurer_id).maybeSingle(),
    ])
    const json = await claimJson(claim, { store })
    const pdf = await buildClaimPdf(json, {
      insurerName: insurer?.name ?? '', policyholderName: consent?.display_name ?? '', policyRef: consent?.policy_ref ?? null,
    }, async (_item, i) => {
      const cover = claim.items[i]?.snapshot.photos[0]
      if (!cover) return null
      const url = await pdfPhotoUrl(db, cover.path)
      return url ? fetchImage(url) : null
    })
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `attachment; filename="tiroir-rapport-de-sinistre-${claim.id.slice(0, 8)}.pdf"`)
    return res.status(200).send(pdf)
  } catch (e) {
    console.error('[mon-compte/assureurs] PDF', e)
    return res.status(500).json({ error: 'generique' })
  }
}
