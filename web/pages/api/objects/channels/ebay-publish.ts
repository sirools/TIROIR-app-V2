// POST /api/objects/channels/ebay-publish — publier un objet du compte sur
// eBay (enchère ou prix fixe). Formulaire contrôlé ici comme dans le
// navigateur (lib/channels/ebayMapping.ts, parseEbayForm).
import type { NextApiRequest, NextApiResponse } from 'next'
import { channelsGate, UUID } from '../../../../lib/channels/api'
import { ebayClient } from '../../../../lib/channels/config'
import { parseEbayForm } from '../../../../lib/channels/ebayMapping'
import { publishObjectOnEbay } from '../../../../lib/channels/server'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' })
  }
  const gate = await channelsGate(req, res)
  if (!gate) return
  const body = (req.body ?? {}) as Record<string, unknown>
  const objectId = typeof body.objectId === 'string' && UUID.test(body.objectId) ? body.objectId : null
  if (!objectId) return res.status(400).json({ error: 'INVALID_INPUT' })
  const form = parseEbayForm(body)
  if (!form.ok) return res.status(400).json({ error: 'INVALID_INPUT', field: form.error })

  const result = await publishObjectOnEbay(gate.ctx, ebayClient(), objectId, form.value)
  if (result.ok) return res.status(200).json({ listing: result.listing })
  const status = { NOT_FOUND: 404, NOT_AVAILABLE: 409, NOT_CONNECTED: 409, NO_PHOTO: 400, EBAY: 502 }[result.error]
  return res.status(status).json({ error: result.error, errorKey: result.errorKey ?? null })
}
