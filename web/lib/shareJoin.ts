// lib/shareJoin.ts — ajouter une pièce à un partage déjà envoyé (par exemple
// une vente en cours). Un partage est une liste fixe d'objets
// (share_links.object_ids) : ranger une pièce dans la collection ne l'ajoute
// pas au lien. Côté serveur ; la route est pages/api/shares/add.ts, le bloc
// components/share/AddToShare.tsx, sur la fiche de l'objet.
//
// Jamais automatique : la pièce devient visible de tous ceux qui ont le lien,
// c'est au propriétaire de le choisir. Aucune enchère n'est lancée ici.
import { randomBytes } from 'crypto'
import type { SupabaseClient } from '@supabase/supabase-js'

export type JoinableShare = { id: string; token: string; title: string | null; count: number }

export const SHARE_OBJECTS_MAX = 500
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const GONE = ['sold', 'given', 'lost']

type LinkRow = { id: string; token: string; title: string | null; object_ids: string[] | null; expires_at: string | null; is_archived: boolean | null; options?: Record<string, unknown> | null }

const idsOf = (l: Pick<LinkRow, 'object_ids'>): string[] => (Array.isArray(l.object_ids) ? l.object_ids : [])
export const isOpen = (l: Pick<LinkRow, 'expires_at' | 'is_archived'>, now: number) =>
  l.is_archived !== true && !(l.expires_at && Date.parse(l.expires_at) < now)

/**
 * Un lien de vente public : une seule pièce, sans mot de passe, créé pour
 * être publié (Nextdoor…). Il n'ouvre que la fiche de vente : ses autres
 * pages, qui montrent aussi le prix d'achat, y renvoient (pages/s/[token]).
 */
export const isPublicSale = (options: Record<string, unknown> | null | undefined): boolean => options?.public_sale === true

const COLUMNS = 'id, token, title, object_ids, expires_at, is_archived, options'

/** Les partages actifs du compte où cette pièce n'est pas encore, le plus récent d'abord. */
export async function sharesToJoin(admin: SupabaseClient, userId: string, objectId: string, now: number = Date.now()): Promise<JoinableShare[]> {
  const { data } = await admin.from('share_links').select(COLUMNS)
    .eq('user_id', userId).order('created_at', { ascending: false }).limit(100)
  return ((data ?? []) as LinkRow[])
    .filter(l => isOpen(l, now) && !isPublicSale(l.options) && !idsOf(l).includes(objectId) && idsOf(l).length < SHARE_OBJECTS_MAX)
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
  if (!isOpen(row, now) || isPublicSale(row.options) || GONE.includes((object as { status: string | null }).status ?? '')) return { ok: false, error: 'NOT_AVAILABLE' }
  const ids = idsOf(row)
  if (ids.includes(objectId)) return { ok: true, token: row.token }
  if (ids.length >= SHARE_OBJECTS_MAX) return { ok: false, error: 'FULL' }
  const { error } = await admin.from('share_links').update({ object_ids: [...ids, objectId] }).eq('id', shareId).eq('user_id', userId)
  if (error) { console.error('shareJoin', error.message); return { ok: false, error: 'DB' } }
  return { ok: true, token: row.token }
}

/** Le lien de vente public de cette pièce, s'il existe et marche encore. Jamais un partage ordinaire, même sans mot de passe. */
export async function publicSaleToken(admin: SupabaseClient, userId: string, objectId: string, now: number = Date.now()): Promise<string | null> {
  const { data } = await admin.from('share_links').select(COLUMNS)
    .eq('user_id', userId).contains('object_ids', [objectId]).order('created_at', { ascending: false }).limit(100)
  const found = ((data ?? []) as LinkRow[]).find(l => isOpen(l, now) && isPublicSale(l.options)
    && l.options?.password_protected !== true && idsOf(l).length === 1 && idsOf(l)[0] === objectId)
  return found?.token ?? null
}

/** Rend le lien de vente public de la pièce ; le crée à la demande du propriétaire s'il n'existe pas. */
export async function ensurePublicSale(admin: SupabaseClient, userId: string, objectId: unknown, now: number = Date.now()): Promise<JoinResult> {
  if (typeof objectId !== 'string' || !UUID.test(objectId)) return { ok: false, error: 'INVALID_INPUT' }
  const { data: object } = await admin.from('objects').select('id, title, status').eq('id', objectId).eq('user_id', userId).maybeSingle()
  if (!object) return { ok: false, error: 'NOT_FOUND' }
  const o = object as { title: string | null; status: string | null }
  if (GONE.includes(o.status ?? '')) return { ok: false, error: 'NOT_AVAILABLE' }
  const existing = await publicSaleToken(admin, userId, objectId, now)
  if (existing) return { ok: true, token: existing }
  const token = randomBytes(6).toString('hex')
  const { error } = await admin.from('share_links').insert({
    user_id: userId, token, object_ids: [objectId], title: o.title,
    options: {
      public_sale: true, sale_mode: true, password_protected: false, allow_download: false, include_documents: false,
      fields: { values: true, attributes: true, description: true, location: false, insurance: false },
    },
  })
  if (error) { console.error('publicSale', error.message); return { ok: false, error: 'DB' } }
  return { ok: true, token }
}
