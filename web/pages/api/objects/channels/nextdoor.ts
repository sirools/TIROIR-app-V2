// POST /api/objects/channels/nextdoor — note le partage Nextdoor d'un objet
// (le lien lui-même s'ouvre dans le navigateur ; le membre publie sur Nextdoor).
import type { NextApiRequest, NextApiResponse } from 'next'
import { channelsGate, UUID } from '../../../../lib/channels/api'
import { recordNextdoorShare } from '../../../../lib/channels/server'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' })
  }
  const gate = await channelsGate(req, res)
  if (!gate) return
  const objectId = typeof req.body?.objectId === 'string' && UUID.test(req.body.objectId) ? req.body.objectId : null
  if (!objectId) return res.status(400).json({ error: 'INVALID_INPUT' })
  if (!(await recordNextdoorShare(gate.ctx, objectId))) return res.status(404).json({ error: 'NOT_FOUND' })
  return res.status(200).json({ ok: true })
}
