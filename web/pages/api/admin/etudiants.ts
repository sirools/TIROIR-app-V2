// POST /api/admin/etudiants — actions du tableau de bord de l'espace
// étudiant (/admin/etudiants). Droits : lib/studentsAccess.ts.
//
// Admins seulement :
//   { action: 'enable', enabled }             interrupteur général
//   { action: 'create', ...promotion }        nouvelle promotion (inactive)
//   { action: 'update', id, ...promotion }    quotas, plafond, date de fin, Ulule
//   { action: 'purge' }                       purger les promotions terminées
//   { action: 'addManager', id, email }       responsable de promotion
//   { action: 'removeManager', id, email }
// Admins et responsables de la promotion :
//   { action: 'activate', id, active }        code de la promotion
//   { action: 'createGroup', id, name, code } nouveau groupe (code actif)
//   { action: 'activateGroup', groupId, active }
//   { action: 'shortenEnd', id, endsAt }      avancer la date de fin
import type { NextApiRequest, NextApiResponse } from 'next'
import { adminSupabase } from '../../../lib/supabase'
import { cohortRow, normalizeCode, parseCohortInput } from '../../../lib/students'
import { canDo, canShortenEnd, normalizeGroupName, normalizeManagerEmail, type StudentsAction } from '../../../lib/studentsAccess'
import { requireStudentsApi } from '../../../lib/studentsAccessServer'
import { purgeEndedCohorts } from '../../../lib/studentsServer'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const uuid = (v: unknown) => (typeof v === 'string' && UUID_RE.test(v) ? v : null)

/** Code déjà pris (contrainte unique ou STUDENT_CODE_TAKEN, même code 23505). */
const taken = (e: { code?: string } | null) => e?.code === '23505'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).end()
  const access = await requireStudentsApi(req, res)
  if (!access) return

  const db = adminSupabase()
  const body = (req.body ?? {}) as Record<string, unknown>
  const action = body.action as StudentsAction
  let id = uuid(body.id)

  // Un groupe : sa promotion décide du droit.
  const groupId = uuid(body.groupId)
  if (action === 'activateGroup') {
    if (!groupId) return res.status(400).json({ error: 'groupId' })
    const { data: g } = await db.from('student_groups').select('cohort_id').eq('id', groupId).single()
    id = g?.cohort_id ?? null
  }
  if (!canDo(access, action, id)) return res.status(403).json({ error: 'forbidden' })

  switch (action) {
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
      const query = action === 'create'
        ? db.from('student_cohorts').insert({ ...row, active: false })
        : id ? db.from('student_cohorts').update(row).eq('id', id).is('purged_at', null) : null
      if (!query) return res.status(400).json({ error: 'id' })
      const { error } = await query
      if (error) return res.status(taken(error) ? 409 : 500).json({ error: taken(error) ? 'code_taken' : error.message })
      return res.status(200).json({ ok: true })
    }
    case 'purge': {
      try {
        return res.status(200).json({ ok: true, report: await purgeEndedCohorts(db) })
      } catch (e) {
        return res.status(500).json({ error: e instanceof Error ? e.message : String(e) })
      }
    }
    case 'addManager':
    case 'removeManager': {
      const email = normalizeManagerEmail(body.email)
      if (!id || !email) return res.status(400).json({ error: 'invalid', fields: ['email'] })
      const { error } = action === 'addManager'
        ? await db.from('student_cohort_managers').upsert({ cohort_id: id, email }, { onConflict: 'cohort_id,email', ignoreDuplicates: true })
        : await db.from('student_cohort_managers').delete().eq('cohort_id', id).eq('email', email)
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({ ok: true })
    }
    case 'activate': {
      const { error } = await db.from('student_cohorts').update({ active: body.active === true }).eq('id', id!).is('purged_at', null)
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({ ok: true })
    }
    case 'createGroup': {
      const name = normalizeGroupName(body.name)
      const code = normalizeCode(body.code)
      if (!name || !code) return res.status(400).json({ error: 'invalid', fields: [!name ? 'groupName' : 'code'] })
      const { data: c } = await db.from('student_cohorts').select('purged_at').eq('id', id!).single()
      if (!c || c.purged_at) return res.status(400).json({ error: 'purged' })
      const { error } = await db.from('student_groups').insert({ cohort_id: id, name, code })
      if (error) return res.status(taken(error) ? 409 : 500).json({ error: taken(error) ? 'code_taken' : error.message })
      return res.status(200).json({ ok: true })
    }
    case 'activateGroup': {
      const { error } = await db.from('student_groups').update({ active: body.active === true }).eq('id', groupId!)
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({ ok: true })
    }
    case 'shortenEnd': {
      const { data: c } = await db.from('student_cohorts').select('ends_at, purged_at').eq('id', id!).single()
      const endsAt = typeof body.endsAt === 'string' ? body.endsAt : ''
      if (!c || c.purged_at || !canShortenEnd(c.ends_at, endsAt)) return res.status(400).json({ error: 'invalid', fields: ['endsAt'] })
      const { error } = await db.from('student_cohorts').update({ ends_at: new Date(endsAt).toISOString() }).eq('id', id!)
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({ ok: true })
    }
    default:
      return res.status(400).json({ error: 'action' })
  }
}
