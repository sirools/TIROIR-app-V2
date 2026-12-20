// lib/likes.ts — « J'aime » sur les objets d'un partage en vente.
//
// Tout le monde peut aimer, même sans compte : un visiteur est reconnu par
// un identifiant tiré au hasard, gardé dans un cookie (LIKE_COOKIE). Un
// visiteur connecté est reconnu par son compte, et son « j'aime » porte son
// nom : le vendeur voit qui aime la pièce (le visiteur en est prévenu sous le
// cœur). Le vendeur n'aime pas ses propres objets.
//
// Sans dépendance serveur : lu par les pages, le navigateur et les tests.
// L'écriture et la lecture en base sont dans lib/likesServer.ts.

import { onOtherPlatform } from './bridges'

export const LIKE_COOKIE = 'tiroir_visiteur'
/** Un an : un visiteur garde ses « j'aime » d'une visite à l'autre. */
export const LIKE_COOKIE_MAX_AGE_SEC = 365 * 24 * 3600

/** Combien de « j'aime » une même connexion peut poser en 10 minutes. */
export const LIKE_RATE = { perIp: 60, windowMs: 10 * 60_000 }

const ANON_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

/** L'identifiant du cookie, s'il a la forme d'un identifiant tiré par le serveur (UUID v4). */
export function parseAnonId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const id = raw.trim().toLowerCase()
  return ANON_ID.test(id) ? id : null
}

/** La clé d'un compte connecté. */
export const memberKey = (userId: string) => `u:${userId}`
/** La clé d'un visiteur sans compte, à partir de l'empreinte de son identifiant. */
export const anonKey = (hash: string) => `a:${hash}`

/** Ce qu'un objet montre : le nombre de « j'aime », et si ce visiteur en fait partie. */
export type LikeState = { count: number; liked: boolean }

/**
 * Le compte par objet, à partir des lignes en base, et ce que ce visiteur a
 * aimé (une de ses clés suffit : un visiteur qui se connecte après avoir aimé
 * sans compte voit toujours son cœur plein).
 */
export function summarize(
  rows: { object_id: string; visitor_key: string }[],
  viewerKeys: string[],
  objectIds: string[],
): Record<string, LikeState> {
  const out: Record<string, LikeState> = {}
  for (const id of objectIds) out[id] = { count: 0, liked: false }
  for (const r of rows) {
    const s = out[r.object_id]
    if (!s) continue
    s.count += 1
    if (viewerKeys.includes(r.visitor_key)) s.liked = true
  }
  return out
}

/**
 * Les objets d'un partage où le cœur se montre : ceux qu'on peut acheter
 * (partage en vente, objet « en vente », ou aux enchères), jamais un objet
 * vendu, donné ou perdu.
 */
export function likeable(obj: { status: string | null; listing_platform?: string | null }, saleShare: boolean, inAuction: boolean): boolean {
  if (obj.status === 'sold' || obj.status === 'given' || obj.status === 'lost') return false
  // En vente ailleurs (Vinted, Vestiaire Collective) : la pièce n'est plus vendue ici (lib/bridges.ts).
  if (onOtherPlatform(obj)) return false
  return saleShare || inAuction || obj.status === 'for_sale'
}
