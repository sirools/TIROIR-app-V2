// lib/likesServer.ts — les « j'aime » en base (table object_likes), côté
// serveur seulement. Règles et forme des données : lib/likes.ts.
//
// Ce qui part vers le navigateur d'un visiteur : un nombre par objet et
// « aimé / pas aimé ». Les noms ne partent que vers le vendeur, dans
// Mes ventes (likesForSeller). L'identifiant du cookie et l'adresse IP ne
// sont jamais gardés en clair : seulement leur empreinte, salée par un secret
// du serveur.
import { createHmac, randomUUID } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import type { SupabaseClient } from '@supabase/supabase-js'
import { serialize } from 'cookie'
import { anonKey, LIKE_COOKIE, LIKE_COOKIE_MAX_AGE_SEC, LIKE_RATE, memberKey, parseAnonId, summarize, type LikeState } from './likes'
import { messagingNames } from './messagingServer'

function secret(): string {
  const s = process.env.SHARE_COOKIE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!s) throw new Error('likes: secret manquant')
  return s
}

/** Empreinte salée : on ne peut pas remonter à l'identifiant ni à l'adresse. */
export const fingerprint = (kind: 'visitor' | 'ip', value: string) =>
  createHmac('sha256', secret()).update(`${kind}:${value}`).digest('hex').slice(0, 40)

function cookieOf(req: IncomingMessage, name: string): string | null {
  for (const part of String(req.headers.cookie ?? '').split(';')) {
    const [k, ...rest] = part.split('=')
    if (k?.trim() === name) {
      try { return decodeURIComponent(rest.join('=').trim()) } catch { return null }
    }
  }
  return null
}

/** L'identifiant de visiteur du cookie, s'il est valide. */
export const anonIdOf = (req: IncomingMessage) => parseAnonId(cookieOf(req, LIKE_COOKIE))

/** Un nouvel identifiant de visiteur, et le cookie qui le garde. */
export function newAnonCookie(): { id: string; header: string } {
  const id = randomUUID()
  return {
    id,
    header: serialize(LIKE_COOKIE, id, {
      httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: LIKE_COOKIE_MAX_AGE_SEC,
    }),
  }
}

/** Toutes les clés sous lesquelles ce visiteur a pu aimer : son compte, et son cookie. */
export function viewerKeys(viewer: { userId: string | null; anonId: string | null }): string[] {
  const keys: string[] = []
  if (viewer.userId) keys.push(memberKey(viewer.userId))
  if (viewer.anonId) keys.push(anonKey(fingerprint('visitor', viewer.anonId)))
  return keys
}

/** Le nombre de « j'aime » de chaque objet, et ceux de ce visiteur. Vide si la table n'existe pas encore. */
export async function likesOn(
  admin: SupabaseClient, objectIds: string[], viewer: { userId: string | null; anonId: string | null },
): Promise<Record<string, LikeState>> {
  if (!objectIds.length) return {}
  const { data, error } = await admin.from('object_likes').select('object_id, visitor_key').in('object_id', objectIds).limit(20_000)
  if (error) return {}
  return summarize((data ?? []) as { object_id: string; visitor_key: string }[], viewerKeys(viewer), objectIds)
}

export type ToggleResult = { ok: true; state: LikeState } | { ok: false; error: 'RATE_LIMITED' | 'DB' }

/**
 * Aimer ou ne plus aimer. Un compte connecté aime sous son nom ; s'il avait
 * déjà aimé sans compte depuis ce navigateur, ce « j'aime » passe à son nom
 * (pas de doublon). Ne plus aimer retire le « j'aime » sous toutes ses clés.
 */
