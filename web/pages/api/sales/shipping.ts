// POST /api/sales/shipping — le vendeur fixe le port d'un objet (envoi postal),
// ou le retire (vide : remise en main propre seulement). { objectId, shipping }
import type { NextApiRequest, NextApiResponse } from 'next'
import { createServerSupabaseClient } from '@supabase/auth-helpers-nextjs'
import { adminSupabase } from '../../../lib/supabase'
import { saveShipping } from '../../../lib/market/sales'
import { parseShipping } from '../../../lib/market/saleRules'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'POST') return res.status(405).json({ error: 'METHOD' })
  const body = (req.body ?? {}) as Record<string, unknown>
  const { data: { user } } = await createServerSupabaseClient({ req, res }).auth.getUser()
  if (!user) return res.status(401).json({ error: 'LOGIN' })
  const objectId = typeof body.objectId === 'string' && /^[0-9a-f-]{36}$/i.test(body.objectId) ? body.objectId : null
  const shipping = parseShipping(body.shipping)
  if (!objectId || !shipping.ok) return res.status(400).json({ error: 'INVALID' })
  const ok = await saveShipping(adminSupabase(), user.id, objectId, shipping.cents)
  return ok ? res.status(200).json({ ok: true, shippingCents: shipping.cents }) : res.status(404).json({ error: 'NOT_FOUND' })
}
