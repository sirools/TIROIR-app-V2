// Gardes serveur de /admin/etudiants : admin du back-office, ou
// responsable d'au moins une promotion (lib/studentsAccess.ts). Tout autre
// compte reçoit un 404, comme les autres pages du back-office.
import { hasSecondFactor, mfaRedirect, MFA_REQUIRED } from './adminMfa'
import type { GetServerSidePropsContext, GetServerSidePropsResult, NextApiRequest, NextApiResponse } from 'next'
import { createServerSupabaseClient } from '@supabase/auth-helpers-nextjs'
import type { User } from '@supabase/supabase-js'
import { adminSupabase, serverSupabase } from './supabase'
import { confirmedEmail, hasStudentsAccess, type StudentsAccess } from './studentsAccess'

/** Droits du compte (vérifié par getUser) ; null s'il n'en a aucun. */
export async function studentsAccessFor(user: User): Promise<StudentsAccess | null> {
  const db = adminSupabase()
  const { data: profile } = await db.from('profiles').select('is_admin').eq('id', user.id).single()
  if (profile?.is_admin) return { isAdmin: true, cohortIds: null }
  const email = confirmedEmail(user)
  if (!email) return null
  // Table absente (SQL des responsables pas encore appliqué) : aucun droit.
  const { data, error } = await db.from('student_cohort_managers').select('cohort_id').eq('email', email)
  if (error) return null
  const access = { isAdmin: false, cohortIds: (data ?? []).map((r: { cohort_id: string }) => r.cohort_id) }
  return hasStudentsAccess(access) ? access : null
}

export type StudentsPageGuard =
  | { ok: true; user: User; access: StudentsAccess }
  | { ok: false; result: GetServerSidePropsResult<never> }

export async function requireStudentsPage(ctx: GetServerSidePropsContext): Promise<StudentsPageGuard> {
  ctx.res.setHeader('Cache-Control', 'private, no-store')
  ctx.res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  const supabase = serverSupabase(ctx)
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    const next = encodeURIComponent(ctx.resolvedUrl)
    return { ok: false, result: { redirect: { destination: `/login?next=${next}`, permanent: false } } }
  }
  const access = await studentsAccessFor(user)
  if (!access) return { ok: false, result: { notFound: true } }
  // Entré comme admin : second facteur exigé (un responsable de promotion n'en a pas besoin).
  if (access.isAdmin && !(await hasSecondFactor(supabase, user.id))) return { ok: false, result: mfaRedirect(ctx.resolvedUrl) }
  return { ok: true, user, access }
}

/** Route API : renvoie les droits, ou null si la réponse (404) est déjà envoyée. */
export async function requireStudentsApi(req: NextApiRequest, res: NextApiResponse): Promise<StudentsAccess | null> {
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  const supabase = createServerSupabaseClient({ req, res })
  const { data: { user } } = await supabase.auth.getUser()
  const access = user ? await studentsAccessFor(user) : null
  if (!access || !user) { res.status(404).end(); return null }
  if (access.isAdmin && !(await hasSecondFactor(supabase, user.id))) { res.status(401).json({ error: MFA_REQUIRED }); return null }
  return access
}
