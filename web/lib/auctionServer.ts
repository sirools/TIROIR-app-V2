// Côté serveur de la salle des ventes. Les tables auctions et auction_bids
// (et auction_messages, l'ancien fil public, qui n'est plus lu ni écrit :
// on écrit au vendeur en privé, lib/messagingServer.ts) n'ont aucune politique RLS : tout passe par ici, avec
// la clé service, après que la route ou la page a vérifié la session, le
// lien et son mot de passe. Un invité ne reçoit que ce que cette vue
// compose : jamais l'emplacement, les notes, le prix d'achat ni le prix de
// réserve.
import { createHash, randomBytes } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { publicAttributes } from './listing'
import { outcome, minNextBid, type AuctionRow, type AuctionState, type BidRow, type NewAuction } from './auction'
import { loadAuthors } from './shareSuggestions'
import { planShareAuctions, type AuctionableObject, type BulkAuctionInput, type ShareAuctionBadge, type SkipReason } from './shareAuctions'
import { onOtherPlatform } from './bridges'
import { afterGone, isPromised, isSaleLocked } from './saleLock'

export type AuctionRecord = AuctionRow & {
  id: string
  user_id: string
  token: string
  title: string
  object_ids: string[]
  currency: string
  password_hash: string | null
  created_at: string
}

const COLUMNS = 'id, user_id, token, title, object_ids, start_price, reserve_price, currency, password_hash, ends_at, cancelled_at, handed_over_at, created_at'

export const hashPassword = (password: string) => createHash('sha256').update(password).digest('hex')

/** Nom du cookie signé posé après le mot de passe d'une vente (lib/shareCookieSignature.ts). */
export const auctionCookieKey = (token: string) => `enchere_${token}`

const num = (v: unknown) => Number(v)

function normalize(row: Record<string, unknown>): AuctionRecord {
  const r = row as unknown as AuctionRecord
  return { ...r, start_price: num(r.start_price), reserve_price: r.reserve_price === null ? null : num(r.reserve_price) }
}

export async function loadAuctionByToken(admin: SupabaseClient, token: string): Promise<AuctionRecord | null> {
  if (!/^[a-z0-9]{6,32}$/.test(token)) return null
  const { data } = await admin.from('auctions').select(COLUMNS).eq('token', token).maybeSingle()
  return data ? normalize(data) : null
}

async function loadBids(admin: SupabaseClient, auctionIds: string[]): Promise<Map<string, BidRow[]>> {
  const out = new Map<string, BidRow[]>()
  if (!auctionIds.length) return out
  const { data } = await admin.from('auction_bids')
    .select('id, auction_id, bidder_id, amount, created_at')
    .in('auction_id', auctionIds)
    .order('created_at', { ascending: false })
    .limit(2000)
  for (const b of data ?? []) {
    const list = out.get(b.auction_id) ?? []
    list.push({ id: b.id, bidder_id: b.bidder_id, amount: num(b.amount), created_at: b.created_at })
    out.set(b.auction_id, list)
  }
  return out
}

export type Person = { firstName: string; avatarUrl: string | null }
export type AuctionLot = {
  id: string
  title: string
  description: string | null
  quantity: number
  attributes: Record<string, string>
  photos: string[]
}
export type AuctionView = {
  token: string
  title: string
  currency: string
  startPrice: number
  endsAt: string
  createdAt: string
  state: AuctionState
  hasReserve: boolean
  reserveMet: boolean
  passwordProtected: boolean
  /** Montant minimal de la prochaine offre. */
  nextBid: number
  seller: Person
  lots: AuctionLot[]
  bids: { id: string; amount: number; at: string; who: Person; mine: boolean }[]
  /** L'offre gagnante, une fois la vente terminée. */
  winner: { who: Person; amount: number; mine: boolean } | null
  viewer: 'seller' | 'guest' | 'anonymous'
  /** Pour le vendeur seulement. */
  reservePrice: number | null
}

