// lib/messageListings.ts — « Joindre une annonce » dans une conversation.
//
// Une annonce jointe est l'adresse de la page de vente publique de la pièce
// (lib/shareJoin.ts, ensurePublicSale), ajoutée à la fin du message : le
// texte reste chiffré, la base n'a rien de nouveau à garder, et le lien se
// transmet tel quel. À l'affichage, l'adresse devient une carte (photo,
// titre, prix, vendu ou non), relue à chaque ouverture du fil.
//
// Seuls les liens de vente publics deviennent des cartes : l'adresse d'un
// partage ordinaire, peut-être privé, reste du texte et ne révèle rien.
import type { SupabaseClient } from '@supabase/supabase-js'
import { onOtherPlatform } from './bridges'
import { BODY_MAX } from './messaging'
import { ensurePublicSale, isOpen, isPublicSale } from './shareJoin'
import { saleHref } from './shareSale'

export const ATTACH_MAX = 5
const LINK = /https:\/\/(?:www\.)?tiroir\.app(?:\/(?:en|es|de))?\/s\/([A-Za-z0-9_-]{4,64})\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/vente(?![\w/])/gi

export type ListingRefInText = { token: string; objectId: string; url: string }
export type ListingCard = { objectId: string; href: string; title: string; photo: string | null; price: number | null; currency: string; available: boolean }

/** Les pages de vente citées dans un message, sans doublon, cinq au plus. */
export function listingRefs(body: string | null): ListingRefInText[] {
  const out: ListingRefInText[] = []
  for (const m of Array.from((body ?? '').matchAll(LINK))) {
    const ref = { token: m[1], objectId: m[2].toLowerCase(), url: m[0] }
    if (!out.some(r => r.objectId === ref.objectId) && out.length < ATTACH_MAX) out.push(ref)
  }
  return out
}

/** Le texte sans les adresses devenues des cartes. */
export function withoutListings(body: string, shown: ListingRefInText[]): string {
  return shown.reduce((text, r) => text.split(r.url).join(''), body).replace(/\n{3,}/g, '\n\n').trim()
}

type ObjectRow = {
  id: string; title: string | null; status: string | null; listing_platform: string | null; quantity: number | null
  sale_price: number | null; sale_price_lot: number | null; value_currency: string | null
}
const OBJECT_COLUMNS = 'id, title, status, listing_platform, quantity, sale_price, sale_price_lot, value_currency'
const priceOf = (o: ObjectRow) => (o.sale_price_lot !== null && o.sale_price_lot !== undefined ? Number(o.sale_price_lot)
  : o.sale_price !== null && o.sale_price !== undefined ? Number(o.sale_price) * Math.max(1, o.quantity ?? 1) : null)
const currencyOf = (raw: string | null) => (raw === '$' ? 'USD' : raw === '£' ? 'GBP' : raw && raw.length === 3 ? raw : 'EUR')
type Photos = (admin: SupabaseClient, ids: string[]) => Promise<Map<string, string>>

/** Les cartes des annonces citées : le lien doit être public, ouvert, et contenir la pièce. Clé : l'adresse du lien. */
export async function loadCards(admin: SupabaseClient, refs: ListingRefInText[], photosOf: Photos, now: number = Date.now()): Promise<Map<string, ListingCard>> {
  const out = new Map<string, ListingCard>()
  if (!refs.length) return out
  const { data: links } = await admin.from('share_links').select('token, object_ids, options, expires_at, is_archived').in('token', Array.from(new Set(refs.map(r => r.token))))
  const valid = refs.filter(r => (links ?? []).some(l => l.token === r.token && isOpen(l as never, now)
    && isPublicSale(l.options as Record<string, unknown>) && (l.options as Record<string, unknown>)?.password_protected !== true
    && ((l.object_ids as string[] | null) ?? []).includes(r.objectId)))
  const ids = Array.from(new Set(valid.map(r => r.objectId)))
  if (!ids.length) return out
  const [{ data: objects }, photos] = await Promise.all([admin.from('objects').select(OBJECT_COLUMNS).in('id', ids), photosOf(admin, ids)])
  for (const r of valid) {
    const o = ((objects ?? []) as ObjectRow[]).find(x => x.id === r.objectId)
    if (!o) continue
    out.set(r.url, {
      objectId: o.id, href: saleHref(r.token, o.id), title: o.title ?? 'Tiroir', photo: photos.get(o.id) ?? null,
      price: priceOf(o), currency: currencyOf(o.value_currency),
      available: !['sold', 'given', 'lost'].includes(o.status ?? '') && !onOtherPlatform(o),
    })
  }
  return out
}

export type Attachable = { id: string; title: string; photo: string | null; price: number | null; currency: string }

/** Ce que le compte peut joindre : ses pièces « En vente » dans Tiroir, la dernière mise en vente d'abord. */
export async function listAttachable(admin: SupabaseClient, userId: string, photosOf: Photos): Promise<Attachable[]> {
  const { data } = await admin.from('objects').select(OBJECT_COLUMNS).eq('user_id', userId).eq('status', 'for_sale').order('listed_at', { ascending: false }).limit(100)
  const rows = ((data ?? []) as ObjectRow[]).filter(o => !onOtherPlatform(o))
  const photos = await photosOf(admin, rows.map(o => o.id))
  return rows.map(o => ({ id: o.id, title: o.title ?? 'Tiroir', photo: photos.get(o.id) ?? null, price: priceOf(o), currency: currencyOf(o.value_currency) }))
}

export type AttachResult = { ok: true; text: string } | { ok: false; error: 'INVALID_LISTING' | 'INVALID_MESSAGE' | 'DB' }

/** Le message complet : le texte, puis l'adresse de chaque annonce. Crée au besoin la page de vente publique de la pièce. */
export async function attachListings(admin: SupabaseClient, userId: string, origin: string, text: string, rawIds: unknown): Promise<AttachResult> {
  const ids = Array.isArray(rawIds) ? Array.from(new Set(rawIds.map(String))) : []
  if (!ids.length || ids.length > ATTACH_MAX || !ids.every(id => /^[0-9a-f-]{36}$/i.test(id))) return { ok: false, error: 'INVALID_LISTING' }
  const { data } = await admin.from('objects').select(OBJECT_COLUMNS).eq('user_id', userId).in('id', ids)
  const mine = (data ?? []) as ObjectRow[]
  if (mine.length !== ids.length || mine.some(o => o.status !== 'for_sale' || onOtherPlatform(o))) return { ok: false, error: 'INVALID_LISTING' }
  const urls: string[] = []
  for (const id of ids) {
    const link = await ensurePublicSale(admin, userId, id)
    if (!link.ok) return { ok: false, error: link.error === 'DB' ? 'DB' : 'INVALID_LISTING' }
    urls.push(`${origin}${saleHref(link.token, id)}`)
  }
  const full = [text.trim(), urls.join('\n')].filter(Boolean).join('\n\n')
  return full.length <= BODY_MAX ? { ok: true, text: full } : { ok: false, error: 'INVALID_MESSAGE' }
}
