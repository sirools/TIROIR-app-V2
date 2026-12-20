// pages/api/objects/sale-edit.ts — modifier la fiche de vente en direct :
// un champ (titre, prix, description, état) écrit sur l'objet lui-même, la
// même ligne que l'app mobile. Pas de brouillon (lib/saleEdit.ts).
//
// Session vérifiée ; seul le propriétaire touche son objet. Prix et état
// figés pendant une enchère ou une offre acceptée, rien sur une pièce
// vendue, donnée ou perdue : l'état est relu ici, jamais cru du navigateur.
import type { NextApiRequest, NextApiResponse } from 'next'
import { createPagesServerClient } from '@supabase/auth-helpers-nextjs'
import { adminSupabase } from '../../../lib/supabase'
import { editableFields, parseSaleEdit, saleEditPatch } from '../../../lib/saleEdit'
import { auctionsEnabled } from '../../../lib/auction'
import { shareAuctionBadges } from '../../../lib/auctionServer'
import { reservationOf } from '../../../lib/messagingServer'
import { promisedAtAuction } from '../../../lib/offerServer'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' })
  }
  const body = (req.body ?? {}) as Record<string, unknown>
  const objectId = typeof body.objectId === 'string' ? body.objectId : ''
  if (!/^[0-9a-f-]{36}$/i.test(objectId)) return res.status(400).json({ error: 'INVALID_INPUT' })
  const edit = parseSaleEdit(body)
  if (typeof edit === 'string') return res.status(400).json({ error: edit })

  const { data: { user } } = await createPagesServerClient({ req, res }).auth.getUser()
  if (!user) return res.status(401).json({ error: 'AUTH_REQUIRED' })

  const admin = adminSupabase()
  const { data: row } = await admin.from('objects')
    .select('id, status, quantity, attributes')
    .eq('id', objectId).eq('user_id', user.id).maybeSingle()
  if (!row) return res.status(404).json({ error: 'NOT_FOUND' })

  try {
    const [badges, reservation, promised] = await Promise.all([
      auctionsEnabled() ? shareAuctionBadges(admin, user.id, [objectId]) : Promise.resolve({} as Record<string, unknown>),
      reservationOf(admin, objectId).catch(() => null),
      promisedAtAuction(admin, user.id, objectId).catch(() => false),
    ])
    const allowed = editableFields({ status: row.status, inAuction: Boolean(badges[objectId]), reserved: Boolean(reservation) || promised })
    if (!allowed.includes(edit.field)) return res.status(409).json({ error: 'LOCKED' })
  } catch {
    // État d'enchère illisible : dans le doute, on ne touche à rien.
    return res.status(503).json({ error: 'STATE_UNAVAILABLE' })
  }

  const { error } = await admin.from('objects')
    .update(saleEditPatch(row, edit))
    .eq('id', objectId).eq('user_id', user.id)
    .not('status', 'in', '(sold,given,lost)')
  if (error) {
    console.error('objects/sale-edit', error.message)
    return res.status(500).json({ error: 'INTERNAL_ERROR' })
  }
  return res.status(200).json({ ok: true })
}
