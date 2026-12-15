// GET /api/objects/channels/ebay-category?q=… — catégories eBay suggérées
// pour un titre (Taxonomy API, jeton applicatif). Le membre confirme.
import type { NextApiRequest, NextApiResponse } from 'next'
import { channelsGate } from '../../../../lib/channels/api'
import { ebayClient } from '../../../../lib/channels/config'
import { suggestCategories } from '../../../../lib/channels/server'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' })
  }
  const gate = await channelsGate(req, res)
  if (!gate) return
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : ''
  if (!q || q.length > 350) return res.status(400).json({ error: 'INVALID_INPUT' })
  try {
    return res.status(200).json({ categories: await suggestCategories(ebayClient(), q) })
  } catch (e) {
    console.error('ebay-category', e instanceof Error ? e.message : 'failed')
    return res.status(502).json({ error: 'EBAY_UNAVAILABLE' })
  }
}