export async function toggleLike(admin: SupabaseClient, input: {
  objectId: string; sellerId: string; shareToken: string; like: boolean
  userId: string | null; anonId: string | null; ip: string | null
}): Promise<ToggleResult> {
  const keys = viewerKeys(input)
  if (!keys.length) return { ok: false, error: 'DB' }

  if (input.like) {
    const ipHash = input.ip ? fingerprint('ip', input.ip) : null
    if (ipHash) {
      const since = new Date(Date.now() - LIKE_RATE.windowMs).toISOString()
      const { count } = await admin.from('object_likes').select('id', { count: 'exact', head: true })
        .eq('ip_hash', ipHash).gte('created_at', since)
      if ((count ?? 0) >= LIKE_RATE.perIp) return { ok: false, error: 'RATE_LIMITED' }
    }
    const key = keys[0]
    const { error } = await admin.from('object_likes').upsert({
      object_id: input.objectId, seller_id: input.sellerId, share_token: input.shareToken,
      visitor_key: key, user_id: input.userId, ip_hash: ipHash,
    }, { onConflict: 'object_id,visitor_key', ignoreDuplicates: true })
    if (error) { console.error('[j’aime] ajout', error.message); return { ok: false, error: 'DB' } }
    // Le « j'aime » d'avant la connexion, depuis ce navigateur : remplacé par celui du compte.
    if (keys.length > 1) await admin.from('object_likes').delete().eq('object_id', input.objectId).in('visitor_key', keys.slice(1))
  } else {
    const { error } = await admin.from('object_likes').delete().eq('object_id', input.objectId).in('visitor_key', keys)
    if (error) { console.error('[j’aime] retrait', error.message); return { ok: false, error: 'DB' } }
  }

  const states = await likesOn(admin, [input.objectId], input)
  return { ok: true, state: states[input.objectId] ?? { count: 0, liked: input.like } }
}

export type SellerLikes = {
  objectId: string
  title: string
  thumb: string | null
  count: number
  /** Les comptes connectés qui aiment la pièce (pseudo, ou prénom), du plus récent au plus ancien. */
  members: string[]
  shareToken: string
}

/** Pour Mes ventes : les objets aimés de ce vendeur, du plus aimé au moins aimé. */
export async function likesForSeller(admin: SupabaseClient, sellerId: string): Promise<SellerLikes[]> {
  const { data, error } = await admin.from('object_likes')
    .select('object_id, user_id, share_token, created_at')
    .eq('seller_id', sellerId).order('created_at', { ascending: false }).limit(20_000)
  if (error || !data?.length) return []
  const rows = data as { object_id: string; user_id: string | null; share_token: string; created_at: string }[]

  const byObject = new Map<string, { count: number; userIds: string[]; shareToken: string }>()
  for (const r of rows) {
    const g = byObject.get(r.object_id) ?? { count: 0, userIds: [], shareToken: r.share_token }
    g.count += 1
    if (r.user_id && !g.userIds.includes(r.user_id)) g.userIds.push(r.user_id)
    byObject.set(r.object_id, g)
  }
  const ids = Array.from(byObject.keys())
  const [{ data: objs }, { data: covers }, names] = await Promise.all([
    admin.from('objects').select('id, title').in('id', ids).eq('user_id', sellerId),
    admin.from('object_images').select('object_id, storage_path').in('object_id', ids).eq('is_cover', true),
    messagingNames(admin, rows.map(r => r.user_id).filter((x): x is string => !!x)),
  ])
  const thumbs = new Map<string, string>()
  const paths = (covers ?? []) as { object_id: string; storage_path: string }[]
  if (paths.length) {
    const { data: signed } = await admin.storage.from('object-images').createSignedUrls(paths.map(p => p.storage_path), 3600)
    for (const s of signed ?? []) {
      const owner = paths.find(p => p.storage_path === s.path)
      if (owner && s.signedUrl) thumbs.set(owner.object_id, s.signedUrl)
    }
  }
  return ((objs ?? []) as { id: string; title: string }[])
    .map(o => {
      const g = byObject.get(o.id)!
      return {
        objectId: o.id, title: o.title, thumb: thumbs.get(o.id) ?? null, count: g.count, shareToken: g.shareToken,
        members: g.userIds.map(id => names.get(id)).filter((n): n is string => !!n),
      }
    })
    .sort((a, b) => b.count - a.count || a.title.localeCompare(b.title))
}
