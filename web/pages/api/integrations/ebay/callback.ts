// GET /api/integrations/ebay/callback?code=…&state=… — le retour d'eBay
// (l'« accept URL » du RuName). L'état doit être signé, non expiré, égal au
// cookie posé par /connect, et appartenir au compte connecté.
import type { NextApiRequest, NextApiResponse } from 'next'
import { serialize } from 'cookie'
import { channelsGate } from '../../../../lib/channels/api'
import { ebayClient } from '../../../../lib/channels/config'
import { connectEbay } from '../../../../lib/channels/server'
import { readState, STATE_COOKIE } from '../../../../lib/channels/tokenCrypto'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' })
  }
  const gate = await channelsGate(req, res)
  if (!gate) return
  res.setHeader('Set-Cookie', serialize(STATE_COOKIE, '', { path: '/api/integrations/ebay', maxAge: 0 }))
  const raw = typeof req.query.state === 'string' ? req.query.state : ''
  const state = readState(raw)
  const valid = !!state && raw === req.cookies[STATE_COOKIE] && state.userId === gate.ctx.userId
  const page = state?.objectId ? `/mes-collections/objets/${state.objectId}` : '/mes-collections'
  const back = (status: string) => res.redirect(303, `${page}?ebay=${status}#vendre-ailleurs`)
  if (!valid) return back('error-auth')
  // Refus du membre sur la page eBay : pas de code.
  const code = typeof req.query.code === 'string' ? req.query.code : ''
  if (!code) return back('declined')

  const client = ebayClient()
  try {
    const tokens = await client.exchangeCode(code)
    const result = await connectEbay(gate.ctx, client, tokens, { city: state!.city, postalCode: state!.postalCode })
    return back(result.ok ? 'connected' : `error-${result.errorKey}`)
  } catch (e) {
    console.error('ebay/callback', e instanceof Error ? e.message : 'exchange failed')
    return back('error-auth')
  }
}
