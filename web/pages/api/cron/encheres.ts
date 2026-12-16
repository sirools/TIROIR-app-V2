// POST /api/cron/encheres — clôt les ventes aux enchères arrivées à leur
// fin (lib/auctionClose.ts). Appelée toutes les 5 minutes par pg_cron
// (migration 20261216130000_encheres_cloture.sql), qui envoie
// « Authorization: Bearer <secret Vault encheres_cron> » ; le secret est
// vérifié par la base (encheres_cron_secret_matches), il n'est pas copié
// dans Vercel. CRON_SECRET, s'il existe, est aussi accepté (Vercel Cron).
// Sans secret valable, la route répond comme une page inconnue.
// Elle fait aussi les échéances des ventes payées en ligne (48 h pour payer,
// second enchérisseur, versement automatique) et la file d'e-mails du
// Market (migration 20261216200000_paiement_vente.sql).
import type { NextApiRequest, NextApiResponse } from 'next'
import { adminSupabase } from '../../../lib/supabase'
import { cronAuthorized } from '../../../lib/studentsServer'
import { closeDueAuctions } from '../../../lib/auctionClose'
import { originOf } from '../../../lib/messagingServer'
import { salesPayments } from '../../../lib/market/sales'
import { engineDeps } from '../../../lib/market/deps'
import { tick } from '../../../lib/market/engine'
import { flushNotifications } from '../../../lib/market/emails'
import { siteUrl } from '../../../lib/stripeConfig'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'POST' && req.method !== 'GET') return res.status(404).end()
  const admin = adminSupabase()
  const header = req.headers.authorization ?? ''
  const secret = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
  let allowed = cronAuthorized(header, process.env.CRON_SECRET)
  if (!allowed && secret) {
    const { data } = await admin.rpc('encheres_cron_secret_matches', { p_secret: secret })
    allowed = data === true
  }
  if (!allowed) return res.status(404).end()
  try {
    const report = await closeDueAuctions(admin, originOf(req))
    if (report.closed.some(c => c.result === 'error')) console.error('[cron/encheres] échecs', report.closed)
    const pay = salesPayments()
    let payments: unknown = null
    if (pay) {
      const due = await tick(engineDeps(admin, pay.env, pay.cfg))
      if (due.errors.length) console.error('[cron/encheres] paiements', due.errors)
      payments = { ...due, mail: await flushNotifications(admin, siteUrl(), pay.cfg) }
    }
    return res.status(200).json({ ok: true, ...report, payments })
  } catch (e) {
    console.error('[cron/encheres]', e)
    return res.status(500).json({ error: 'cloture' })
  }
}