/** Tout ce qu'une page de vente affiche, composé pour ce visiteur. */
export async function loadAuctionView(admin: SupabaseClient, auction: AuctionRecord, viewerId: string | null): Promise<AuctionView> {
  const isSeller = viewerId === auction.user_id
  const [bidsByAuction, { data: objectRows }, { data: imageRows }] = await Promise.all([
    loadBids(admin, [auction.id]),
    admin.from('objects').select('id, title, description, quantity, attributes').in('id', auction.object_ids).eq('user_id', auction.user_id),
    admin.from('object_images').select('object_id, storage_path').in('object_id', auction.object_ids).eq('user_id', auction.user_id).order('position'),
  ])
  const bids = bidsByAuction.get(auction.id) ?? []

  const paths = (imageRows ?? []).map(i => i.storage_path as string)
  const signed = new Map<string, string>()
  if (paths.length) {
    const { data } = await admin.storage.from('object-images').createSignedUrls(paths, 3600)
    for (const s of data ?? []) if (s.path && s.signedUrl) signed.set(s.path, s.signedUrl)
  }

  const authors = await loadAuthors(admin, [auction.user_id, ...bids.map(b => b.bidder_id)])
  const person = (id: string): Person => {
    const a = authors.get(id)
    return { firstName: a?.firstName ?? '', avatarUrl: a?.avatarUrl ?? null }
  }

  const result = outcome(auction, bids)
  const byId = new Map((objectRows ?? []).map(o => [o.id as string, o]))
  return {
    token: auction.token,
    title: auction.title,
    currency: auction.currency,
    startPrice: auction.start_price,
    endsAt: auction.ends_at,
    createdAt: auction.created_at,
    state: result.state,
    hasReserve: auction.reserve_price !== null,
    reserveMet: result.reserveMet,
    passwordProtected: !!auction.password_hash,
    nextBid: minNextBid(auction, bids),
    seller: person(auction.user_id),
    // Dans l'ordre choisi par le vendeur ; un objet supprimé depuis disparaît du lot.
    lots: auction.object_ids.flatMap(id => {
      const o = byId.get(id)
      if (!o) return []
      return [{
        id,
        title: o.title as string,
        description: (o.description as string | null) ?? null,
        quantity: (o.quantity as number | null) ?? 1,
        attributes: publicAttributes(o.attributes as Record<string, unknown> | null),
        photos: (imageRows ?? []).filter(i => i.object_id === id).flatMap(i => signed.get(i.storage_path as string) ?? []),
      }]
    }),
    bids: bids.map(b => ({ id: b.id, amount: b.amount, at: b.created_at, who: person(b.bidder_id), mine: b.bidder_id === viewerId })),
    winner: result.winner
      ? { who: person(result.winner.bidder_id), amount: result.winner.amount, mine: result.winner.bidder_id === viewerId }
      : null,
    viewer: isSeller ? 'seller' : viewerId ? 'guest' : 'anonymous',
    reservePrice: isSeller ? auction.reserve_price : null,
  }
}

/** Au plus 30 enchères par heure et par compte : contre les rafales (et les e-mails qu'elles déclenchent). */
export const BIDS_PER_HOUR = 30

export async function bidAllowed(admin: SupabaseClient, bidderId: string, now: number = Date.now()): Promise<boolean> {
  const { count } = await admin.from('auction_bids').select('id', { count: 'exact', head: true })
    .eq('bidder_id', bidderId).gt('created_at', new Date(now - 3_600_000).toISOString())
  return (count ?? 0) < BIDS_PER_HOUR
}

export type CreateError = 'NOT_OWNED' | 'NOT_AVAILABLE' | 'ALREADY_IN_AUCTION' | 'DB'

/** Ouvre une vente sur des objets du compte, et les passe « en vente ». */
export async function createAuction(
  admin: SupabaseClient, userId: string, input: NewAuction,
  /** Empreinte déjà calculée (celle du partage d'où vient la vente) : prime sur input.password. */
  opts: { passwordHash?: string | null } = {},
): Promise<{ ok: true; token: string } | { ok: false; error: CreateError }> {
  const { data: rows } = await admin.from('objects').select('id, status, value_currency, listing_platform').in('id', input.ids).eq('user_id', userId)
  if (!rows || rows.length !== input.ids.length) return { ok: false, error: 'NOT_OWNED' }
  if (rows.some(o => ['sold', 'given', 'lost'].includes(o.status ?? ''))) return { ok: false, error: 'NOT_AVAILABLE' }
  // En vente sur Vinted ou Vestiaire Collective : pas d'enchère en même temps (lib/bridges.ts).
  if (rows.some(o => onOtherPlatform(o))) return { ok: false, error: 'NOT_AVAILABLE' }

  // Un objet ne se vend pas dans deux ventes ouvertes à la fois.
  const { data: running } = await admin.from('auctions').select('id')
    .eq('user_id', userId).is('cancelled_at', null).is('handed_over_at', null)
    .gt('ends_at', new Date().toISOString()).overlaps('object_ids', input.ids).limit(1)
  if (running?.length) return { ok: false, error: 'ALREADY_IN_AUCTION' }

  // Réservé ou en cours de paiement : pas d'enchère par-dessus (lib/saleLock.ts).
  try {
    for (const id of input.ids) if (await isPromised(admin, id)) return { ok: false, error: 'NOT_AVAILABLE' }
  } catch (e) { console.error('createAuction', (e as Error).message); return { ok: false, error: 'DB' } }

  const token = randomBytes(8).toString('hex').slice(0, 12)
  const currency = rows[0]?.value_currency === '$' ? 'USD' : rows[0]?.value_currency === '£' ? 'GBP' : 'EUR'
  const now = new Date()
  const { error } = await admin.from('auctions').insert({
    user_id: userId, token, title: input.title, object_ids: input.ids,
    start_price: input.startPrice, reserve_price: input.reservePrice, currency,
    password_hash: opts.passwordHash !== undefined ? opts.passwordHash : input.password ? hashPassword(input.password) : null,
    ends_at: input.endsAt ?? new Date(now.getTime() + input.days * 86_400_000).toISOString(),
    // Colonne ajoutée par 20261216130000_encheres_cloture.sql : écrite seulement quand elle sert.
    ...(input.endsAt ? { ends_custom: true } : {}),
  })
  if (isSaleLocked(error)) return { ok: false, error: 'NOT_AVAILABLE' }
  if (error) {
    console.error('createAuction', error.message)
    return { ok: false, error: 'DB' }
  }
  await admin.from('objects')
    .update({ status: 'for_sale', listing_platform: 'tiroir_encheres', listed_at: now.toISOString(), sold_at: null, sold_price: null })
    .in('id', input.ids).eq('user_id', userId)
  return { ok: true, token }
}

