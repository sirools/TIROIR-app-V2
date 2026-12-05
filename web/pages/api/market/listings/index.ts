// POST /api/market/listings — « Mettre en vente sur Tiroir Market » (ou
// relancer une vente close sans acheteur : `relistedFrom`). Garde du
// drapeau, compte vendeur Stripe prêt, objet du compte, photos de l'objet.
import type { NextApiRequest, NextApiResponse } from 'next'
import { requireMarketApi } from '../../../../lib/market/access'
import { parseNewListing, isUuid } from '../../../../lib/market/rules'
import { createListing, relistDefaults } from '../../../../lib/market/server'

const STATUS: Record<string, number> = { NOT_OWNED: 400, NOT_AVAILABLE: 409, ALREADY_LISTED: 409, PHOTOS: 400, SELLER_NOT_READY: 409, DB: 500 }

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const m = await requireMarketApi(req, res)
  if (!m) return
  if (req.method !== 'POST') return res.status(405).json({ error: 'METHOD' })
  const body = (req.body ?? {}) as Record<string, unknown>
  const parsed = parseNewListing(body, m.cfg)
  if (!parsed.ok) return res.status(400).json({ error: 'INVALID_INPUT', field: parsed.error })
  let relistedFrom: string | null = null
  if (body.relistedFrom !== undefined) {
    const old = isUuid(body.relistedFrom) ? await relistDefaults(m.admin, body.relistedFrom, m.user.id) : null
    if (!old || old.object_id !== parsed.value.objectId) return res.status(409).json({ error: 'NOT_AVAILABLE' })
    relistedFrom = old.id
  }
  const result = await createListing(m.admin, m.user.id, parsed.value, m.cfg, m.env.mode, relistedFrom)
  if (!result.ok) return res.status(STATUS[result.error] ?? 500).json({ error: result.error })
  return res.status(201).json({ id: result.id })
}
