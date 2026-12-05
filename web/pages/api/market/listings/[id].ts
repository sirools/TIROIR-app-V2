// POST /api/market/listings/:id — enchérir, inviter un membre (vendeur),
// retirer la vente (vendeur, sans enchère). Toute la règle d'enchère est
// dans la base (market_place_bid : verrou, horloge du serveur, anti-sniping).
//   { action: 'bid', amount: '12,50' }
//   { action: 'invite', pseudo: 'marie' }
//   { action: 'cancel' }
import type { NextApiRequest, NextApiResponse } from 'next'
import { requireMarketApi } from '../../../../lib/market/access'
import { eurosToCents } from '../../../../lib/market/fees'
import { isUuid } from '../../../../lib/market/rules'
import { cancelListing, inviteByPseudo, placeBid } from '../../../../lib/market/server'

const BID_STATUS: Record<string, number> = {
  LISTING_NOT_FOUND: 404, LISTING_CLOSED: 409, OWN_LISTING: 403, NOT_INVITED: 403, NO_PAYMENT_METHOD: 402,
  ALREADY_LEADING: 409, BID_TOO_LOW: 409, DB: 500,
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const m = await requireMarketApi(req, res)
  if (!m) return
  if (req.method !== 'POST') return res.status(405).json({ error: 'METHOD' })
  const id = req.query.id
  if (!isUuid(id)) return res.status(404).json({ error: 'LISTING_NOT_FOUND' })
  const body = (req.body ?? {}) as Record<string, unknown>

  if (body.action === 'bid') {
    const cents = eurosToCents(body.amount)
    if (cents === null) return res.status(400).json({ error: 'AMOUNT' })
    const r = await placeBid(m.admin, id, m.user.id, cents, m.cfg)
    return r.ok ? res.status(200).json(r) : res.status(BID_STATUS[r.error] ?? 500).json({ error: r.error })
  }
  if (body.action === 'invite') {
    const pseudo = typeof body.pseudo === 'string' ? body.pseudo.slice(0, 60) : ''
    const r = await inviteByPseudo(m.admin, id, m.user.id, pseudo)
    return res.status(r === 'ok' ? 200 : r === 'NOT_FOUND' ? 404 : 403).json({ result: r })
  }
  if (body.action === 'cancel') {
    return (await cancelListing(m.admin, id, m.user.id)) ? res.status(200).json({ ok: true }) : res.status(409).json({ error: 'NOT_ALLOWED' })
  }
  return res.status(400).json({ error: 'ACTION' })
}
