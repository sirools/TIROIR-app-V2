// lib/vintedServer.ts — la surveillance Vinted côté serveur : le tableau de
// Mes ventes, et les changements d'état (mettre en ligne, vendue, retirer).
// Règles : lib/vinted.ts.
import type { SupabaseClient } from '@supabase/supabase-js'
import { shareAuctionBadges } from './auctionServer'
import { ebayClient } from './channels/config'
import { withdrawAfterStatus } from './channels/server'
import { VINTED, vintedAllowed, vintedStateOf, type VintedAction, type VintedState } from './vinted'

export type VintedRow = {
  id: string
  title: string
  description: string | null
  attributes: Record<string, string | number | boolean | null> | null
  thumb: string | null
  state: Exclude<VintedState, 'gone'>
  /** Fin de l'enchère en cours, pour « Aux enchères jusqu'au … ». */
  endsAt: string | null
  /** Le prix de vente noté sur la fiche (proposé comme prix Vinted), ou le prix posé sur Vinted. */
  price: number | null
  currency: string
}

const ORDER: Record<VintedRow['state'], number> = { ready: 0, listed: 1, auction: 2, awarded: 3 }

/**
 * Les pièces que la surveillance suit : celles qui sont passées par les
 * enchères de Tiroir et ne sont pas vendues, et celles en vente sur Vinted.
 */
export async function vintedBoard(admin: SupabaseClient, userId: string): Promise<VintedRow[]> {
  const { data, error } = await admin.from('objects')
    .select('id, title, description, attributes, status, listing_platform, sale_price, sale_price_lot, quantity, value_currency')
    .eq('user_id', userId).eq('status', 'for_sale').in('listing_platform', ['tiroir_encheres', VINTED])
    .order('title').limit(500)
  if (error || !data?.length) return []
  const rows = data as {
    id: string; title: string | null; description: string | null; attributes: VintedRow['attributes']; status: string | null
    listing_platform: string | null; sale_price: number | null; sale_price_lot: number | null; quantity: number | null; value_currency: string | null
  }[]
  const ids = rows.map(r => r.id)
  const [badges, covers] = await Promise.all([
    shareAuctionBadges(admin, userId, ids).catch(() => ({} as Awaited<ReturnType<typeof shareAuctionBadges>>)),
    admin.from('object_images').select('object_id, storage_path').in('object_id', ids).eq('is_cover', true),
  ])
  const thumbs = new Map<string, string>()
  const paths = (covers.data ?? []) as { object_id: string; storage_path: string }[]
  if (paths.length) {
    const { data: signed } = await admin.storage.from('object-images').createSignedUrls(paths.map(p => p.storage_path), 3600)
    for (const s of signed ?? []) {
      const owner = paths.find(p => p.storage_path === s.path)
      if (owner && s.signedUrl) thumbs.set(owner.object_id, s.signedUrl)
    }
  }
  const out: VintedRow[] = []
  for (const r of rows) {
    const badge = badges[r.id] ?? null
    const state = vintedStateOf(r, badge)
    if (state === 'gone') continue
    const whole = r.sale_price_lot ?? (r.sale_price !== null ? r.sale_price * Math.max(1, r.quantity ?? 1) : null)
    out.push({
      id: r.id, title: r.title ?? 'Tiroir', description: r.description, attributes: r.attributes, thumb: thumbs.get(r.id) ?? null,
      state, endsAt: badge && !badge.sold ? badge.endsAt : null, price: whole !== null ? Number(whole) : null,
      currency: r.value_currency === '$' ? 'USD' : r.value_currency === '£' ? 'GBP' : 'EUR',
    })
  }
  return out.sort((a, b) => ORDER[a.state] - ORDER[b.state] || a.title.localeCompare(b.title))
}

export type VintedResult = { ok: true; state: VintedState } | { ok: false; error: 'NOT_FOUND' | 'NOT_ALLOWED' | 'DB' }

/**
 * Applique un geste du vendeur, après avoir relu l'état réel de la pièce :
 * une pièce aux enchères ne part jamais sur Vinted, même si la page du
 * vendeur était ancienne.
 */
export async function applyVinted(admin: SupabaseClient, userId: string, input: {
  objectId: string; action: VintedAction; price: number | null
}): Promise<VintedResult> {
  const { data: obj } = await admin.from('objects').select('id, status, listing_platform, quantity')
    .eq('id', input.objectId).eq('user_id', userId).maybeSingle()
  if (!obj) return { ok: false, error: 'NOT_FOUND' }
  const badges = await shareAuctionBadges(admin, userId, [obj.id]).catch(() => null)
  // Sans réponse sur les enchères, on ne prend pas le risque d'une double vente.
  if (badges === null) return { ok: false, error: 'DB' }
  const state = vintedStateOf(obj, badges[obj.id] ?? null)
  if (!vintedAllowed(state, input.action)) return { ok: false, error: 'NOT_ALLOWED' }

  const now = new Date().toISOString()
  // La garde se répète dans la requête : un changement entre la lecture et l'écriture ne passe pas.
  let query
  if (input.action === 'list') {
    const lot = (obj.quantity ?? 1) > 1
    query = admin.from('objects').update({
      status: 'for_sale', listing_platform: VINTED, listed_at: now, sold_at: null, sold_price: null,
      ...(input.price !== null ? (lot ? { sale_price_lot: input.price } : { sale_price: input.price, sale_price_lot: null }) : {}),
    }).eq('id', obj.id).eq('user_id', userId).not('status', 'in', '(sold,given,lost)')
  } else if (input.action === 'sold') {
    query = admin.from('objects').update({ status: 'sold', sold_at: now, sold_price: input.price })
      .eq('id', obj.id).eq('user_id', userId).eq('status', 'for_sale').eq('listing_platform', VINTED)
  } else {
    query = admin.from('objects').update({ status: 'owned', listing_platform: null, listed_at: null })
      .eq('id', obj.id).eq('user_id', userId).eq('status', 'for_sale').eq('listing_platform', VINTED)
  }
  const { data: changed, error } = await query.select('id')
  if (error) { console.error('[vinted]', error.message); return { ok: false, error: 'DB' } }
  if (!changed?.length) return { ok: false, error: 'NOT_ALLOWED' }
  // Vendue : l'annonce eBay éventuelle est retirée aussi.
  if (input.action === 'sold') await withdrawAfterStatus({ admin, userId }, [obj.id], ebayClient).catch(() => {})
  return { ok: true, state: input.action === 'list' ? 'listed' : input.action === 'sold' ? 'gone' : 'ready' }
}
