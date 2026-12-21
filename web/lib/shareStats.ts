// lib/shareStats.ts — les statistiques d'un partage, pour son vendeur
// (page /statistiques/<jeton>, API /api/shares/<jeton>/stats).
//
// Aucune table à part : les visites sont celles que le site mesure déjà
// pour toutes ses pages (site_pageviews, via components/SiteVisitTracker et
// /api/track, robots exclus). On y retient les chemins du partage :
//   /s/<jeton>              la vitrine
//   /s/<jeton>/<objet>      la fiche d'une pièce
//   /ventes/<enchère>       la salle d'une vente aux enchères d'une pièce
// avec ou sans langue devant (/en/s/…), avec ou sans paramètres.
//
// Un visiteur, c'est l'identifiant tiré au hasard et gardé dans le
// navigateur (visitor_id) ; à défaut, l'empreinte de l'adresse IP.
//
// Pour que le vendeur puisse VÉRIFIER ses chiffres, rien n'est jeté sans
// être compté : les visites écartées (les siennes depuis cet appareil, et
// celles du banc de développement) sont rendues à part, avec leur nombre.
//
// Sans dépendance serveur : lu par l'API, la page et les tests.

export type PageviewRow = {
  created_at: string
  path: string
  visitor_id: string | null
  ip_hash: string | null
  source: string | null
  referrer: string | null
}

export type StatsObject = { id: string; title: string; thumb: string | null }
export type StatsAuction = { token: string; objectIds: string[]; bids: number; bidderIds: string[]; best: number | null; currency: string }
export type StatsLikes = { objectId: string; count: number; members: string[] }

export type ShareStats = {
  /** Jour de création du partage et aujourd'hui (AAAA-MM-JJ, heure de Paris). */
  from: string
  to: string
  totals: {
    /** Personnes différentes (navigateurs) passées par le partage. */
    visitors: number
    /** Pages vues : vitrine + fiches + salles des enchères. */
    views: number
    showcaseViews: number
    objectViews: number
    auctionViews: number
    /** Compteur du lien (share_links.view_count), compté par le serveur. */
    linkCounter: number
    likes: number
    bids: number
    bidders: number
  }
  /** Une ligne par jour, de la création à aujourd'hui, jours vides compris. */
  daily: { day: string; visitors: number; views: number }[]
  sources: { source: string; visitors: number; views: number }[]
  objects: {
    id: string; title: string; thumb: string | null
    views: number; visitors: number
    likes: number; likers: string[]
    bids: number; best: number | null; currency: string | null
    auctionToken: string | null
  }[]
  excluded: { mine: number; dev: number }
}

const TZ = 'Europe/Paris'
const LOCALE_PREFIX = /^\/(?:en|es|de|pt|fr)(?=\/)/

/** Le jour (AAAA-MM-JJ) d'un instant, à l'heure de Paris. */
export function dayOf(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso
  return d.toLocaleDateString('en-CA', { timeZone: TZ })
}

/** Les jours de `from` à `to` inclus (AAAA-MM-JJ). */
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = []
  const d = new Date(`${from}T12:00:00Z`)
  const end = new Date(`${to}T12:00:00Z`)
  for (let i = 0; d <= end && i < 400; i += 1) {
    out.push(d.toISOString().slice(0, 10))
    d.setUTCDate(d.getUTCDate() + 1)
  }
  return out
}

export type PathHit =
  | { kind: 'showcase' }
  | { kind: 'object'; objectId: string }
  | { kind: 'auction'; auctionToken: string }

