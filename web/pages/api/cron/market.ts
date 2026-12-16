// GET /api/cron/market — échéances du Market, toutes les 5 minutes
// (pg_cron + pg_net, voir supabase/drafts/market_cron.sql ; Vercel Hobby
// n'autorise qu'un cron par jour) : clôtures, paiements non reçus (second
// enchérisseur), remboursement sans expédition, libération automatique,
// e-mails, effacement des adresses. « Authorization: Bearer <CRON_SECRET> ».
// Ne dépend pas du drapeau : une vente commencée doit se finir.
import type { NextApiRequest, NextApiResponse } from 'next'
import { adminSupabase } from '../../../lib/supabase'
import { cronAuthorized } from '../../../lib/studentsServer'
import { marketConfig, marketStripeEnv } from '../../../lib/market/config'
import { engineDeps } from '../../../lib/market/deps'
import { tick } from '../../../lib/market/engine'
import { flushNotifications } from '../../../lib/market/emails'
import { dac7Tick } from '../../../lib/market/dac7Server'
import { siteUrl } from '../../../lib/stripeConfig'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (!cronAuthorized(req.headers.authorization, process.env.CRON_SECRET)) return res.status(404).end()
  const env = marketStripeEnv()
  if (!env) return res.status(200).json({ ok: true, skipped: 'market not configured' })
  const admin = adminSupabase()
  const cfg = marketConfig()
  try {
    const report = await tick(engineDeps(admin, env, cfg))
    // DAC7 (demandes, relances, récapitulatifs de janvier) : une fois par heure.
    const dac7 = new Date().getUTCMinutes() < 5
      ? await dac7Tick(admin, env.mode).catch(e => { console.error('[cron/market] dac7', (e as Error).message); return null })
      : null
    const mail = await flushNotifications(admin, siteUrl(), cfg)
    if (report.errors.length) console.error('[cron/market]', report.errors)
    return res.status(200).json({ ok: true, report, dac7, mail })
  } catch (e) {
    console.error('[cron/market]', e)
    return res.status(500).json({ error: 'tick' })
  }
}
