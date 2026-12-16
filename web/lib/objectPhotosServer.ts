// Photos d'un objet, côté serveur : lecture signée, limite de l'offre,
// verrou des enchères déjà misées. Toujours avec le compte vérifié.
import type { SupabaseClient } from '@supabase/supabase-js'
import { hasPhotoZoom } from './photoZoom'

export type PhotoRow = { id: string; storage_path: string; zoom_path: string | null; position: number }
export type PhotoView = { id: string; url: string }

export async function ownsObject(admin: SupabaseClient, userId: string, objectId: string) {
  const { data } = await admin.from('objects').select('id').eq('id', objectId).eq('user_id', userId).maybeSingle()
  return Boolean(data)
}

export async function photoRows(admin: SupabaseClient, userId: string, objectId: string): Promise<PhotoRow[]> {
  const { data } = await admin.from('object_images').select('id, storage_path, zoom_path, position')
    .eq('object_id', objectId).eq('user_id', userId).eq('is_illustration', false).order('position')
  return (data ?? []) as PhotoRow[]
}

export async function photoViews(admin: SupabaseClient, rows: PhotoRow[]): Promise<PhotoView[]> {
  if (!rows.length) return []
  const { data } = await admin.storage.from('object-images').createSignedUrls(rows.map(r => r.storage_path), 3600)
  const url = new Map((data ?? []).map(s => [s.path, s.signedUrl]))
  return rows.flatMap(r => (url.get(r.storage_path) ? [{ id: r.id, url: url.get(r.storage_path) as string }] : []))
}

/** Limite de photos par objet : null pour les offres payantes. Aussi : copie HD pour le zoom ? */
export async function photoPlan(admin: SupabaseClient, userId: string): Promise<{ limit: number | null; zoom: boolean }> {
  const { data: profile } = await admin.from('profiles').select('plan, pro_expires_at').eq('id', userId).maybeSingle()
  const paid = hasPhotoZoom(profile?.plan as string | null, profile?.pro_expires_at as string | null)
  if (paid) return { limit: null, zoom: true }
  const { data: settings } = await admin.from('app_settings').select('free_photos_per_object').eq('id', 1).maybeSingle()
  return { limit: (settings?.free_photos_per_object as number | null) ?? 3, zoom: false }
}

/**
 * Une enchère de l'objet a reçu des mises (et n'est pas annulée) : on peut
 * encore ajouter des photos, plus en retirer — les enchérisseurs gardent ce
 * qu'ils ont vu.
 */
export async function lockedByBids(admin: SupabaseClient, objectId: string): Promise<boolean> {
  const { data: auctions } = await admin.from('auctions').select('id').contains('object_ids', [objectId]).is('cancelled_at', null)
  const ids = (auctions ?? []).map(a => a.id as string)
  if (!ids.length) return false
  const { count } = await admin.from('auction_bids').select('id', { count: 'exact', head: true }).in('auction_id', ids)
  return (count ?? 0) > 0
}

/** Positions 0, 1, 2… dans l'ordre donné ; la première photo est la couverture. */
export async function applyOrder(admin: SupabaseClient, userId: string, objectId: string, ids: string[]) {
  // Une seule couverture par objet (index unique object_images_one_cover_idx) :
  // l'ancienne est retirée avant de poser la nouvelle, sinon la base refuse.
  const { error: clear } = await admin.from('object_images').update({ is_cover: false })
    .eq('object_id', objectId).eq('user_id', userId).eq('is_cover', true).neq('id', ids[0] ?? '')
  if (clear) throw new Error(clear.message)
  for (const [position, id] of ids.entries()) {
    const { error } = await admin.from('object_images').update({ position, is_cover: position === 0 })
      .eq('id', id).eq('object_id', objectId).eq('user_id', userId)
    if (error) throw new Error(error.message)
  }
}
