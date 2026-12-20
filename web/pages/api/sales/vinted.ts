// pages/api/sales/vinted.ts — la surveillance Vinted, depuis Mes ventes :
// { objectId, action: 'list' | 'sold' | 'withdraw', price? }.
//   list      la pièce invendue est en ligne sur Vinted (prix fixe) : plus
//             d'enchère, d'offre ni de « j'aime » dans Tiroir ;
//   sold      vendue sur Vinted : vendue partout ;
//   withdraw  retirée de Vinted : redevient « possédée ».
// Refusé (409 NOT_ALLOWED) si la pièce est aux enchères ou adjugée. Voir lib/vinted.ts.
import type { NextApiRequest, NextApiResponse } from 'next'
import { createPagesServerClient } from '@supabase/auth-helpers-nextjs'
import { adminSupabase } from '../../../lib/supabase'
import { parseVintedPrice, type VintedAction } from '../../../lib/vinted'
import { applyVinted } from '../../../lib/vintedServer'

const ACTIONS: VintedAction[] = ['list', 'sold', 'withdraw']
const STATUS = { NOT_FOUND: 404, NOT_ALLOWED: 409, DB: 500 } as const

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' })
  }
  const body = (req.body ?? {}) as Record<string, unknown>
  const objectId = String(body.objectId ?? '').trim()
  const action = body.action as VintedAction
  if (!/^[0-9a-f-]{36}$/i.test(objectId) || !ACTIONS.includes(action)) return res.status(400).json({ error: 'INVALID_INPUT' })
  const hasPrice = body.price !== undefined && body.price !== null && body.price !== ''
  const price = hasPrice ? parseVintedPrice(body.price) : null
  if (hasPrice && price === null) return res.status(400).json({ error: 'INVALID_PRICE' })
  if (action === 'list' && price === null) return res.status(400).json({ error: 'INVALID_PRICE' })

  // getUser() et non getSession() : le jeton est vérifié auprès de Supabase.
  const { data: { user } } = await createPagesServerClient({ req, res }).auth.getUser()
  if (!user) return res.status(401).json({ error: 'AUTH_REQUIRED' })

  const result = await applyVinted(adminSupabase(), user.id, { objectId, action, price })
  if (!result.ok) return res.status(STATUS[result.error]).json({ error: result.error })
  return res.status(200).json({ ok: true, state: result.state })
}
