// lib/shareJoin.ts — ajouter une pièce à un partage déjà envoyé (par exemple
// une vente en cours). Un partage est une liste fixe d'objets
// (share_links.object_ids) : ranger une pièce dans la collection ne l'ajoute
// pas au lien. Côté serveur ; la route est pages/api/shares/add.ts, le bloc
// components/share/AddToShare.tsx, sur la fiche de l'objet.
//
// Jamais automatique : la pièce devient visible de tous ceux qui ont le lien,
// c'est au propriétaire de le choisir. Aucune enchère n'est lancée ici.
import type { SupabaseClient } from '@supabase/supabase-js'

export type JoinableShare = { id: string; token: string; title: string | null; count: number }

export const SHARE_OBJECTS_MAX = 500
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const GONE = ['sold', 'given', 'lost']

type LinkRow = { id: string; token: string; title: string | null; object_ids: string[] | null; expires_at: string | null; is_archived: boolean | null }

const idsOf = (l: Pick<LinkRow, 'object_ids'>): string[] => (Array.isArray(l.object_ids) ? l.object_ids : [])
export const isOpen = (l: Pick<LinkRow, 'expires_at' | 'is_archived'>, now: number) =>
  l.is_archived !== true && !(l.expires_at && Date.parse(l.expires_at) < now)

const COLUMNS = 'id, token, title, object_ids, expires_at, is_archived'

/** Les partages actifs du compte où cette pièce n'est pas encore, le plus récent d'abord. */
export async function sharesToJoin(admin: SupabaseClient, userId: string, objectId: string, now: number = Date.now()): Promise<JoinableShare[]> {
  const { data } = await admin.from('share_links').select(COLUMNS)
    .eq('user_id', userId).order('created_at', { ascending: false }).limit(100)
  return ((data ?? []) as LinkRow[])
    .filter(l => isOpen(l, now) && !idsOf(l).includes(objectId) && idsOf(l).length < SHARE_OBJECTS_MAX)
    .map(l => ({ id: l.id, token: l.token, title: l.title, count: idsOf(l).length }))
}

export type JoinResult = { ok: true; token: string } | { ok: false; error: 'INVALID_INPUT' | 'NOT_FOUND' | 'NOT_AVAILABLE' | 'FULL' | 'DB' }

/** Ajoute la pièce au partage ; l'un et l'autre doivent être au compte. Déjà dedans : sans effet. */
export async function joinShare(admin: SupabaseClient, userId: string, shareId: unknown, objectId: unknown, now: number = Date.now()): Promise<JoinResult> {
  if (typeof shareId !== 'string' || typeof objectId !== 'string' || !UUID.test(shareId) || !UUID.test(objectId)) return { ok: false, error: 'INVALID_INPUT' }
  const [{ data: link }, { data: object }] = await Promise.all([
    admin.from('share_links').select(COLUMNS).eq('id', shareId).eq('user_id', userId).maybeSingle(),
    admin.from('objects').select('id, status').eq('id', objectId).eq('user_id', userId).maybeSingle(),
  ])
  if (!link || !object) return { ok: false, error: 'NOT_FOUND' }
  const row = link as LinkRow
  if (!isOpen(row, now) || GONE.includes((object as { status: string | null }).status ?? '')) return { ok: false, error: 'NOT_AVAILABLE' }
  const ids = idsOf(row)
  if (ids.includes(objectId)) return { ok: true, token: row.token }
  if (ids.length >= SHARE_OBJECTS_MAX) return { ok: false, error: 'FULL' }
  const { error } = await admin.from('share_links').update({ object_ids: [...ids, objectId] }).eq('id', shareId).eq('user_id', userId)
  if (error) { console.error('shareJoin', error.message); return { ok: false, error: 'DB' } }
  return { ok: true, token: row.token }
}