export type ManageAction = 'cancel' | 'handed_over'

/**
 * Le vendeur retire sa vente (tant qu'il n'y a pas d'offre, ou une fois
 * terminée sans acheteur) ou déclare l'objet remis au gagnant. Les objets
 * suivent : retour à « possédé », ou « vendu » avec le prix obtenu (pour
 * un lot, le prix n'est pas réparti entre les fiches).
 */
export async function manageAuction(
  admin: SupabaseClient, auction: AuctionRecord, action: ManageAction,
): Promise<{ ok: boolean; error?: 'NOT_ALLOWED' | 'DB' }> {
  const bids = (await loadBids(admin, [auction.id])).get(auction.id) ?? []
  const result = outcome(auction, bids)
  const now = new Date().toISOString()

  if (action === 'cancel') {
    if (!((result.state === 'open' && bids.length === 0) || result.state === 'unsold')) return { ok: false, error: 'NOT_ALLOWED' }
    if (result.state === 'open') {
      const { error } = await admin.from('auctions').update({ cancelled_at: now }).eq('id', auction.id)
      if (error) return { ok: false, error: 'DB' }
    }
    // Seulement les fiches encore « en vente » par cette salle : un statut changé depuis est respecté.
    await admin.from('objects').update({ status: 'owned', listing_platform: null, listed_at: null })
      .in('id', auction.object_ids).eq('user_id', auction.user_id).eq('status', 'for_sale').eq('listing_platform', 'tiroir_encheres')
    return { ok: true }
  }

  if (result.state !== 'won' || !result.winner) return { ok: false, error: 'NOT_ALLOWED' }
  const { error } = await admin.from('auctions').update({ handed_over_at: now }).eq('id', auction.id)
  if (error) return { ok: false, error: 'DB' }
  await admin.from('objects')
    .update({ status: 'sold', sold_at: now, sold_price: auction.object_ids.length === 1 ? result.winner.amount : null })
    .in('id', auction.object_ids).eq('user_id', auction.user_id)
  // Remis en main propre : paiement en ligne pas fait fermé, annonce eBay éventuelle retirée.
  await afterGone({ admin, userId: auction.user_id }, auction.object_ids, 'remis en main propre')
  return { ok: true }
}

export type AuctionSummary = {
  token: string
  title: string
  currency: string
  endsAt: string
  state: AuctionState
  bidCount: number
  /** Meilleure offre, ou le prix de départ s'il n'y en a pas. */
  price: number
  hasBids: boolean
  role: 'seller' | 'bidder'
  /** Pour un invité : est-il en tête ? */
  leading: boolean
}

