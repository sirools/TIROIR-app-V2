// lib/shareStatsServer.ts — lit en base ce que lib/shareStats.ts compte :
// les visites du partage (site_pageviews), ses pièces, les « j'aime » posés
// depuis ce partage (object_likes) et les enchères de ses pièces.
//
// Réservé au vendeur : l'appelant a vérifié que le partage est à lui. Ne
// renvoie ni adresse IP, ni identifiant de visiteur, ni qui a enchéri.
import type { SupabaseClient } from '@supabase/supabase-js'
import { messagingNames } from './messagingServer'
import { computeShareStats, type PageviewRow, type ShareStats, type StatsAuction, type StatsLikes, type StatsObject } from './shareStats'

export type ShareStatsLink = { id: string; token: string; title: string | null; user_id: string; object_ids: string[] | null; created_at: string; view_count: number | null }

const SAFE_TOKEN = /^[A-Za-z0-9_-]{4,64}$/

/** Le partage, s'il appartient à ce compte ; null sinon (introuvable ou à quelqu'un d'autre). */
export async function ownedShare(admin: SupabaseClient, token: string, userId: string): Promise<ShareStatsLink | null> {
  if (!SAFE_TOKEN.test(token)) return null
  const { data } = await admin.from('share_links')
    .select('id, token, title, user_id, object_ids, created_at, view_count')
    .eq('token', token).maybeSingle()
  const link = data as ShareStatsLink | null
  return link && link.user_id === userId ? link : null
}

async function pageviews(admin: SupabaseClient, link: ShareStatsLink, auctionTokens: string[]): Promise<PageviewRow[]> {
  const patterns = [`path.like.*/s/${link.token}*`, ...auctionTokens.filter(t => SAFE_TOKEN.test(t)).map(t => `path.like.*/ventes/${t}*`)]
  const out: PageviewRow[] = []
  for (let from = 0; from < 50_000; from += 1000) {
    const { data, error } = await admin.from('site_pageviews')
      .select('created_at, path, visitor_id, ip_hash, source, referrer')
      .gte('created_at', link.created_at)
      .or(patterns.join(','))
      .order('created_at', { ascending: true })
      .range(from, from + 999)
    if (error) throw new Error(`stats: visites (${error.message})`)
    out.push(...((data ?? []) as PageviewRow[]))
    if (!data || data.length < 1000) break
  }
  return out
}

async function objectsOf(admin: SupabaseClient, link: ShareStatsLink): Promise<StatsObject[]> {
  const ids = Array.isArray(link.object_ids) ? link.object_ids : []
  if (!ids.length) return []
  const [{ data: objs }, { data: covers }] = await Promise.all([
    admin.from('objects').select('id, title').in('id', ids).eq('user_id', link.user_id),
    admin.from('object_images').select('object_id, storage_path').in('object_id', ids).eq('is_cover', true),
  ])
  const paths = (covers ?? []) as { object_id: string; storage_path: string }[]
  const thumbs = new Map<string, string>()
  if (paths.length) {
    const { data: signed } = await admin.storage.from('object-images').createSignedUrls(paths.map(p => p.storage_path), 3600)
    for (const s of signed ?? []) {
      const owner = paths.find(p => p.storage_path === s.path)
      if (owner && s.signedUrl) thumbs.set(owner.object_id, s.signedUrl)
    }
  }
  return ((objs ?? []) as { id: string; title: string | null }[])
    .map(o => ({ id: o.id, title: o.title ?? '', thumb: thumbs.get(o.id) ?? null }))
}

async function auctionsOf(admin: SupabaseClient, link: ShareStatsLink): Promise<StatsAuction[]> {
  const ids = Array.isArray(link.object_ids) ? link.object_ids : []
  if (!ids.length) return []
  const { data, error } = await admin.from('auctions')
    .select('id, token, object_ids, currency, cancelled_at')
    .eq('user_id', link.user_id).overlaps('object_ids', ids).is('cancelled_at', null)
  if (error || !data?.length) return []
  const rows = data as { id: string; token: string; object_ids: string[]; currency: string | null }[]
  const { data: bids } = await admin.from('auction_bids')
    .select('auction_id, bidder_id, amount').in('auction_id', rows.map(a => a.id)).limit(20_000)
  const list = (bids ?? []) as { auction_id: string; bidder_id: string; amount: number }[]
  return rows.map(a => {
    const own = list.filter(b => b.auction_id === a.id)
    return {
      token: a.token,
      objectIds: (a.object_ids ?? []).filter(id => ids.includes(id)),
      bids: own.length,
      bidderIds: Array.from(new Set(own.map(b => b.bidder_id))),
      best: own.length ? Math.max(...own.map(b => Number(b.amount))) : null,
      currency: a.currency ?? 'EUR',
    }
  })
}

async function likesOf(admin: SupabaseClient, link: ShareStatsLink): Promise<StatsLikes[]> {
  const { data, error } = await admin.from('object_likes')
    .select('object_id, user_id, created_at').eq('share_token', link.token)
    .order('created_at', { ascending: false }).limit(20_000)
  if (error || !data?.length) return []
  const rows = data as { object_id: string; user_id: string | null }[]
  const names = await messagingNames(admin, rows.map(r => r.user_id).filter((x): x is string => !!x))
  const by = new Map<string, StatsLikes>()
  for (const r of rows) {
    const g = by.get(r.object_id) ?? { objectId: r.object_id, count: 0, members: [] }
    g.count += 1
    const name = r.user_id ? names.get(r.user_id) : null
    if (name && !g.members.includes(name)) g.members.push(name)
    by.set(r.object_id, g)
  }
  return Array.from(by.values())
}

/** Toutes les statistiques d'un partage du vendeur. */
export async function loadShareStats(admin: SupabaseClient, link: ShareStatsLink, ownVisitorId: string | null, now = new Date()): Promise<ShareStats> {
  const [objects, auctions, likes] = await Promise.all([objectsOf(admin, link), auctionsOf(admin, link), likesOf(admin, link)])
  const rows = await pageviews(admin, link, auctions.map(a => a.token))
  return computeShareStats({
    shareToken: link.token, createdAt: link.created_at, now,
    linkCounter: link.view_count ?? 0,
    rows, objects, auctions, likes, ownVisitorId,
  })
}
