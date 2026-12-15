// GET /api/integrations/ebay/connect?city=…&postalCode=…&objectId=… — relier
// son compte eBay. En mode mock, le consentement est simulé sur place ;
// sinon, redirection vers la page de consentement eBay (portées
// sell.inventory, sell.account, sell.fulfillment), avec un état signé gardé
// dans un cookie (anti-CSRF) qui porte aussi la ville et le code postal.
import type { NextApiRequest, NextApiResponse } from 'next'
import { serialize } from 'cookie'
import { channelsGate, UUID } from '../../../../lib/channels/api'
import { ebayClient } from '../../../../lib/channels/config'
import { parseLocation } from '../../../../lib/channels/ebayFlow'
import { connectEbay } from '../../../../lib/channels/server'
import { signState, STATE_COOKIE, STATE_TTL_MS } from '../../../../lib/channels/tokenCrypto'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' })
  }
  const gate = await channelsGate(req, res)
  if (!gate) return
  const objectId = typeof req.query.objectId === 'string' && UUID.test(req.query.objectId) ? req.query.objectId : null
  const back = (status: string) =>
    res.redirect(303, `${objectId ? `/mes-collections/objets/${objectId}` : '/mes-collections'}?ebay=${status}#vendre-ailleurs`)
  const where = parseLocation(req.query.city, req.query.postalCode)
  if (!where) return back('location')

  const client = ebayClient()
  const state = signState({ userId: gate.ctx.userId, objectId, ...where })
  const consent = client.getConsentUrl(state)
  if (!consent) {
    // Mode mock : on joue le retour d'eBay tout de suite.
    const tokens = await client.exchangeCode(`mock-code-${gate.ctx.userId}`)
    const result = await connectEbay(gate.ctx, client, tokens, where)
    return back(result.ok ? 'connected' : `error-${result.errorKey}`)
  }
  res.setHeader('Set-Cookie', serialize(STATE_COOKIE, state, {
    httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/api/integrations/ebay', maxAge: STATE_TTL_MS / 1000,
  }))
  return res.redirect(303, consent)
}