/** Les ventes du compte : celles qu'il a ouvertes, et celles où il a enchéri. Vide si la base n'a pas encore les tables. */
export async function listAuctions(admin: SupabaseClient, userId: string): Promise<{ auctions: AuctionSummary[]; ready: boolean }> {
  const { data: own, error } = await admin.from('auctions').select(COLUMNS).eq('user_id', userId).order('created_at', { ascending: false }).limit(100)
  if (error) return { auctions: [], ready: false }
  const { data: myBids } = await admin.from('auction_bids').select('auction_id').eq('bidder_id', userId).limit(1000)
  const joinedIds = Array.from(new Set((myBids ?? []).map(b => b.auction_id as string)))
  const { data: joined } = joinedIds.length
    ? await admin.from('auctions').select(COLUMNS).in('id', joinedIds).order('ends_at', { ascending: false })
    : { data: [] }

  const all = [...(own ?? []).map(normalize), ...(joined ?? []).map(normalize)]
  const bids = await loadBids(admin, all.map(a => a.id))
  const summary = (a: AuctionRecord, role: 'seller' | 'bidder'): AuctionSummary => {
    const list = bids.get(a.id) ?? []
    const result = outcome(a, list)
    const top = [...list].sort((x, y) => y.amount - x.amount || x.created_at.localeCompare(y.created_at))[0]
    return {
      token: a.token, title: a.title, currency: a.currency, endsAt: a.ends_at, state: result.state,
      bidCount: list.length, price: top?.amount ?? a.start_price, hasBids: list.length > 0, role,
      leading: role === 'bidder' && top?.bidder_id === userId,
    }
  }
  return {
    auctions: [...(own ?? []).map(a => summary(normalize(a), 'seller')), ...(joined ?? []).map(a => summary(normalize(a), 'bidder'))],
    ready: true,
  }
}

// ── Enchères par objet depuis un partage (lib/shareAuctions.ts) ─────────────

type ShareLinkRow = { user_id: string; object_ids: string[] | null; options: Record<string, unknown> | null; expires_at: string | null; is_archived: boolean }

async function loadShareLink(admin: SupabaseClient, shareToken: string): Promise<ShareLinkRow | null> {
  if (!/^[A-Za-z0-9_-]{4,64}$/.test(shareToken)) return null
  const { data } = await admin.from('share_links').select('user_id, object_ids, options, expires_at, is_archived').eq('token', shareToken).maybeSingle()
  const link = data as ShareLinkRow | null
  if (!link || link.is_archived || (link.expires_at && new Date(link.expires_at) < new Date())) return null
  return link
}

/** Empreinte de la clé d'un partage (ses options), ou null s'il est public. */
export function shareKeyOf(options: Record<string, unknown> | null | undefined): string | null {
  const o = options ?? {}
  return o.password_protected === true && typeof o.password_hash === 'string' && o.password_hash ? o.password_hash : null
}

/** Empreinte de la clé du partage, ou null s'il est public. */
function shareHash(link: ShareLinkRow): string | null {
  return shareKeyOf(link.options)
}

/**
 * La clé d'un partage change (passé en public, remis en privé, nouveau mot
 * de passe) : ses enchères en cours la suivent, sinon un partage rendu public
 * montrerait « Enchérir » vers des ventes qui demandent encore l'ancienne clé.
 * Seulement les ventes ouvertes du compte, sur des objets du partage, qui
 * avaient exactement l'ancienne clé du partage (aucune clé s'il était public) :
 * une vente ouverte à part, avec sa propre clé, ne bouge pas.
 * Renvoie le nombre de ventes mises à jour.
 */
export async function syncShareAuctionKey(
  admin: SupabaseClient, userId: string, objectIds: string[], from: string | null, to: string | null,
): Promise<number> {
  if (from === to || !objectIds.length) return 0
  let q = admin.from('auctions').update({ password_hash: to })
    .eq('user_id', userId).is('cancelled_at', null).is('handed_over_at', null)
    .gt('ends_at', new Date().toISOString()).containedBy('object_ids', objectIds)
  q = from === null ? q.is('password_hash', null) : q.eq('password_hash', from)
  const { data, error } = await q.select('id')
  if (error) {
    console.error('syncShareAuctionKey', error.message)
    return 0
  }
  return data?.length ?? 0
}

/** Les ventes ouvertes (non annulées, non remises, pas finies) du compte qui touchent ces objets. */
async function openAuctionsOn(admin: SupabaseClient, userId: string, ids: string[]): Promise<AuctionRecord[]> {
  if (!ids.length) return []
  const { data } = await admin.from('auctions').select(COLUMNS)
    .eq('user_id', userId).is('cancelled_at', null).is('handed_over_at', null)
    .gt('ends_at', new Date().toISOString()).overlaps('object_ids', ids).limit(500)
  return (data ?? []).map(normalize)
}

export type ShareAuctionsResult = { created: number; skipped: { id: string; reason: SkipReason }[]; failed: number }

/**
 * « Tout mettre aux enchères » : une vente par objet du partage, avec la même
 * fin et la même clé que le partage. Réservé au propriétaire du partage.
 */
