// pages/api/sales/bridge.ts — les ponts vers les autres plateformes
// (BRIDGES, lib/bridges.ts), depuis Mes ventes et les fiches :
//   { objectId, action: 'list' | 'sold' | 'withdraw', price?, platform? }.
//   list      la pièce invendue est en ligne sur `platform` ('vinted',
//             'selency'…), à prix fixe : plus d'enchère, d'offre
//             ni de « j'aime » dans Tiroir ;
//   sold      vendue là-bas : vendue partout ;
//   withdraw  retirée de la plateforme : redevient « possédée ».
// Refusé (409 NOT_ALLOWED) si la pièce est aux enchères ou adjugée. Voir lib/bridges.ts.
import type { NextApiRequest, NextApiResponse } from 'next'
import { createPagesServerClient } from '@supabase/auth-helpers-nextjs'
import { adminSupabase } from '../../../lib/supabase'
import { isBridge, parseBridgePrice, type BridgeAction } from '../../../lib/bridges'
import { applyBridge } from '../../../lib/bridgesServer'

const ACTIONS: BridgeAction[] = ['list', 'sold', 'withdraw']
const STATUS = { NOT_FOUND: 404, NOT_ALLOWED: 409, DB: 500 } as const

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' })
  }
  const body = (req.body ?? {}) as Record<string, unknown>
  const objectId = String(body.objectId ?? '').trim()
  const action = body.action as BridgeAction
  if (!/^[0-9a-f-]{36}$/i.test(objectId) || !ACTIONS.includes(action)) return res.status(400).json({ error: 'INVALID_INPUT' })
  const platform = isBridge(body.platform) ? body.platform : null
  if (action === 'list' && !platform) return res.status(400).json({ error: 'INVALID_INPUT' })
  const hasPrice = body.price !== undefined && body.price !== null && body.price !== ''
  const price = hasPrice ? parseBridgePrice(body.price) : null
  if (hasPrice && price === null) return res.status(400).json({ error: 'INVALID_PRICE' })
  if (action === 'list' && price === null) return res.status(400).json({ error: 'INVALID_PRICE' })

  // getUser() et non getSession() : le jeton est vérifié auprès de Supabase.
  const { data: { user } } = await createPagesServerClient({ req, res }).auth.getUser()
  if (!user) return res.status(401).json({ error: 'AUTH_REQUIRED' })

  const result = await applyBridge(adminSupabase(), user.id, { objectId, action, price, platform })
  if (!result.ok) return res.status(STATUS[result.error]).json({ error: result.error })
  return res.status(200).json({ ok: true, state: result.state })
}
