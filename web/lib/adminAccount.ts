// lib/adminAccount.ts — le détail d'un compte pour le back-office
// (/admin/compte?id=…), à lire APRÈS requireAdminPage. Serveur seulement.
//
// De quoi reconnaître un compte et l'aider : identité, forfait, dates et des
// nombres. Jamais le contenu : ni objets, ni valeurs, ni messages, ni partages.
import type { SupabaseClient } from '@supabase/supabase-js'
import { effectivePlan } from './dashboard'

export type AdminAccount = {
  id: string
  email: string | null
  displayName: string | null
  pseudo: string | null
  persona: string | null
  plan: string
  createdAt: string | null
  lastSignInAt: string | null
  emailConfirmed: boolean
  /** Connexion : « email », « google », « apple ». */
  providers: string[]
  counts: { objects: number; collections: number; shares: number }
}

export const ACCOUNT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function loadAdminAccount(admin: SupabaseClient, id: string): Promise<AdminAccount | null> {
  if (!ACCOUNT_ID.test(id)) return null
  const count = (table: string) => admin.from(table).select('id', { count: 'exact', head: true }).eq('user_id', id)
  const [{ data: auth }, { data: p }, objects, collections, shares] = await Promise.all([
    admin.auth.admin.getUserById(id),
    admin.from('profiles').select('display_name, pseudo, persona, plan, pro_expires_at, created_at').eq('id', id).maybeSingle(),
    count('objects'), count('collections'), count('share_links'),
  ])
  const u = auth?.user
  if (!u || !p) return null
  return {
    id, email: u.email ?? null, displayName: p.display_name ?? null, pseudo: p.pseudo ?? null, persona: p.persona ?? null,
    plan: effectivePlan(p.plan, p.pro_expires_at), createdAt: p.created_at ?? u.created_at ?? null,
    lastSignInAt: u.last_sign_in_at ?? null, emailConfirmed: Boolean(u.email_confirmed_at),
    providers: ((u.app_metadata?.providers as string[] | undefined) ?? []).filter(x => typeof x === 'string'),
    counts: { objects: objects.count ?? 0, collections: collections.count ?? 0, shares: shares.count ?? 0 },
  }
}