export async function createShareAuctions(
  admin: SupabaseClient, userId: string, shareToken: string, input: BulkAuctionInput,
): Promise<{ ok: true; result: ShareAuctionsResult } | { ok: false; error: 'NOT_FOUND' | 'EMPTY' }> {
  const link = await loadShareLink(admin, shareToken)
  if (!link || link.user_id !== userId) return { ok: false, error: 'NOT_FOUND' }
  const ids = Array.isArray(link.object_ids) ? link.object_ids : []
  if (!ids.length) return { ok: false, error: 'EMPTY' }
  const { data: objects } = await admin.from('objects')
    .select('id, title, status, quantity, sale_price, sale_price_lot, listing_platform').in('id', ids).eq('user_id', userId)
  const running = new Set((await openAuctionsOn(admin, userId, ids)).flatMap(a => a.object_ids))
  const plan = planShareAuctions((objects ?? []) as AuctionableObject[], running, input)
  const passwordHash = shareHash(link)
  let created = 0
  let failed = 0
  for (const p of plan.create) {
    const r = await createAuction(admin, userId, {
      ids: [p.id], title: p.title, startPrice: p.startPrice, reservePrice: p.reservePrice,
      days: input.days, endsAt: input.endsAt, password: null,
    }, { passwordHash })
    if (r.ok) created++
    else if (r.error === 'ALREADY_IN_AUCTION') plan.skipped.push({ id: p.id, reason: 'running' })
    else failed++
  }
  return { ok: true, result: { created, skipped: plan.skipped, failed } }
}

/** Pour la page du partage : l'enchère en cours de chaque objet, ce qu'il faut battre et quand elle finit. */
export async function shareAuctionBadges(admin: SupabaseClient, userId: string, ids: string[]): Promise<Record<string, ShareAuctionBadge>> {
  if (!ids.length) return {}
  // Les ventes en cours, et celles finies depuis peu, pas encore remises : une veste adjugée
  // (même avant l'heure) se montre « Adjugée », sans « Enchérir » ni « Faire une offre ».
  const since = new Date(Date.now() - SOLD_BADGE_DAYS * 86400_000).toISOString()
  const { data } = await admin.from('auctions').select(COLUMNS)
    .eq('user_id', userId).is('cancelled_at', null).is('handed_over_at', null)
    .gt('ends_at', since).overlaps('object_ids', ids).limit(500)
  const auctions = (data ?? []).map(normalize)
  if (!auctions.length) return {}
  const bids = await loadBids(admin, auctions.map(a => a.id))
  const out: Record<string, ShareAuctionBadge> = {}
  // Les ventes finies d'abord : une vente en cours sur le même objet passe devant.
  for (const a of [...auctions].sort((x, y) => x.ends_at.localeCompare(y.ends_at))) {
    const list = bids.get(a.id) ?? []
    const result = outcome(a, list)
    if (result.state !== 'open' && result.state !== 'won') continue
    const top = list.reduce((m, b) => Math.max(m, b.amount), 0)
    const badge: ShareAuctionBadge = {
      token: a.token, price: result.winner?.amount ?? (top || a.start_price), currency: a.currency, bids: list.length, endsAt: a.ends_at,
      ...(result.state === 'won' ? { sold: true } : {}),
    }
    for (const id of a.object_ids) if (ids.includes(id)) out[id] = badge
  }
  return out
}

/** Combien de jours une vente adjugée, pas encore remise, reste montrée « Adjugée » sur le partage. */
const SOLD_BADGE_DAYS = 30

/**
 * Le visiteur qui a ouvert le partage avec sa clé entre dans la vente sans la
 * retaper : seulement si la vente est au propriétaire du partage, porte sur des
 * objets du partage et a la même clé (la même empreinte). Renvoie la vente, ou
 * null (le visiteur passe alors par la page de la vente et sa clé).
 */
export async function auctionFromShare(
  admin: SupabaseClient, shareToken: string, auctionToken: string, shareUnlocked: (key: string) => boolean,
): Promise<AuctionRecord | null> {
  const [link, auction] = await Promise.all([loadShareLink(admin, shareToken), loadAuctionByToken(admin, auctionToken)])
  if (!link || !auction || auction.user_id !== link.user_id) return null
  const ids = new Set(Array.isArray(link.object_ids) ? link.object_ids : [])
  if (!auction.object_ids.every(id => ids.has(id))) return null
  const hash = shareHash(link)
  if (hash === null) return auction.password_hash === null ? auction : null
  if (auction.password_hash !== hash || !shareUnlocked(hash)) return null
  return auction
}
