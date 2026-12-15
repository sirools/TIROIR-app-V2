// POST /api/integrations/ebay/disconnect — délier le compte eBay : les
// jetons sont effacés. Les annonces déjà publiées restent sur eBay.
import type { NextApiRequest, NextApiResponse } from 'next'
import { channelsGate } from '../../../../lib/channels/api'
import { disconnectEbay } from '../../../../lib/channels/server'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' })
  }
  const gate = await channelsGate(req, res)
  if (!gate) return
  if (!(await disconnectEbay(gate.ctx))) return res.status(500).json({ error: 'INTERNAL_ERROR' })
  return res.status(200).json({ ok: true })
}
