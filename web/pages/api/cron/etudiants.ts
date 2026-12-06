// GET /api/cron/etudiants — purge nocturne des promotions terminées de
// l'espace étudiant (lib/studentsServer.ts). Appelée par Vercel Cron
// (web/vercel.json), qui envoie « Authorization: Bearer <CRON_SECRET> ».
// Sans CRON_SECRET, la route ne répond à personne : la purge reste possible
// à la main depuis /admin/etudiants.
//
// L'accès, lui, n'attend pas la purge : il se ferme à la date de fin, à la
// seconde près (student_cohort_open, côté base).
import type { NextApiRequest, NextApiResponse } from 'next'
import { adminSupabase } from '../../../lib/supabase'
import { cronAuthorized, purgeEndedCohorts } from '../../../lib/studentsServer'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (!cronAuthorized(req.headers.authorization, process.env.CRON_SECRET)) return res.status(404).end()
  try {
    const report = await purgeEndedCohorts(adminSupabase())
    if (report.failures.length) console.error('[cron/etudiants] échecs', report.failures)
    return res.status(200).json({ ok: true, report })
  } catch (e) {
    console.error('[cron/etudiants]', e)
    return res.status(500).json({ error: 'purge' })
  }
}
