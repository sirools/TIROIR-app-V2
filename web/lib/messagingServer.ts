// Côté serveur de la messagerie. Les tables threads, thread_participants
// et thread_messages n'ont aucune politique RLS : tout passe par ici, avec
// la clé service, après que la route ou la page a établi QUI regarde
// (session vérifiée, ou lien signé d'un invité). Chaque lecture et chaque
// écriture commence par viewerParticipant() : sans place dans le fil, rien.
//
// Ce qui part vers le navigateur : des pseudos, le titre et la photo de la
// vente, les textes des messages. Dans un e-mail : un pseudo, le titre de
// la vente, un lien — jamais le texte d'un message. Jamais une adresse,
// nulle part. En base : messages et adresses d'invités chiffrés
// (lib/messagingCrypto.ts).
import type { IncomingMessage } from 'node:http'
import type { SupabaseClient } from '@supabase/supabase-js'
import { COPIES, fill, intlLocale } from '../locales'
import { accountLocale } from './accountLocale'
import { localePrefix, type Locale } from './localeRouting'
import {
  everyoneCleared, excerpt, listingKey, offerKey, pseudoKey, rateAllowed, unreadCount, viewerParticipant, visibleTo,
  type MessageRow, type ParticipantRow, type Viewer,
} from './messaging'
import {
  decryptBody, decryptEmail, emailHash, encryptBody, encryptEmail, guestCookieName, guestToken, ipHash, readGuestToken,
  type GuestPass,
} from './messagingCrypto'
import {
  renderNewLink, renderNewMessage, renderNewOffer, renderOfferAnswer, renderOfferCopy, renderVerify, renderVerifyOffer, type OfferAnswerKind,
} from './messagingEmails'
import { listingRefs, loadCards, withoutListings, type ListingCard } from './messageListings'
import { afterGone, isSaleLocked } from './saleLock'
import { buildSaleSheet, type SaleInput } from './saleSheet'
import { firstNameOf } from './suggestions'
import { loadAuthors } from './shareSuggestions'
import { sendEmail } from './ululeServer'

const FROM = 'Tiroir <hello@tiroir.app>'
const REPORT_TO = 'hello@tiroir.app'
const PARTICIPANT_COLUMNS =
  'id, thread_id, role, user_id, guest_name, guest_email, guest_verified_at, guest_link_epoch, locale, last_read_at, cleared_at'
const MESSAGE_COLUMNS = 'id, thread_id, author_id, body, delivered_at, created_at'

export type ThreadRow = {
  id: string
  kind: 'annonce' | 'direct'
  auction_id: string | null
  /** Fil d'offre sur la fiche de vente d'un objet (migration 20261216100000_offres_vente.sql) ; absent avant elle. */
  object_id?: string | null
  share_token?: string | null
  last_message_at: string
  reported_at: string | null
}
/**
 * Les fils sont lus en entier (`*`) : les colonnes object_id et share_token
 * n'existent qu'après la migration des offres, et une liste explicite ferait
 * échouer toute la messagerie sur une base qui ne l'a pas encore.
 */
const THREAD_COLUMNS = '*'
type StoredMessage = MessageRow & { body: string }

// ── Requête ────────────────────────────────────────────────────────

/** Adresse du site telle que le visiteur l'a ouverte : les liens des e-mails y ramènent. */
export function originOf(req: IncomingMessage): string {
  const host = String(req.headers.host ?? 'tiroir.app')
  return `${isLocalHost(host) ? 'http' : 'https'}://${host}`
}

/** Poste local ou réseau privé (la préprod du NAS, http://192.168.…) : servi en http. */
export function isLocalHost(host: string): boolean {
  return /^(localhost|127\.|\[::1\]|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)
}

export function clientIp(req: IncomingMessage): string | null {
  return String(req.headers['x-forwarded-for'] ?? '').split(',')[0]?.trim() || req.socket?.remoteAddress || null
}

function cookieFrom(header: string | undefined, name: string): string | null {
  for (const part of (header ?? '').split(';')) {
    const [k, ...rest] = part.split('=')
    if (k?.trim() === name) return decodeURIComponent(rest.join('=').trim())
  }
  return null
}

/** L'invité que le cookie de ce fil désigne (lien signé posé à l'ouverture), ou null. */
export function guestFromCookie(req: IncomingMessage, threadId: string): GuestPass | null {
  return readGuestToken(threadId, cookieFrom(req.headers.cookie, guestCookieName(threadId)))
}

// ── État de la base ────────────────────────────────────────────────

/**
 * Ce que le code lit et écrit : sans l'une de ces tables ou colonnes, la
 * vente ne propose pas « Contacter le vendeur » (un bouton qui échoue
 * serait pire qu'un bouton absent).
 */
export const MESSAGING_SCHEMA: Record<string, string> = {
  threads: 'id',
  thread_participants: 'id, guest_email_hash, guest_link_epoch, cleared_at',
  thread_messages: 'id',
  profiles: 'pseudo, pseudo_key',
}
/** Ce que les offres ajoutent (fiche de vente) : sans cela, « Faire une offre » reste un aperçu. */
export const OFFERS_SCHEMA: Record<string, string> = {
  threads: 'object_id, share_token',
  sale_offers: 'id, thread_id, object_id, author_role, amount, currency, status, delivered_at, notified_at',
}

/** Ancien nom, gardé pour les tests. */
export const MESSAGING_TABLES = Object.keys(MESSAGING_SCHEMA)

export async function messagingReady(admin: SupabaseClient): Promise<boolean> {
  // Une vraie lecture, pas une requête HEAD : pour une table absente, le
  // client Supabase transforme la réponse 404 d'un HEAD en succès sans
  // erreur, et le contrôle répondait « prête » sur une base vide.
  const checks = await Promise.all(Object.entries(MESSAGING_SCHEMA).map(([table, columns]) => admin.from(table).select(columns).limit(1)))
  return checks.every(c => !c.error)
}

/** La messagerie, et les offres par-dessus : la fiche de vente peut envoyer une vraie offre. */
export async function offersReady(admin: SupabaseClient): Promise<boolean> {
  if (!(await messagingReady(admin))) return false
  const checks = await Promise.all(Object.entries(OFFERS_SCHEMA).map(([table, columns]) => admin.from(table).select(columns).limit(1)))
  return checks.every(c => !c.error)
}

