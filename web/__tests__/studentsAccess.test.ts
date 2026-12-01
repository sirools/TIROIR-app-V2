// Responsables de promotion : ce qu'un enseignant peut faire, et surtout
// ce qu'il ne peut pas (lib/studentsAccess.ts, pages/api/admin/etudiants.ts).
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import {
  canDo, canShortenEnd, confirmedEmail, hasStudentsAccess, normalizeGroupName, normalizeManagerEmail,
  type StudentsAccess, type StudentsAction,
} from '../lib/studentsAccess'

const repo = (p: string) => readFileSync(path.resolve(__dirname, '../..', p), 'utf8')
const admin: StudentsAccess = { isAdmin: true, cohortIds: null }
const antoine: StudentsAccess = { isAdmin: false, cohortIds: ['dijon'] }
const ADMIN_ONLY: StudentsAction[] = ['enable', 'create', 'update', 'purge', 'addManager', 'removeManager']
const MANAGER: StudentsAction[] = ['activate', 'createGroup', 'activateGroup', 'shortenEnd']

describe('droits', () => {
  test('un admin fait tout, partout', () => {
    for (const a of [...ADMIN_ONLY, ...MANAGER]) expect(canDo(admin, a, 'nimporte')).toBe(true)
  })
  test('un responsable gère ses groupes et ses codes, dans sa promotion', () => {
    for (const a of MANAGER) expect(canDo(antoine, a, 'dijon')).toBe(true)
  })
  test('jamais dans la promotion d’un autre', () => {
    for (const a of MANAGER) expect(canDo(antoine, a, 'autre')).toBe(false)
    expect(canDo(antoine, 'createGroup', null)).toBe(false)
  })
  test('ni l’argent, ni l’interrupteur, ni la purge, ni les droits', () => {
    for (const a of ADMIN_ONLY) expect(canDo(antoine, a, 'dijon')).toBe(false)
  })
  test('sans promotion ni admin : rien', () => {
    expect(hasStudentsAccess({ isAdmin: false, cohortIds: [] })).toBe(false)
    expect(canDo({ isAdmin: false, cohortIds: [] }, 'activate', 'dijon')).toBe(false)
    expect(canDo(null, 'activate', 'dijon')).toBe(false)
  })
  test('la route API vérifie le droit avant toute action', () => {
    const api = repo('web/pages/api/admin/etudiants.ts')
    const check = api.indexOf('if (!canDo(access, action, id))')
    expect(check).toBeGreaterThan(0)
    expect(check).toBeLessThan(api.indexOf('switch (action)'))
    // Un groupe : c'est sa promotion qui décide.
    expect(api.indexOf("from('student_groups').select('cohort_id')")).toBeLessThan(check)
  })
})

describe('responsable : son adresse confirmée', () => {
  test('adresse normalisée, comme en base', () => {
    expect(normalizeManagerEmail('  Antoine.Pernet@IUT-Dijon.fr ')).toBe('antoine.pernet@iut-dijon.fr')
    expect(normalizeManagerEmail('pas une adresse')).toBeNull()
  })
  test('une adresse non confirmée ne vaut rien', () => {
    expect(confirmedEmail({ email: 'antoine@iut.fr', email_confirmed_at: null })).toBeNull()
    expect(confirmedEmail({ email: 'Antoine@IUT.fr', email_confirmed_at: '2026-12-01T00:00:00Z' })).toBe('antoine@iut.fr')
  })
})

describe('date de fin', () => {
  const now = new Date('2026-12-05T10:00:00Z')
  test('un responsable peut l’avancer', () => {
    expect(canShortenEnd('2026-12-20T18:00:00Z', '2026-12-12T18:00:00Z', now)).toBe(true)
  })
  test('ni la repousser, ni la mettre dans le passé', () => {
    expect(canShortenEnd('2026-12-20T18:00:00Z', '2026-12-31T18:00:00Z', now)).toBe(false)
    expect(canShortenEnd('2026-12-20T18:00:00Z', '2026-12-01T18:00:00Z', now)).toBe(false)
    expect(canShortenEnd('2026-12-20T18:00:00Z', 'demain', now)).toBe(false)
  })
})

describe('groupes', () => {
  test('nom de groupe', () => {
    expect(normalizeGroupName('  TD   1 ')).toBe('TD 1')
    expect(normalizeGroupName('')).toBeNull()
    expect(normalizeGroupName('x'.repeat(61))).toBeNull()
  })
})

describe('aucun nom d’étudiant chez l’enseignant', () => {
  test('le tableau de bord ne lit aucune adresse ni aucun nom', () => {
    const sql = repo('supabase/drafts/espace_etudiant_responsables.sql')
    const dash = sql.slice(sql.indexOf('FUNCTION public.get_student_dashboard('))
    expect(dash).not.toMatch(/auth\.users|display_name|u\.email/)
    const groupStats = sql.slice(sql.indexOf('FUNCTION public.student_group_stats('), sql.indexOf('FUNCTION public.get_student_dashboard('))
    expect(groupStats).not.toMatch(/auth\.users|display_name|email/)
  })
  test('la page est gardée par requireStudentsPage', () => {
    expect(repo('web/pages/admin/etudiants.tsx')).toContain('requireStudentsPage(ctx)')
  })
  test('les étudiants sont prévenus de ce que voit l’enseignant', () => {
    expect(repo('web/components/students/Notice.tsx')).toContain('t.notice.teacher')
  })
})