/** À quoi correspond ce chemin, pour ce partage et ses enchères ; null s'il n'en est pas. */
export function classifyPath(rawPath: string, shareToken: string, auctionTokens: ReadonlySet<string>): PathHit | null {
  const path = rawPath.split(/[?#]/)[0].replace(LOCALE_PREFIX, '').replace(/\/+$/, '')
  const parts = path.split('/').filter(Boolean)
  if (parts[0] === 's' && parts[1] === shareToken) {
    if (parts.length === 2 || parts[2] === 'annonces') return { kind: 'showcase' }
    if (parts.length === 3 && /^[0-9a-f-]{36}$/i.test(parts[2])) return { kind: 'object', objectId: parts[2].toLowerCase() }
    return null
  }
  if (parts[0] === 'ventes' && parts.length === 2 && auctionTokens.has(parts[1])) return { kind: 'auction', auctionToken: parts[1] }
  return null
}

/** Visite faite depuis le banc de développement (localhost) : jamais comptée. */
export function isDevVisit(r: Pick<PageviewRow, 'source' | 'referrer'>): boolean {
  return r.source === 'localhost' || /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(r.referrer ?? '')
}

const visitorOf = (r: PageviewRow) => r.visitor_id ? `v:${r.visitor_id}` : r.ip_hash ? `i:${r.ip_hash}` : null

export function computeShareStats(input: {
  shareToken: string
  createdAt: string
  now: Date
  linkCounter: number
  rows: PageviewRow[]
  objects: StatsObject[]
  auctions: StatsAuction[]
  likes: StatsLikes[]
  /** Identifiant de visiteur de l'appareil du vendeur : ses visites sont écartées. */
  ownVisitorId?: string | null
}): ShareStats {
  const from = dayOf(input.createdAt)
  const to = dayOf(input.now)
  const auctionByToken = new Map(input.auctions.map(a => [a.token, a]))
  const auctionTokens = new Set(auctionByToken.keys())
  const objectIds = new Set(input.objects.map(o => o.id.toLowerCase()))
  const own = input.ownVisitorId ? `v:${input.ownVisitorId}` : null

  const excluded = { mine: 0, dev: 0 }
  const visitors = new Set<string>()
  let views = 0, showcaseViews = 0, objectViews = 0, auctionViews = 0
  const perDay = new Map<string, { visitors: Set<string>; views: number }>()
  const perSource = new Map<string, { visitors: Set<string>; views: number }>()
  const perObject = new Map<string, { visitors: Set<string>; views: number }>()

  for (const r of input.rows) {
    const hit = classifyPath(r.path, input.shareToken, auctionTokens)
    if (!hit) continue
    if (isDevVisit(r)) { excluded.dev += 1; continue }
    const who = visitorOf(r)
    if (own && who === own) { excluded.mine += 1; continue }

    // Les pièces que cette page montre (une fiche, ou la pièce d'une enchère).
    let pieces: string[] = []
    if (hit.kind === 'object') {
      if (!objectIds.has(hit.objectId)) continue
      pieces = [hit.objectId]
      objectViews += 1
    } else if (hit.kind === 'auction') {
      pieces = (auctionByToken.get(hit.auctionToken)?.objectIds ?? []).map(id => id.toLowerCase()).filter(id => objectIds.has(id))
      auctionViews += 1
    } else {
      showcaseViews += 1
    }
    views += 1

    const day = dayOf(r.created_at)
    const d = perDay.get(day) ?? { visitors: new Set(), views: 0 }
    d.views += 1
    const src = (r.source || 'direct').toLowerCase()
    const s = perSource.get(src) ?? { visitors: new Set(), views: 0 }
    s.views += 1
    if (who) { visitors.add(who); d.visitors.add(who); s.visitors.add(who) }
    perDay.set(day, d)
    perSource.set(src, s)
    for (const id of pieces) {
      const o = perObject.get(id) ?? { visitors: new Set(), views: 0 }
      o.views += 1
      if (who) o.visitors.add(who)
      perObject.set(id, o)
    }
  }

  const likesBy = new Map(input.likes.map(l => [l.objectId.toLowerCase(), l]))
  const auctionOf = new Map<string, StatsAuction>()
  for (const a of input.auctions) for (const id of a.objectIds) auctionOf.set(id.toLowerCase(), a)

  const objects = input.objects.map(o => {
    const id = o.id.toLowerCase()
    const v = perObject.get(id)
    const l = likesBy.get(id)
    const a = auctionOf.get(id)
    return {
      id: o.id, title: o.title, thumb: o.thumb,
      views: v?.views ?? 0, visitors: v?.visitors.size ?? 0,
      likes: l?.count ?? 0, likers: l?.members ?? [],
      bids: a?.bids ?? 0, best: a?.best ?? null, currency: a?.currency ?? null,
      auctionToken: a?.token ?? null,
    }
  }).sort((x, y) => y.visitors - x.visitors || y.views - x.views || y.likes - x.likes || x.title.localeCompare(y.title))

  // Une même personne qui enchérit sur trois pièces compte une fois.
  const bidders = new Set(input.auctions.flatMap(a => a.bidderIds)).size

  return {
    from, to,
    totals: {
      visitors: visitors.size, views, showcaseViews, objectViews, auctionViews,
      linkCounter: input.linkCounter,
      likes: input.likes.reduce((n, l) => n + l.count, 0),
      bids: input.auctions.reduce((n, a) => n + a.bids, 0),
      bidders,
    },
    daily: daysBetween(from, to).map(day => {
      const d = perDay.get(day)
      return { day, visitors: d?.visitors.size ?? 0, views: d?.views ?? 0 }
    }),
    sources: Array.from(perSource.entries())
      .map(([source, s]) => ({ source, visitors: s.visitors.size, views: s.views }))
      .sort((a, b) => b.visitors - a.visitors || b.views - a.views),
    objects,
    excluded,
  }
}
