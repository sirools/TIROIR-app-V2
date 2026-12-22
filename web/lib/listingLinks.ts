// lib/listingLinks.ts — les liens des annonces déposées à la main sur les
// autres plateformes, gardés sur la fiche de l'objet pour les retrouver et
// les retirer dès que la pièce est vendue (table channel_listings).
//
// Garder un lien ne change rien à la vente dans Tiroir : la pièce y reste
// achetable. C'est « C'est en ligne sur… » (lib/bridges.ts) qui la bloque.
// Visible du propriétaire seulement : jamais dans un partage.
import type { SupabaseClient } from '@supabase/supabase-js'
import { SALE_TARGETS, type SaleTarget } from './bridgeAdvice'

export type ListingLink = { platform: SaleTarget; url: string }

/** Les sites acceptés, quel que soit le pays (« fr.vestiairecollective.com », « www.vinted.es »). */
const HOSTS: Record<SaleTarget, RegExp> = {
  vestiaire_collective: /(?:^|\.)vestiairecollective\.[a-z]{2,3}(?:\.[a-z]{2})?$/,
  vinted: /(?:^|\.)vinted\.[a-z]{2,3}(?:\.[a-z]{2})?$/,
  selency: /(?:^|\.)selency\.[a-z]{2,3}(?:\.[a-z]{2})?$/,
  reverb: /(?:^|\.)reverb\.com$/,
  leboncoin: /(?:^|\.)leboncoin\.fr$/,
}

/** La plateforme et l'adresse propre d'un lien collé (texte autour toléré), ou null s'il n'est pas reconnu. */
export function parseListingLink(raw: unknown): ListingLink | null {
  if (typeof raw !== 'string' || raw.length > 2000) return null
  const found = /https?:\/\/\S+/i.exec(raw)?.[0] ?? (/^[\w.-]+\.[a-z]{2,}\/\S+$/i.test(raw.trim()) ? `https://${raw.trim()}` : null)
  if (!found) return null
  let url: URL
  try { url = new URL(found) } catch { return null }
  if (url.username || url.password || url.port) return null
  const platform = SALE_TARGETS.find(p => HOSTS[p].test(url.hostname.toLowerCase()))
  // Une page d'accueil n'est pas une annonce.
  if (!platform || url.pathname === '/') return null
  // Sans les paramètres de suivi : l'adresse de l'annonce suffit.
  return { platform, url: `https://${url.hostname.toLowerCase()}${url.pathname}` }
}

export async function loadListingLinks(admin: SupabaseClient, userId: string, objectId: string): Promise<ListingLink[]> {
  const { data } = await admin.from('channel_listings').select('channel, url')
    .eq('user_id', userId).eq('object_id', objectId).in('channel', [...SALE_TARGETS]).order('updated_at', { ascending: false })
  return (data ?? []).flatMap(r => (r.url ? [{ platform: r.channel as SaleTarget, url: r.url as string }] : []))
}

export type LinkResult = { ok: true; links: ListingLink[] } | { ok: false; error: 'INVALID_LINK' | 'NOT_FOUND' | 'DB' }

/** Un lien par plateforme : un nouveau remplace l'ancien. */
export async function saveListingLink(admin: SupabaseClient, userId: string, objectId: string, raw: unknown): Promise<LinkResult> {
  const link = parseListingLink(raw)
  if (!link) return { ok: false, error: 'INVALID_LINK' }
  const { data: object } = await admin.from('objects').select('id').eq('id', objectId).eq('user_id', userId).maybeSingle()
  if (!object) return { ok: false, error: 'NOT_FOUND' }
  const now = new Date().toISOString()
  const { error } = await admin.from('channel_listings').upsert({
    object_id: objectId, user_id: userId, channel: link.platform, environment: 'production', format: 'FIXED_PRICE',
    url: link.url, status: 'published', published_at: now, updated_at: now, last_error: null,
  }, { onConflict: 'object_id,channel' })
  if (error) { console.error('listingLinks', error.message); return { ok: false, error: 'DB' } }
  return { ok: true, links: await loadListingLinks(admin, userId, objectId) }
}

export async function removeListingLink(admin: SupabaseClient, userId: string, objectId: string, platform: unknown): Promise<LinkResult> {
  if (!(SALE_TARGETS as readonly unknown[]).includes(platform)) return { ok: false, error: 'INVALID_LINK' }
  const { error } = await admin.from('channel_listings').delete().eq('user_id', userId).eq('object_id', objectId).eq('channel', platform)
  if (error) { console.error('listingLinks', error.message); return { ok: false, error: 'DB' } }
  return { ok: true, links: await loadListingLinks(admin, userId, objectId) }
}
