// POST /api/admin/etudiants — actions du tableau de bord de l'espace
// étudiant (/admin/etudiants). Admins seulement (requireAdminApi).
//
//   { action: 'enable', enabled }        interrupteur général
//   { action: 'create', ...promotion }   nouvelle promotion (inactive)
//   { action: 'update', id, ...promotion } quotas, date de fin, Ulule
//   { action: 'activate', id, active }   activer ou désactiver un code
//   { action: 'purge' }                  purger les promotions terminées
import type { NextApiRequest, NextApiResponse } from 'next'
import { requireAdminApi } from '../../../lib/adminAuth'
import { adminSupabase } from '../../../lib/supabase'
import { cohortRow, parseCohortInput } from '../../../lib/students'
import { purgeEndedCohorts } from '../../../lib/studentsServer'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).end()
  const user = await requireAdminApi(req, res)
  if (!user) return

  const db = adminSupabase()
  const body = (req.body ?? {}) as Record<string, unknown>
  const id = typeof body.id === 'string' && UUID_RE.test(body.id) ? body.id : null

  switch (body.action) {
    case 'enable': {
      const { error } = await db.from('app_settings').update({ student_space_enabled: body.enabled === true }).eq('id', 1)
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({ ok: true })
    }
    case 'create':
    case 'update': {
      const parsed = parseCohortInput(body)
      if (!parsed.ok) return res.status(400).json({ error: 'invalid', fields: parsed.errors })
      const row = cohortRow(parsed.value)
      const query = body.action === 'create'
        ? db.from('student_cohorts').insert({ ...row, active: false })
        : id ? db.from('student_cohorts').update(row).eq('id', id).is('purged_at', null) : null
      if (!query) return res.status(400).json({ error: 'id' })
      const { error } = await query
      if (error) {
        // 23505 : code déjà pris par une autre promotion.
        return res.status(error.code === '23505' ? 409 : 500).json({ error: error.code === '23505' ? 'code_taken' : error.message })
      }
      return res.status(200).json({ ok: true })
    }
    case 'activate': {
      if (!id) return res.status(400).json({ error: 'id' })
      const { error } = await db.from('student_cohorts').update({ active: body.active === true }).eq('id', id).is('purged_at', null)
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({ ok: true })
    }
    case 'purge': {
      try {
        return res.status(200).json({ ok: true, report: await purgeEndedCohorts(db) })
      } catch (e) {
        return res.status(500).json({ error: e instanceof Error ? e.message : String(e) })
      }
    }
    default:
      return res.status(400).json({ error: 'action' })
  }
}