/** Trace d'un échec de la base, avec l'étape : c'est ce qu'on lit dans les journaux de Vercel. */
function dbFailure(step: string, error?: { message?: string } | null): { ok: false; error: 'DB' } {
  console.error(`[messagerie] ${step}`, error?.message ?? '(aucune ligne)')
  return { ok: false, error: 'DB' }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function loadThread(admin: SupabaseClient, threadId: string): Promise<{ thread: ThreadRow; participants: ParticipantRow[] } | null> {
  if (!UUID.test(threadId)) return null
  const [{ data: thread }, { data: participants }] = await Promise.all([
    admin.from('threads').select(THREAD_COLUMNS).eq('id', threadId).maybeSingle(),
    admin.from('thread_participants').select(PARTICIPANT_COLUMNS).eq('thread_id', threadId),
  ])
  if (!thread) return null
  return { thread: thread as ThreadRow, participants: (participants ?? []) as ParticipantRow[] }
}

// ── Pseudos ────────────────────────────────────────────────────────

export type Person = { name: string; avatarUrl: string | null }

/**
 * Le nom sous lequel chaque compte apparaît dans la messagerie : son
 * pseudo, ou à défaut le prénom de son profil (comptes qui n'ont pas
 * encore choisi de pseudo).
 */
export async function messagingNames(admin: SupabaseClient, userIds: string[]): Promise<Map<string, string>> {
  const ids = Array.from(new Set(userIds.filter(Boolean)))
  const out = new Map<string, string>()
  if (!ids.length) return out
  const { data } = await admin.from('profiles').select('id, pseudo, display_name').in('id', ids)
  for (const p of (data ?? []) as { id: string; pseudo: string | null; display_name: string | null }[]) {
    out.set(p.id, p.pseudo || firstNameOf(p.display_name))
  }
  return out
}

/** Le pseudo choisi par ce compte, ou null s'il n'en a pas encore. */
export async function pseudoOf(admin: SupabaseClient, userId: string): Promise<string | null> {
  const { data } = await admin.from('profiles').select('pseudo').eq('id', userId).maybeSingle()
  return (data?.pseudo as string | null | undefined) ?? null
}

export type PseudoResult = { ok: true } | { ok: false; error: 'PSEUDO_TAKEN' | 'DB' }

/** Enregistre le pseudo d'un compte. L'unicité (sans tenir compte de la casse) est garantie par la base, sur pseudo_key. */
export async function setPseudo(admin: SupabaseClient, userId: string, pseudo: string): Promise<PseudoResult> {
  const { error } = await admin.from('profiles').update({ pseudo, pseudo_key: pseudoKey(pseudo) }).eq('id', userId)
  if (!error) return { ok: true }
  if (error.code === '23505' || /duplicate|unique/i.test(error.message)) return { ok: false, error: 'PSEUDO_TAKEN' }
  return dbFailure('pseudo', error)
}

async function loadPeople(admin: SupabaseClient, participants: ParticipantRow[]): Promise<Map<string, Person>> {
  const userIds = participants.flatMap(p => (p.user_id ? [p.user_id] : []))
  const [names, authors] = await Promise.all([messagingNames(admin, userIds), loadAuthors(admin, userIds)])
  return new Map(participants.map(p => [p.id, {
    name: p.user_id ? names.get(p.user_id) ?? '' : p.guest_name ?? '',
    avatarUrl: p.user_id ? authors.get(p.user_id)?.avatarUrl ?? null : null,
  }]))
}

// ── La vente rappelée en tête d'un fil ─────────────────────────────

export type ListingSummary = {
  /** Page de la vente : l'enchère (/ventes/<jeton>) ou la fiche de vente du partage. */
  href: string
  title: string
  photo: string | null
  /** Meilleure offre ou prix de départ d'une enchère ; prix indicatif d'une fiche (nul si le partage masque les prix). */
  price: number | null
  currency: string
}

export async function signedFirstPhotos(admin: SupabaseClient, objectIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  const ids = Array.from(new Set(objectIds.filter(Boolean)))
  if (!ids.length) return out
  const { data: images } = await admin.from('object_images').select('object_id, storage_path').in('object_id', ids).order('position')
  const pathByObject = new Map<string, string>()
  for (const i of images ?? []) if (!pathByObject.has(i.object_id)) pathByObject.set(i.object_id, i.storage_path)
  if (!pathByObject.size) return out
  const { data } = await admin.storage.from('object-images').createSignedUrls(Array.from(pathByObject.values()), 3600)
  const signed = new Map<string, string>()
  for (const s of data ?? []) if (s.path && s.signedUrl) signed.set(s.path, s.signedUrl)
  for (const [objectId, path] of Array.from(pathByObject.entries())) {
    const url = signed.get(path)
    if (url) out.set(objectId, url)
  }
  return out
}

/** Clé d'un fil dans la table des ventes rappelées : l'enchère, ou l'objet de la fiche. */
const listingId = (t: Pick<ThreadRow, 'auction_id' | 'object_id'>): string | null =>
  t.auction_id ? `a:${t.auction_id}` : t.object_id ? `o:${t.object_id}` : null

async function loadListings(admin: SupabaseClient, threads: ThreadRow[]): Promise<Map<string, ListingSummary>> {
  const out = new Map<string, ListingSummary>()
  const auctionIds = Array.from(new Set(threads.flatMap(t => (t.auction_id ? [t.auction_id] : []))))
  const objectThreads = threads.filter(t => !t.auction_id && t.object_id)
  const objectIds = Array.from(new Set(objectThreads.map(t => t.object_id as string)))
  const shareTokens = Array.from(new Set(objectThreads.flatMap(t => (t.share_token ? [t.share_token] : []))))

  const [{ data: auctions }, { data: bids }, { data: objects }, { data: links }] = await Promise.all([
    auctionIds.length
      ? admin.from('auctions').select('id, user_id, token, title, object_ids, start_price, currency').in('id', auctionIds)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    auctionIds.length
      ? admin.from('auction_bids').select('auction_id, amount').in('auction_id', auctionIds).limit(2000)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    objectIds.length
      ? admin.from('objects').select('id, title, status, quantity, created_at, sale_price, sale_price_lot, user_value, market_value, value_currency').in('id', objectIds)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    shareTokens.length
      ? admin.from('share_links').select('token, options').in('token', shareTokens)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
  ])
  const firstObject = new Map<string, string>((auctions ?? []).map(a => [a.id as string, (a.object_ids as string[])[0]] as [string, string]))
  const photos = await signedFirstPhotos(admin, [...Array.from(firstObject.values()), ...objectIds])

  for (const a of auctions ?? []) {
    const top = Math.max(0, ...(bids ?? []).filter(b => b.auction_id === a.id).map(b => Number(b.amount)))
    out.set(`a:${a.id as string}`, {
      href: `/ventes/${a.token as string}`, title: a.title as string, currency: a.currency as string,
      price: top || Number(a.start_price), photo: photos.get(firstObject.get(a.id as string) ?? '') ?? null,
    })
  }
  const byObject = new Map<string, Record<string, unknown>>((objects ?? []).map(o => [o.id as string, o as Record<string, unknown>] as [string, Record<string, unknown>]))
  const valuesShown = new Map<string, boolean>((links ?? []).map(l => [
    l.token as string, (l.options as { fields?: { values?: boolean } } | null)?.fields?.values !== false,
  ] as [string, boolean]))
  for (const t of objectThreads) {
    const o = byObject.get(t.object_id as string)
    if (!o) continue
    const sheet = buildSaleSheet({
      ...(o as unknown as SaleInput), description: null, attributes: null, purchase_date: null, value_sources: null,
    }, '')
    const shown = t.share_token ? valuesShown.get(t.share_token) ?? false : false
    out.set(`o:${o.id as string}`, {
      href: t.share_token ? `/s/${t.share_token}/${o.id as string}/vente` : '/mes-collections',
      title: o.title as string, currency: sheet.currency,
      price: shown ? sheet.askingPrice : null, photo: photos.get(o.id as string) ?? null,
    })
  }
  return out
}

// ── Limitation de débit ────────────────────────────────────────────

async function sendAllowed(
  admin: SupabaseClient, kind: 'guest' | 'member', who: { userId: string } | { emailHash: string } | { participantId: string }, ip: string | null,
): Promise<boolean> {
  const since = new Date(Date.now() - 3600_000).toISOString()
  let authorIds: string[]
  if ('participantId' in who) authorIds = [who.participantId]
  else {
    const query = admin.from('thread_participants').select('id').limit(500)
    const { data } = 'userId' in who ? await query.eq('user_id', who.userId) : await query.eq('guest_email_hash', who.emailHash)
    authorIds = (data ?? []).map(p => p.id as string)
  }
  const hash = ipHash(ip)
  const [byAuthor, byIp] = await Promise.all([
    authorIds.length
      ? admin.from('thread_messages').select('id', { count: 'exact', head: true }).in('author_id', authorIds).gt('created_at', since)
      : Promise.resolve({ count: 0 }),
    hash
      ? admin.from('thread_messages').select('id', { count: 'exact', head: true }).eq('ip_hash', hash).gt('created_at', since)
      : Promise.resolve({ count: 0 }),
  ])
  return rateAllowed(kind, { byAuthor: byAuthor.count ?? 0, byIp: byIp.count ?? 0 })
}

// ── E-mails ────────────────────────────────────────────────────────

const threadPath = (locale: Locale, threadId: string) => `${localePrefix(locale)}/messages/${threadId}`

/** Lien vers le fil ; pour un invité, il porte sa place, signée, de l'époque en cours. */
export function threadLink(origin: string, locale: Locale, threadId: string, p: Pick<ParticipantRow, 'id' | 'user_id' | 'guest_link_epoch'>): string {
  const path = `${origin}${threadPath(locale, threadId)}`
  return p.user_id ? path : `${path}?k=${encodeURIComponent(guestToken(threadId, p.id, p.guest_link_epoch ?? 0))}`
}

/** Adresse et langue d'un participant. L'adresse ne sort jamais de ce fichier. */
export async function contactOf(admin: SupabaseClient, p: Pick<ParticipantRow, 'user_id' | 'guest_email' | 'locale'>): Promise<{ email: string; locale: Locale } | null> {
  if (!p.user_id) {
    const email = decryptEmail(p.guest_email)
    return email ? { email, locale: accountLocale(p.locale) ?? 'fr' } : null
  }
  const { data } = await admin.auth.admin.getUserById(p.user_id)
  const email = data?.user?.email
  return email ? { email, locale: accountLocale(data.user?.user_metadata?.locale) ?? accountLocale(p.locale) ?? 'fr' } : null
}

async function threadTitle(admin: SupabaseClient, thread: ThreadRow): Promise<string> {
  if (thread.auction_id) {
    const { data } = await admin.from('auctions').select('title').eq('id', thread.auction_id).maybeSingle()
    return (data?.title as string | undefined) ?? 'Tiroir'
  }
  if (thread.object_id) {
    const { data } = await admin.from('objects').select('title').eq('id', thread.object_id).maybeSingle()
    return (data?.title as string | undefined) ?? 'Tiroir'
  }
  return 'Tiroir'
}

/** Un montant au format de la langue du destinataire : « 2 400 € », « €2,400 ». */
export function formatAmount(locale: Locale, amount: number, currency: string): string {
  return amount.toLocaleString(intlLocale(locale), { style: 'currency', currency, maximumFractionDigits: amount % 1 ? 2 : 0 })
}

/** Une offre à annoncer dans l'e-mail des autres participants, à la place du « nouveau message ». */
type OfferNotice = { amount: number; currency: string }

/**
 * Prévient les autres participants : pseudo de l'auteur, vente, lien vers
 * le fil — et le montant si c'est une offre. Jamais le texte. Rend faux si
 * un e-mail n'est pas parti (quota Resend…) : l'échec est journalisé, et
 * l'offre le garde (notified_at nul) pour le signaler dans le fil.
 */
async function notifyOthers(
  admin: SupabaseClient, origin: string, thread: ThreadRow, participants: ParticipantRow[], author: ParticipantRow, offer?: OfferNotice,
): Promise<boolean> {
  const [people, title] = await Promise.all([loadPeople(admin, participants), threadTitle(admin, thread)])
  const from = people.get(author.id)?.name || '—'
  const results = await Promise.all(participants.filter(p => p.id !== author.id).map(async p => {
    const contact = await contactOf(admin, p)
    if (!contact) return false
    const copy = COPIES[contact.locale].messages.email
    const link = threadLink(origin, contact.locale, thread.id, p)
    const result = await sendEmail({
      to: contact.email, from: FROM,
      email: offer
        ? renderNewOffer(copy, contact.locale, { from, title, link, personal: p.user_id === null, amount: formatAmount(contact.locale, offer.amount, offer.currency) })
        : renderNewMessage(copy, contact.locale, { from, title, link, personal: p.user_id === null }),
    })
    if (!result.ok) console.error(`[messagerie] ${offer ? 'offre' : 'notification'} non envoyée (fil ${thread.id})`, result.error)
    return result.ok
  }))
  return results.every(Boolean)
}

// ── Écrire ─────────────────────────────────────────────────────────

async function insertMessage(
  admin: SupabaseClient, thread: ThreadRow, author: ParticipantRow, text: string, ip: string | null, delivered: boolean,
): Promise<boolean> {
  const now = new Date().toISOString()
  const { error } = await admin.from('thread_messages').insert({
    thread_id: thread.id, author_id: author.id, body: encryptBody(thread.id, text),
    delivered_at: delivered ? now : null, ip_hash: ipHash(ip),
  })
  if (error) {
    dbFailure('message', error)
    return false
  }
  if (delivered) {
    await Promise.all([
      admin.from('threads').update({ last_message_at: now }).eq('id', thread.id),
      // Écrire, c'est avoir lu ce qui précède.
      admin.from('thread_participants').update({ last_read_at: now }).eq('id', author.id),
    ])
  }
  return true
}

export type ContactError = 'OWN_LISTING' | 'RATE_LIMITED' | 'PSEUDO_REQUIRED' | 'PSEUDO_TAKEN' | 'EMAIL_FAILED' | 'DB'
export type ContactResult =
  | {
    ok: true
    threadId: string
    /** Sans compte : le message attend la confirmation de l'adresse. */
    pending: boolean
    /** Le vendeur a été prévenu par e-mail (faux si l'envoi a échoué ; toujours faux tant que `pending`). */
    notified: boolean
  }
  | { ok: false; error: ContactError }

/** Ce dont parle le fil : une enchère, ou un objet présenté sur la fiche de vente d'un partage. */
export type ListingRef =
  | { kind: 'auction'; id: string; sellerId: string; title: string }
  | { kind: 'object'; id: string; sellerId: string; title: string; shareToken: string }

/**
 * « Contacter le vendeur » : crée le fil de cette vente pour cet acheteur,
 * ou rouvre celui qui existe (unicité : threads.dedupe_key), et y pose le
 * message. Avec un compte, il est remis aussitôt — un compte sans pseudo
 * doit en choisir un (`pseudo`), enregistré dans son profil. Sans compte,
 * le message attend que l'invité ouvre le lien reçu par e-mail — à chaque
 * fois : n'importe qui peut saisir l'adresse d'un autre dans le formulaire.
 *
 * Avec `offer` (fiche de vente d'un objet) : le montant est enregistré à
 * côté du message (sale_offers), le vendeur reçoit un e-mail d'offre et
 * l'acheteur connecté une copie ; un invité reçoit l'e-mail de confirmation,
 * qui lui sert de copie.
 */
export async function contactSeller(admin: SupabaseClient, input: {
  /** Ancienne forme : une enchère. */
  auction?: { id: string; user_id: string; title: string }
  listing?: ListingRef
  buyer: { userId: string; pseudo?: string | null } | { name: string; email: string }
  text: string
  offer?: OfferNotice
  locale: Locale
  ip: string | null
  origin: string
}): Promise<ContactResult> {
  const { buyer, text, locale, ip, origin } = input
  const listing: ListingRef = input.listing
    ?? { kind: 'auction', id: input.auction!.id, sellerId: input.auction!.user_id, title: input.auction!.title }
  const offer = listing.kind === 'object' ? input.offer : undefined
  const isMember = 'userId' in buyer
  if (isMember && buyer.userId === listing.sellerId) return { ok: false, error: 'OWN_LISTING' }
  const hash = isMember ? null : emailHash(buyer.email)
  if (!(await sendAllowed(admin, isMember ? 'member' : 'guest', isMember ? { userId: buyer.userId } : { emailHash: hash! }, ip))) {
    return { ok: false, error: 'RATE_LIMITED' }
  }
  if (isMember && !(await pseudoOf(admin, buyer.userId))) {
    if (!buyer.pseudo) return { ok: false, error: 'PSEUDO_REQUIRED' }
    const saved = await setPseudo(admin, buyer.userId, buyer.pseudo)
    if (!saved.ok) return saved
  }

  const who = isMember ? { userId: buyer.userId } : { emailHash: hash! }
  const key = listing.kind === 'auction' ? listingKey(listing.id, who) : offerKey(listing.id, who)
  const fresh = listing.kind === 'auction'
    ? { kind: 'annonce', auction_id: listing.id, dedupe_key: key }
    : { kind: 'annonce', object_id: listing.id, share_token: listing.shareToken, dedupe_key: key }
  // La contrainte d'unicité tranche si deux envois arrivent ensemble : le second retrouve le fil du premier.
  const created = await admin.from('threads').upsert(fresh, { onConflict: 'dedupe_key', ignoreDuplicates: true })
  if (created.error) return dbFailure('création du fil', created.error)
  const { data: row, error: rowError } = await admin.from('threads').select('id').eq('dedupe_key', key).maybeSingle()
  if (!row) return dbFailure('lecture du fil', rowError)
  const loaded = await loadThread(admin, row.id as string)
  if (!loaded) return dbFailure('chargement du fil')
  const { thread } = loaded
  let participants = loaded.participants

  if (!participants.some(p => p.role === 'seller')) {
    const added = await admin.from('thread_participants').upsert(
      { thread_id: thread.id, role: 'seller', user_id: listing.sellerId },
      { onConflict: 'thread_id,user_id', ignoreDuplicates: true },
    )
    if (added.error) return dbFailure('participant vendeur', added.error)
  }
  let me = participants.find(p => p.role === 'buyer') ?? null
  if (!me) {
    const { data, error } = await admin.from('thread_participants').insert(
      isMember
        ? { thread_id: thread.id, role: 'buyer', user_id: buyer.userId, locale }
        : {
          thread_id: thread.id, role: 'buyer', locale,
          guest_name: buyer.name, guest_email: encryptEmail(buyer.email), guest_email_hash: hash,
        },
    ).select(PARTICIPANT_COLUMNS).single()
    if (error || !data) return dbFailure('participant acheteur', error)
    me = data as ParticipantRow
  }
  participants = (await loadThread(admin, thread.id))?.participants ?? participants

  if (!(await insertMessage(admin, thread, me, text, ip, isMember))) return { ok: false, error: 'DB' }

  let offerId: string | null = null
  if (offer) {
    const now = new Date().toISOString()
    // Une nouvelle offre remplace celles encore ouvertes dans ce fil.
    await admin.from('sale_offers').update({ status: 'closed', answered_at: now }).eq('thread_id', thread.id).eq('status', 'open')
    const { data, error } = await admin.from('sale_offers').insert({
      thread_id: thread.id, object_id: listing.id, author_role: 'buyer',
      amount: offer.amount, currency: offer.currency, delivered_at: isMember ? now : null,
    }).select('id').single()
    if (error || !data) return dbFailure('offre', error)
    offerId = data.id as string
  }

  const people = await loadPeople(admin, participants)
  const seller = participants.find(p => p.role === 'seller')
  const sellerName = (seller && people.get(seller.id)?.name) || '—'

  if (isMember) {
    const notified = await notifyOthers(admin, origin, thread, participants, me, offer)
    if (offer && offerId) {
      if (notified) await admin.from('sale_offers').update({ notified_at: new Date().toISOString() }).eq('id', offerId)
      // La copie de l'acheteur : utile, pas indispensable. Un échec est journalisé, l'offre est partie.
      const contact = await contactOf(admin, me)
      if (contact) {
        const copy = await sendEmail({
          to: contact.email, from: FROM,
          email: renderOfferCopy(COPIES[contact.locale].messages.email, contact.locale, {
            seller: sellerName, title: listing.title, amount: formatAmount(contact.locale, offer.amount, offer.currency),
            link: threadLink(origin, contact.locale, thread.id, me),
          }),
        })
        if (!copy.ok) console.error(`[messagerie] copie d'offre non envoyée (fil ${thread.id})`, copy.error)
      }
    }
    return { ok: true, threadId: thread.id, pending: false, notified }
  }

  // Invité : rien n'est remis au vendeur avant qu'il ouvre ce lien.
  const link = threadLink(origin, locale, thread.id, me)
  const copy = COPIES[locale].messages.email
  const name = me.guest_name ?? buyer.name
  const sent = await sendEmail({
    to: buyer.email, from: FROM,
    email: offer
      ? renderVerifyOffer(copy, locale, { name, seller: sellerName, title: listing.title, amount: formatAmount(locale, offer.amount, offer.currency), link })
      : renderVerify(copy, locale, { name, seller: sellerName, title: listing.title, link }),
  })
  if (!sent.ok) {
    console.error(`[messagerie] vérification non envoyée (fil ${thread.id})`, sent.error)
    return { ok: false, error: 'EMAIL_FAILED' }
  }
  return { ok: true, threadId: thread.id, pending: true, notified: false }
}

/** Adresse et langue d'un compte (enchères : vendeur, enchérisseurs). Ne sort jamais du serveur. */
export function memberContact(admin: SupabaseClient, userId: string): Promise<{ email: string; locale: Locale } | null> {
  return contactOf(admin, { user_id: userId, guest_email: null, locale: null })
}

/**
 * Fin d'enchère : ouvre (ou rouvre) la conversation entre le gagnant et le
 * vendeur, et y pose un message automatique du vendeur, dans la langue du
 * gagnant (« ton enchère l'emporte, convenons de la remise »). Pas d'e-mail
 * ici : la clôture envoie les siens (lib/auctionClose.ts).
 */
export async function openWinnerThread(admin: SupabaseClient, input: {
  auction: { id: string; user_id: string }
  winnerId: string
  text: (locale: Locale) => string
}): Promise<{ ok: true; threadId: string; seller: ParticipantRow; buyer: ParticipantRow } | { ok: false; error: 'DB' }> {
  return openBuyerThread(admin, {
    thread: { auction_id: input.auction.id }, key: listingKey(input.auction.id, { userId: input.winnerId }),
    sellerId: input.auction.user_id, buyerId: input.winnerId, text: input.text,
  })
}

/**
 * Achat au prix affiché et payé en ligne : vendeur et acheteur mis en
 * relation dans le fil de la fiche de vente de l'objet (le même que celui
 * d'une offre de cet acheteur), avec un message du vendeur.
 */
export async function openPurchaseThread(admin: SupabaseClient, input: {
  objectId: string; sellerId: string; buyerId: string; text: (locale: Locale) => string
}): Promise<{ ok: true; threadId: string } | { ok: false; error: 'DB' }> {
  return openBuyerThread(admin, {
    thread: { object_id: input.objectId }, key: offerKey(input.objectId, { userId: input.buyerId }),
    sellerId: input.sellerId, buyerId: input.buyerId, text: input.text,
  })
}

async function openBuyerThread(admin: SupabaseClient, input: {
  thread: { auction_id: string } | { object_id: string }
  key: string
  sellerId: string
  buyerId: string
  text: (locale: Locale) => string
}): Promise<{ ok: true; threadId: string; seller: ParticipantRow; buyer: ParticipantRow } | { ok: false; error: 'DB' }> {
  const auction = { user_id: input.sellerId }
  const winnerId = input.buyerId
  const key = input.key
  const created = await admin.from('threads').upsert({ kind: 'annonce', ...input.thread, dedupe_key: key }, { onConflict: 'dedupe_key', ignoreDuplicates: true })
  if (created.error) return dbFailure('fil du gagnant', created.error)
  const { data: row, error } = await admin.from('threads').select('id').eq('dedupe_key', key).maybeSingle()
  if (!row) return dbFailure('lecture du fil du gagnant', error)
  const winnerLocale = (await memberContact(admin, winnerId))?.locale ?? 'fr'
  for (const p of [{ role: 'seller', user_id: auction.user_id }, { role: 'buyer', user_id: winnerId, locale: winnerLocale }]) {
    const added = await admin.from('thread_participants').upsert({ thread_id: row.id, ...p }, { onConflict: 'thread_id,user_id', ignoreDuplicates: true })
    if (added.error) return dbFailure('participants du fil du gagnant', added.error)
  }
  const loaded = await loadThread(admin, row.id as string)
  const seller = loaded?.participants.find(p => p.role === 'seller')
  const buyer = loaded?.participants.find(p => p.user_id === winnerId)
  if (!loaded || !seller || !buyer) return dbFailure('chargement du fil du gagnant')
  if (!(await insertMessage(admin, loaded.thread, seller, input.text(winnerLocale), null, true))) return { ok: false, error: 'DB' }
  return { ok: true, threadId: loaded.thread.id, seller, buyer }
}

/**
 * L'invité a ouvert son lien : son adresse est confirmée, ses messages en
 * attente sont remis et le vendeur prévenu. Sans effet la deuxième fois
 * (la mise à jour ne prend que les messages encore en attente).
 */
export async function deliverPending(
  admin: SupabaseClient, origin: string, thread: ThreadRow, participants: ParticipantRow[], guest: ParticipantRow,
): Promise<number> {
  const now = new Date().toISOString()
  const { data } = await admin.from('thread_messages')
    .update({ delivered_at: now }).eq('thread_id', thread.id).eq('author_id', guest.id).is('delivered_at', null)
    .select(MESSAGE_COLUMNS)
  const delivered = (data ?? []) as StoredMessage[]
  if (!delivered.length) return 0
  await Promise.all([
    admin.from('threads').update({ last_message_at: now }).eq('id', thread.id),
    admin.from('thread_participants').update({ guest_verified_at: guest.guest_verified_at ?? now, last_read_at: now }).eq('id', guest.id),
  ])
  // L'offre attendait avec le message : elle part avec lui, et l'e-mail au vendeur l'annonce.
  let offer: { id: string; amount: number; currency: string } | null = null
  if (thread.object_id) {
    const { data: offers } = await admin.from('sale_offers')
      .update({ delivered_at: now }).eq('thread_id', thread.id).eq('author_role', guest.role).is('delivered_at', null)
      .select('id, amount, currency, status')
    const open = ((offers ?? []) as { id: string; amount: number | string; currency: string; status: string }[]).find(o => o.status === 'open')
    if (open) offer = { id: open.id, amount: Number(open.amount), currency: open.currency }
  }
  const notified = await notifyOthers(admin, origin, thread, participants, guest, offer ?? undefined)
  if (offer && notified) await admin.from('sale_offers').update({ notified_at: new Date().toISOString() }).eq('id', offer.id)
  return delivered.length
}

// ── Répondre à une offre ───────────────────────────────────────────

export type OfferAnswer = 'accept' | 'decline' | 'counter' | 'sold' | 'release'
export type AnswerError = 'NOT_FOUND' | 'NOT_OPEN' | 'RESERVED' | 'INVALID_AMOUNT' | 'RATE_LIMITED' | 'DB'

/** L'offre acceptée de cet objet, s'il y en a une : l'objet est alors « réservé ». */
export async function reservationOf(admin: SupabaseClient, objectId: string): Promise<{ id: string; thread_id: string; amount: number } | null> {
  const { data, error } = await admin.from('sale_offers').select('id, thread_id, amount').eq('object_id', objectId).eq('status', 'accepted').limit(1)
  if (error || !data?.length) return null
  return { id: data[0].id as string, thread_id: data[0].thread_id as string, amount: Number(data[0].amount) }
}

/** E-mail de réponse à l'autre partie ; rend faux s'il n'est pas parti. */
async function notifyAnswer(
  admin: SupabaseClient, origin: string, thread: ThreadRow, participants: ParticipantRow[], author: ParticipantRow,
  kind: OfferAnswerKind, offer: OfferNotice,
): Promise<boolean> {
  const [people, title] = await Promise.all([loadPeople(admin, participants), threadTitle(admin, thread)])
  const from = people.get(author.id)?.name || '—'
  const results = await Promise.all(participants.filter(p => p.id !== author.id).map(async p => {
    const contact = await contactOf(admin, p)
    if (!contact) return false
    const result = await sendEmail({
      to: contact.email, from: FROM,
      email: renderOfferAnswer(COPIES[contact.locale].messages.email, contact.locale, {
        kind, from, title, amount: formatAmount(contact.locale, offer.amount, offer.currency),
        link: threadLink(origin, contact.locale, thread.id, p), personal: p.user_id === null,
      }),
    })
    if (!result.ok) console.error(`[messagerie] réponse à l'offre non envoyée (fil ${thread.id})`, result.error)
    return result.ok
  }))
  return results.every(Boolean)
}

/**
 * Les autres acheteurs dont l'offre sur cet objet était encore ouverte : un
 * message poli, au nom du vendeur et marqué automatique, dans la langue de
 * chacun ; leur offre est close.
 */
async function closeOtherOffers(admin: SupabaseClient, origin: string, objectId: string, keepThreadId: string, ip: string | null): Promise<void> {
  const { data } = await admin.from('sale_offers').select('id, thread_id').eq('object_id', objectId).eq('status', 'open')
  const rows = ((data ?? []) as { id: string; thread_id: string }[]).filter(o => o.thread_id !== keepThreadId)
  if (!rows.length) return
  const now = new Date().toISOString()
  await admin.from('sale_offers').update({ status: 'closed', answered_at: now }).in('id', rows.map(o => o.id))
  for (const threadId of Array.from(new Set(rows.map(o => o.thread_id)))) {
    const loaded = await loadThread(admin, threadId)
    const seller = loaded?.participants.find(p => p.role === 'seller')
    const buyer = loaded?.participants.find(p => p.role === 'buyer')
    if (!loaded || !seller || !buyer) continue
    const lang = accountLocale(buyer.locale) ?? 'fr'
    const title = await threadTitle(admin, loaded.thread)
    const text = fill(COPIES[lang].messages.thread.reservedAuto, { title })
    if (await insertMessage(admin, loaded.thread, seller, text, ip, true)) {
      await notifyOthers(admin, origin, loaded.thread, loaded.participants, seller)
    }
  }
}

/**
 * Répondre à l'offre de l'autre partie, dans un fil d'offre (fiche de vente) :
 *   accept   l'offre est acceptée, l'objet est réservé (une seule offre
 *            acceptée par objet) ; les autres offres ouvertes sont closes,
 *            avec un message poli ;
 *   decline  refusée ;
 *   counter  contre-proposition d'un autre montant : une nouvelle offre,
 *            de celui qui répond ;
 *   sold     (vendeur, offre acceptée) l'objet passe « vendu » au prix convenu.
 * Chaque réponse laisse une ligne dans le fil et prévient l'autre par e-mail.
 */
export async function answerOffer(admin: SupabaseClient, input: {
  threadId: string; viewer: Viewer; offerId: string; answer: OfferAnswer; amount?: number | null; locale: Locale; ip: string | null; origin: string
}): Promise<{ ok: true; notified: boolean } | { ok: false; error: AnswerError }> {
  const loaded = await loadThread(admin, input.threadId)
  const me = loaded && viewerParticipant(loaded.participants, input.viewer)
  if (!loaded || !me || !loaded.thread.object_id || !UUID.test(input.offerId)) return { ok: false, error: 'NOT_FOUND' }
  const { thread, participants } = loaded
  const objectId = thread.object_id as string
  const { data: row } = await admin.from('sale_offers').select('id, author_role, amount, currency, status, delivered_at')
    .eq('id', input.offerId).eq('thread_id', thread.id).maybeSingle()
  if (!row) return { ok: false, error: 'NOT_FOUND' }
  const offer = { amount: Number(row.amount), currency: row.currency as string }
  const now = new Date().toISOString()
  const t = COPIES[input.locale].messages.thread

  if (input.answer === 'sold') {
    if (me.role !== 'seller' || !me.user_id) return { ok: false, error: 'NOT_FOUND' }
    if (row.status !== 'accepted') return { ok: false, error: 'NOT_OPEN' }
    // Vendu en main propre : le paiement en ligne de cette offre, s'il n'a pas eu lieu, n'a plus lieu d'être.
    await (await import('./market/sales')).dropUnpaidOrder(admin, row.id as string, 'vendu en main propre')
    const { error } = await admin.from('objects').update({ status: 'sold', sold_at: now, sold_price: offer.amount })
      .eq('id', objectId).eq('user_id', me.user_id)
    if (error) return dbFailure('vendu', error)
    // Vendu ici : paiement en cours fermé, annonce eBay éventuelle retirée (pas de double vente).
    await afterGone({ admin, userId: me.user_id }, [objectId], 'vendu en main propre')
    return { ok: true, notified: true }
  }

  // Le vendeur annule une réservation (acheteur injoignable, rendez-vous manqué) : l'objet redevient disponible.
  if (input.answer === 'release') {
    if (me.role !== 'seller' || !me.user_id) return { ok: false, error: 'NOT_FOUND' }
    if (row.status !== 'accepted') return { ok: false, error: 'NOT_OPEN' }
    // Déjà payé en ligne : la réservation ne s'annule plus ici (remboursement par Tiroir).
    const sales = await import('./market/sales')
    if (await sales.offerPaid(admin, row.id as string)) return { ok: false, error: 'NOT_OPEN' }
    await sales.dropUnpaidOrder(admin, row.id as string, 'réservation annulée par le vendeur')
    const { data: freed, error } = await admin.from('sale_offers').update({ status: 'closed', answered_at: now })
      .eq('id', row.id).eq('status', 'accepted').select('id')
    if (error) return dbFailure('annulation de la réservation', error)
    if (!freed?.length) return { ok: false, error: 'NOT_OPEN' }
    if (!(await insertMessage(admin, thread, me, t.lineReleased, input.ip, true))) return { ok: false, error: 'DB' }
    return { ok: true, notified: await notifyAnswer(admin, input.origin, thread, participants, me, 'released', offer) }
  }

  // On répond à l'offre de l'AUTRE, remise et encore ouverte.
  if (row.status !== 'open' || !row.delivered_at || row.author_role === me.role) return { ok: false, error: 'NOT_OPEN' }
  let counter: number | null = null
  if (input.answer === 'counter') {
    counter = input.amount ?? null
    if (!counter || counter <= 0 || counter >= 10_000_000) return { ok: false, error: 'INVALID_AMOUNT' }
  }
  if (!(await sendAllowed(admin, 'member', { participantId: me.id }, input.ip))) return { ok: false, error: 'RATE_LIMITED' }
  if (input.answer === 'accept') {
    const held = await reservationOf(admin, objectId)
    if (held) return { ok: false, error: 'RESERVED' }
  }

  const status = input.answer === 'accept' ? 'accepted' : input.answer === 'decline' ? 'declined' : 'countered'
  // Conditionnel : deux clics simultanés ne répondent pas deux fois à la même offre.
  const { data: changed, error } = await admin.from('sale_offers').update({ status, answered_at: now })
    .eq('id', row.id).eq('status', 'open').select('id')
  // Une autre offre vient d'être acceptée (index unique), ou l'objet est promis ailleurs (verrou_vente.sql).
  if (error?.code === '23505' || isSaleLocked(error)) return { ok: false, error: 'RESERVED' }
  if (error) return dbFailure('réponse à l’offre', error)
  if (!changed?.length) return { ok: false, error: 'NOT_OPEN' }

  const money = (n: number) => formatAmount(input.locale, n, offer.currency)
  let notice: OfferNotice = offer
  let line: string
  if (input.answer === 'counter') {
    notice = { amount: counter!, currency: offer.currency }
    line = fill(t.lineCounter, { amount: money(counter!) })
  } else {
    line = fill(input.answer === 'accept' ? t.lineAccepted : t.lineDeclined, { amount: money(offer.amount) })
  }
  if (!(await insertMessage(admin, thread, me, line, input.ip, true))) return { ok: false, error: 'DB' }

  let counterId: string | null = null
  if (input.answer === 'counter') {
    const { data, error: insertError } = await admin.from('sale_offers').insert({
      thread_id: thread.id, object_id: objectId, author_role: me.role, amount: counter, currency: offer.currency, delivered_at: now,
    }).select('id').single()
    if (insertError || !data) return dbFailure('contre-proposition', insertError)
    counterId = data.id as string
  }

  const notified = await notifyAnswer(admin, input.origin, thread, participants, me, status, notice)
  if (counterId && notified) await admin.from('sale_offers').update({ notified_at: new Date().toISOString() }).eq('id', counterId)
  if (input.answer === 'accept') {
    await closeOtherOffers(admin, input.origin, objectId, thread.id, input.ip)
    // Paiement en ligne (si le vendeur le reçoit) : la commande s'ouvre, 48 h pour payer.
    await (await import('./market/sales')).openOrderFor(admin, { source: 'offer', offerId: row.id as string })
  }
  return { ok: true, notified }
}

export type ReplyError = 'NOT_FOUND' | 'RATE_LIMITED' | 'DB'

/** Répondre dans un fil dont on est participant. */
export async function reply(
  admin: SupabaseClient, input: { threadId: string; viewer: Viewer; text: string; ip: string | null; origin: string },
): Promise<{ ok: true } | { ok: false; error: ReplyError }> {
  const loaded = await loadThread(admin, input.threadId)
  const me = loaded && viewerParticipant(loaded.participants, input.viewer)
  // Même réponse qu'un fil inconnu : rien à apprendre ici pour un tiers.
  if (!loaded || !me) return { ok: false, error: 'NOT_FOUND' }
  if (!(await sendAllowed(admin, 'member', { participantId: me.id }, input.ip))) return { ok: false, error: 'RATE_LIMITED' }
  if (!(await insertMessage(admin, loaded.thread, me, input.text, input.ip, true))) return { ok: false, error: 'DB' }
  await notifyOthers(admin, input.origin, loaded.thread, loaded.participants, me)
  return { ok: true }
}

/** « Signaler » : prévient l'équipe, sans le contenu des messages ni les adresses. */
export async function report(admin: SupabaseClient, input: { threadId: string; viewer: Viewer }): Promise<boolean> {
  const loaded = await loadThread(admin, input.threadId)
  const me = loaded && viewerParticipant(loaded.participants, input.viewer)
  if (!loaded || !me) return false
  await admin.from('threads').update({ reported_at: new Date().toISOString() }).eq('id', loaded.thread.id)
  const people = await loadPeople(admin, loaded.participants)
  const lines = [
    `Fil : ${loaded.thread.id}`,
    `Signalé par : ${people.get(me.id)?.name ?? '—'} (${me.role}, participant ${me.id})`,
    `Vente : ${loaded.thread.auction_id ?? '—'}`,
  ]
  const subject = `${COPIES.fr.messages.email.reportSubject} — ${loaded.thread.id}`
  const result = await sendEmail({
    to: REPORT_TO, from: FROM,
    email: { subject, text: lines.join('\n'), html: `<p>${lines.map(l => l.replace(/[<>&]/g, '')).join('<br>')}</p>` },
  })
  if (!result.ok) console.error('[messagerie] signalement', result.error)
  return result.ok
}

/**
 * « Supprimer la conversation » : ce participant ne voit plus rien de ce
 * qui précède. Quand tous l'ont supprimée depuis le dernier message, le fil
 * disparaît de la base. Un nouveau message la fait réapparaître, sans
 * l'historique supprimé.
 */
export async function clearThread(admin: SupabaseClient, input: { threadId: string; viewer: Viewer }): Promise<boolean> {
  const loaded = await loadThread(admin, input.threadId)
  const me = loaded && viewerParticipant(loaded.participants, input.viewer)
  if (!loaded || !me) return false
  const now = new Date().toISOString()
  const { error } = await admin.from('thread_participants').update({ cleared_at: now, last_read_at: now }).eq('id', me.id)
  if (error) {
    dbFailure('suppression', error)
    return false
  }
  const participants = loaded.participants.map(p => (p.id === me.id ? { ...p, cleared_at: now } : p))
  if (everyoneCleared(participants, loaded.thread.last_message_at)) {
    await admin.from('threads').delete().eq('id', loaded.thread.id)
  }
  return true
}

/**
 * Un invité bloque tous les liens déjà envoyés pour ce fil (e-mail
 * transféré, boîte partagée…) et en reçoit un neuf. Réservé à l'invité lui-même.
 */
export async function revokeGuestLinks(
  admin: SupabaseClient, input: { threadId: string; viewer: Viewer; origin: string },
): Promise<boolean> {
  const loaded = await loadThread(admin, input.threadId)
  const me = loaded && viewerParticipant(loaded.participants, { userId: null, guest: input.viewer.guest })
  if (!loaded || !me || me.user_id !== null) return false
  const epoch = (me.guest_link_epoch ?? 0) + 1
  const { error } = await admin.from('thread_participants').update({ guest_link_epoch: epoch }).eq('id', me.id).eq('guest_link_epoch', me.guest_link_epoch ?? 0)
  if (error) {
    dbFailure('révocation', error)
    return false
  }
  const contact = await contactOf(admin, me)
  if (!contact) return true
  const [people, title] = await Promise.all([loadPeople(admin, loaded.participants), threadTitle(admin, loaded.thread)])
  const other = loaded.participants.find(p => p.id !== me.id)
  const result = await sendEmail({
    to: contact.email, from: FROM,
    email: renderNewLink(COPIES[contact.locale].messages.email, contact.locale, {
      name: me.guest_name ?? '', other: (other && people.get(other.id)?.name) || '—', title,
      link: threadLink(input.origin, contact.locale, loaded.thread.id, { ...me, guest_link_epoch: epoch }),
    }),
  })
  if (!result.ok) console.error('[messagerie] nouveau lien', result.error)
  return true
}

// ── Lire ───────────────────────────────────────────────────────────

export type OfferStatus = 'open' | 'accepted' | 'declined' | 'countered' | 'closed'
export type OfferView = {
  id: string
  amount: number
  currency: string
  status: OfferStatus
  mine: boolean
  at: string
  /** L'autre partie a été prévenue par e-mail. Faux : l'envoi a échoué (quota…), on le dit à l'auteur. */
  notified: boolean
}

type OfferRow = {
  id: string; author_role: 'buyer' | 'seller'; amount: number | string; currency: string; status: OfferStatus
  delivered_at: string | null; notified_at: string | null; created_at: string
}

async function loadOffers(admin: SupabaseClient, thread: ThreadRow, me: ParticipantRow): Promise<OfferView[]> {
  if (!thread.object_id) return []
  const { data, error } = await admin.from('sale_offers')
    .select('id, author_role, amount, currency, status, delivered_at, notified_at, created_at')
    .eq('thread_id', thread.id).order('created_at', { ascending: false }).limit(50)
  if (error) return []
  return ((data ?? []) as OfferRow[])
    // Comme les messages : remises, et postérieures à la suppression de la conversation.
    .filter(o => visibleTo(o, me))
    .map(o => ({
      id: o.id, amount: Number(o.amount), currency: o.currency, status: o.status,
      mine: o.author_role === me.role, at: o.delivered_at ?? o.created_at, notified: o.notified_at !== null,
    }))
}

export type ThreadView = {
  id: string
  me: { name: string; isGuest: boolean }
  other: Person
  /** L'autre a un compte : un simple lien vers le fil lui suffit (il se connecte). Un invité a besoin de son lien signé. */
  otherIsMember: boolean
  listing: ListingSummary | null
  reported: boolean
  /** Offres du fil (fiche de vente), la plus récente d'abord ; vide pour une enchère ou un fil direct. */
  offers: OfferView[]
  /** Place de ce visiteur : le vendeur seul peut marquer l'objet vendu. */
  role: ParticipantRow['role']
  /** Statut de l'objet d'un fil d'offre (vendu, en vente…), nul sinon. Visible des deux parties : ni plus ni moins que la fiche. */
  objectStatus: string | null
  /** `body` nul : message indéchiffrable (clé perdue). `cards` : les annonces jointes, retirées du texte. */
  messages: { id: string; body: string | null; cards: ListingCard[]; at: string; mine: boolean }[]
}

/**
 * Le fil tel que ce visiteur a le droit de le voir, ou null s'il n'en est
 * pas participant. L'ouvrir le marque lu.
 */
export async function loadThreadView(admin: SupabaseClient, threadId: string, viewer: Viewer): Promise<ThreadView | null> {
  const loaded = await loadThread(admin, threadId)
  const me = loaded && viewerParticipant(loaded.participants, viewer)
  if (!loaded || !me) return null
  const { thread, participants } = loaded
  const [{ data: rows }, people, listings, offers] = await Promise.all([
    admin.from('thread_messages').select(MESSAGE_COLUMNS).eq('thread_id', thread.id).not('delivered_at', 'is', null).order('created_at').limit(1000),
    loadPeople(admin, participants),
    loadListings(admin, [thread]),
    loadOffers(admin, thread, me),
  ])
  const { data: objectRow } = thread.object_id
    ? await admin.from('objects').select('status').eq('id', thread.object_id).maybeSingle()
    : { data: null }
  await admin.from('thread_participants').update({ last_read_at: new Date().toISOString() }).eq('id', me.id)
  const other = participants.find(p => p.id !== me.id)
  const shown = ((rows ?? []) as StoredMessage[]).filter(m => visibleTo(m, me)).map(m => {
    const body = decryptBody(thread.id, m.body)
    return { m, body, refs: listingRefs(body) }
  })
  // Une carte qui ne se charge pas laisse son adresse dans le texte : rien n'est perdu.
  const cards = await loadCards(admin, shown.flatMap(x => x.refs), signedFirstPhotos).catch(() => new Map<string, ListingCard>())
  return {
    id: thread.id,
    me: { name: people.get(me.id)?.name ?? '', isGuest: me.user_id === null },
    other: (other && people.get(other.id)) || { name: '', avatarUrl: null },
    otherIsMember: Boolean(other?.user_id),
    listing: listings.get(listingId(thread) ?? '') ?? null,
    reported: thread.reported_at !== null,
    offers,
    role: me.role,
    objectStatus: (objectRow?.status as string | undefined) ?? null,
    messages: shown.map(({ m, body, refs }) => {
      const found = refs.filter(r => cards.has(r.url))
      return {
        id: m.id, body: body === null ? null : withoutListings(body, found), cards: found.map(r => cards.get(r.url)!),
        at: m.delivered_at ?? m.created_at, mine: m.author_id === me.id,
      }
    }),
  }
}

export type InboxItem = {
  id: string
  kind: 'annonce' | 'direct'
  other: Person
  listing: { title: string; photo: string | null } | null
  excerpt: string
  lastMine: boolean
  at: string
  unread: number
}

/** L'extrait, sans l'adresse des annonces jointes ; un message fait seulement d'annonces garde une petite marque. */
const excerptOf = (body: string): string => {
  const refs = listingRefs(body)
  return excerpt(refs.length ? `${withoutListings(body, refs)} ${'📦'.repeat(refs.length)}` : body)
}

/** La boîte de réception d'un compte : ses fils, le plus récent d'abord. `ready` faux si la base n'a pas encore les tables. */
export async function listThreads(admin: SupabaseClient, userId: string): Promise<{ items: InboxItem[]; unread: number; ready: boolean }> {
  const { data: mine, error } = await admin.from('thread_participants').select(PARTICIPANT_COLUMNS).eq('user_id', userId).limit(200)
  if (error) return { items: [], unread: 0, ready: false }
  const me = new Map(((mine ?? []) as ParticipantRow[]).map(p => [p.thread_id, p]))
  const threadIds = Array.from(me.keys())
  if (!threadIds.length) return { items: [], unread: 0, ready: true }

  const [{ data: threads }, { data: allParticipants }, { data: rows }] = await Promise.all([
    admin.from('threads').select(THREAD_COLUMNS).in('id', threadIds).order('last_message_at', { ascending: false }),
    admin.from('thread_participants').select(PARTICIPANT_COLUMNS).in('thread_id', threadIds),
    admin.from('thread_messages').select(MESSAGE_COLUMNS).in('thread_id', threadIds).not('delivered_at', 'is', null)
      .order('created_at', { ascending: false }).limit(2000),
  ])
  const participants = (allParticipants ?? []) as ParticipantRow[]
  const messages = (rows ?? []) as StoredMessage[]
  const [people, listings] = await Promise.all([
    loadPeople(admin, participants),
    loadListings(admin, (threads ?? []) as ThreadRow[]),
  ])

  const items = ((threads ?? []) as ThreadRow[]).flatMap((t): InboxItem[] => {
    const self = me.get(t.id)
    if (!self) return []
    const inThread = messages.filter(m => m.thread_id === t.id && visibleTo(m, self))
    const last = inThread[0]
    // Rien de visible (invité non confirmé, ou conversation supprimée) : le fil n'apparaît pas.
    if (!last) return []
    const other = participants.find(p => p.thread_id === t.id && p.id !== self.id)
    const listing = listings.get(listingId(t) ?? '')
    return [{
      id: t.id, kind: t.kind,
      other: (other && people.get(other.id)) || { name: '', avatarUrl: null },
      listing: listing ? { title: listing.title, photo: listing.photo } : null,
      excerpt: excerptOf(decryptBody(t.id, last.body) ?? ''),
      lastMine: last.author_id === self.id,
      at: last.delivered_at ?? last.created_at,
      unread: unreadCount(inThread, self),
    }]
  })
  return { items, unread: items.reduce((n, i) => n + i.unread, 0), ready: true }
}

// ── Tableau du vendeur ─────────────────────────────────────────────

export type PendingOffer = { threadId: string; title: string; from: string; amount: number; currency: string; at: string }

/**
 * Les offres en attente de réponse sur les objets du compte (fiche de vente),
 * pour l'onglet Ventes : qui propose combien, et le lien vers la conversation.
 * Vide tant que la table des offres n'existe pas.
 */
export async function listPendingOffers(admin: SupabaseClient, userId: string): Promise<PendingOffer[]> {
  if (!(await offersReady(admin))) return []
  const { data: mine } = await admin.from('thread_participants').select('thread_id').eq('user_id', userId).eq('role', 'seller').limit(1000)
  const threadIds = (mine ?? []).map(p => p.thread_id as string)
  if (!threadIds.length) return []
  const { data: offers } = await admin.from('sale_offers').select('id, thread_id, object_id, amount, currency, created_at')
    .in('thread_id', threadIds).eq('status', 'open').eq('author_role', 'buyer').not('delivered_at', 'is', null)
    .order('created_at', { ascending: false }).limit(100)
  if (!offers?.length) return []
  const ids = Array.from(new Set(offers.map(o => o.thread_id as string)))
  const [{ data: buyers }, { data: objects }] = await Promise.all([
    admin.from('thread_participants').select('thread_id, user_id, guest_name').in('thread_id', ids).eq('role', 'buyer'),
    admin.from('objects').select('id, title').in('id', Array.from(new Set(offers.map(o => o.object_id as string)))),
  ])
  const names = await messagingNames(admin, (buyers ?? []).flatMap(b => (b.user_id ? [b.user_id as string] : [])))
  const fromOf = new Map((buyers ?? []).map(b => [b.thread_id as string, (b.user_id ? names.get(b.user_id as string) : (b.guest_name as string | null)) || '—']))
  const titleOf = new Map((objects ?? []).map(o => [o.id as string, o.title as string]))
  return offers.map(o => ({
    threadId: o.thread_id as string, title: titleOf.get(o.object_id as string) ?? 'Tiroir', from: fromOf.get(o.thread_id as string) ?? '—',
    amount: Number(o.amount), currency: (o.currency as string) || 'EUR', at: o.created_at as string,
  }))
}
