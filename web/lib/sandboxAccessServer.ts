// Gardes serveur du back-office bac à sable (/admin/bac-a-sable et
// /api/sandbox/*). Aucune garde existante n'est élargie : un compte du bac
// à sable n'est pas admin, et requireAdminPage, requireTorixOwnerPage,
// requireTorixOwnerApi, requireStudentsPage le refusent comme avant.
//
// Entrent, seulement si les trois verrous de sandboxBackofficeEnabled()
// tiennent (pré-prod) :
//   - un compte étudiant d'une promotion cochée « bac à sable », accès
//     ouvert (sandbox_backoffice_access, backoffice_bac_a_sable.sql) ;
//   - un admin de la pré-prod, pour voir ce que voient les étudiants.
// Tout autre compte, et tout le monde hors pré-prod : 404.
import type { GetServerSidePropsContext, GetServerSidePropsResult, NextApiRequest, NextApiResponse } from 'next'
import { createServerSupabaseClient } from '@supabase/auth-helpers-nextjs'
import type { User } from '@supabase/supabase-js'
import { adminSupabase, serverSupabase } from './supabase'
import { sandboxBackofficeEnabled } from './sandboxBackoffice'

export const sandboxEnabledHere = () => sandboxBackofficeEnabled(name => process.env[name])

/** Le compte (vérifié par getUser) entre-t-il ? Faux hors pré-prod. */
export async function sandboxAccessFor(user: User): Promise<{ isAdmin: boolean } | null> {
  if (!sandboxEnabledHere()) return null
  const db = adminSupabase()
  const { data: profile } = await db.from('profiles').select('is_admin').eq('id', user.id).single()
  if (profile?.is_admin) return { isAdmin: true }
  // SQL pas appliqué : la fonction manque, personne n'entre.
  const { data, error } = await db.rpc('sandbox_backoffice_access', { p_uid: user.id })
  return !error && data === true ? { isAdmin: false } : null
}

export type SandboxPageGuard =
  | { ok: true; user: User; isAdmin: boolean }
  | { ok: false; result: GetServerSidePropsResult<never> }

export async function requireSandboxPage(ctx: GetServerSidePropsContext): Promise<SandboxPageGuard> {
  ctx.res.setHeader('Cache-Control', 'private, no-store')
  ctx.res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  // Hors pré-prod, la page n'existe pas : 404 avant même de lire la session.
  if (!sandboxEnabledHere()) return { ok: false, result: { notFound: true } }
  const { data: { user } } = await serverSupabase(ctx).auth.getUser()
  if (!user) {
    const next = encodeURIComponent(ctx.resolvedUrl)
    return { ok: false, result: { redirect: { destination: `/login?next=${next}`, permanent: false } } }
  }
  const access = await sandboxAccessFor(user)
  if (!access) return { ok: false, result: { notFound: true } }
  return { ok: true, user, isAdmin: access.isAdmin }
}

/** Renvoie le compte, ou null si la réponse (404) est déjà envoyée. */
export async function requireSandboxApi(req: NextApiRequest, res: NextApiResponse): Promise<User | null> {
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  if (sandboxEnabledHere()) {
    const { data: { user } } = await createServerSupabaseClient({ req, res }).auth.getUser()
    if (user && await sandboxAccessFor(user)) return user
  }
  res.status(404).end()
  return null
}
