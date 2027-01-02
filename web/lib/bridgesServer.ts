// lib/bridgesServer.ts — les ponts (Vinted, Selency, Reverb…) côté
// serveur : le tableau de Mes ventes, et les changements d'état (mettre en
// ligne, vendue, retirer). Règles : lib/bridges.ts.
import type { SupabaseClient } from '@supabase/supabase-js'
import { shareAuctionBadges } from './auctionServer'
import { adviseTargets, offeredTargets, sellerCountry, type SaleTarget } from './bridgeAdvice'
import { canonicalAttributeKey, canPrepareListing } from './listing'
import { afterGone, isPromised, isSaleLocked } from './saleLock'
import { BRIDGES, bridgeAllowed, bridgeOf, bridgeStateOf, type Bridge, type BridgeAction, type BridgeState } from './bridges'

export type BridgeRow = {
  id: string
  title: string
  description: string | null
  attributes: Record<string, string | number | boolean | null> | null
  thumb: string | null
  state: Exclude<BridgeState, 'gone'>
  /** La plateforme où la pièce est en ligne (état `listed`). */
  platform: Bridge | null
  /** Fin de l'enchère en cours, pour « Aux enchères jusqu'au … ». */
  endsAt: string | null
  /** Le prix de vente noté sur la fiche (proposé comme prix fixe), ou le prix posé sur la plateforme. */
  price: number | null
  currency: string
  /** Les plateformes conseillées pour cette pièce, la meilleure d'abord (lib/bridgeAdvice.ts). */
  advised: SaleTarget[]
  /** Toutes les plateformes proposées dans le pays du vendeur, les conseillées en tête ; jamais vide. */
  targets: SaleTarget[]
  /** L'annonce Leboncoin préparée par Tiroir : Pro et Business. */
  canPrepareLeboncoin: boolean
}

/**
 * Le vendeur, vu de la requête. `signupPersona` : le métier choisi à
 * l'inscription, s'il n'est pas encore repris sur le compte. `visitCountry` :
 * le pays de connexion (lib/bridgeAdvice.ts).
 */
export type SellerHints = { signupPersona?: string | null; visitCountry?: string | null }

const ORDER: Record<BridgeRow['state'], number> = { ready: 0, listed: 1, auction: 2, awarded: 3 }

/**
 * Les pièces que les ponts suivent : celles qui sont passées par les
 * enchères de Tiroir et ne sont pas vendues, et celles en vente ailleurs.
 */
export async function bridgeBoard(admin: SupabaseClient, userId: string, hints: SellerHints = {}): Promise<BridgeRow[]> {
  const { data, error } = await admin.from('objects')
    .select(ROW_COLUMNS)
    .eq('user_id', userId).eq('status', 'for_sale').in('listing_platform', ['tiroir_encheres', ...BRIDGES])
    .order('title').limit(500)
  if (error || !data?.length) return []
  return toRows(admin, userId, data, hints)
}

/**
 * La ligne d'une seule pièce, pour sa fiche (vue du vendeur) : quel que soit
 * son statut, sauf vendue, donnée ou perdue (null). Une pièce simplement
 * possédée est « prête » : elle peut partir directement sur une plateforme.
 */
export async function bridgeRowFor(admin: SupabaseClient, userId: string, objectId: string, hints: SellerHints = {}): Promise<BridgeRow | null> {
  const { data } = await admin.from('objects').select(ROW_COLUMNS).eq('id', objectId).eq('user_id', userId).limit(1)
  if (!data?.length) return null
  return (await toRows(admin, userId, data, hints))[0] ?? null
}

const ROW_COLUMNS = 'id, title, description, attributes, status, listing_platform, sale_price, sale_price_lot, quantity, value_currency'

/** Un texte noté sur la fiche, quelle que soit la forme de sa clé (« Catégorie », `category`). */
function attributeOf(attributes: BridgeRow['attributes'], key: 'category' | 'brand'): string | null {
  const found = Object.entries(attributes ?? {}).find(([k, v]) => canonicalAttributeKey(k) === key && typeof v === 'string' && v.trim())
  return found ? String(found[1]) : null
}

async function toRows(admin: SupabaseClient, userId: string, data: unknown[], hints: SellerHints): Promise<BridgeRow[]> {
  const rows = data as {
    id: string; title: string | null; description: string | null; attributes: BridgeRow['attributes']; status: string | null
    listing_platform: string | null; sale_price: number | null; sale_price_lot: number | null; quantity: number | null; value_currency: string | null
  }[]
  const ids = rows.map(r => r.id)
  const [badges, covers, profile, billing] = await Promise.all([
    shareAuctionBadges(admin, userId, ids).catch(() => ({} as Awaited<ReturnType<typeof shareAuctionBadges>>)),
    admin.from('object_images').select('object_id, storage_path').in('object_id', ids).eq('is_cover', true),
    admin.from('profiles').select('persona, plan, pro_expires_at').eq('id', userId).maybeSingle(),
    // Sans fiche de facturation (ou sans la table), le pays de connexion prend le relais.
    admin.from('market_seller_billing').select('country').eq('user_id', userId).maybeSingle(),
  ])
  const persona = (profile.data?.persona as string | null | undefined) ?? hints.signupPersona ?? null
  const country = sellerCountry(billing.data?.country, hints.visitCountry)
  const canPrepareLeboncoin = canPrepareListing(profile.data?.plan, profile.data?.pro_expires_at)
  const thumbs = new Map<string, string>()
  const paths = (covers.data ?? []) as { object_id: string; storage_path: string }[]
  if (paths.length) {
    const { data: signed } = await admin.storage.from('object-images').createSignedUrls(paths.map(p => p.storage_path), 3600)
    for (const s of signed ?? []) {
      const owner = paths.find(p => p.storage_path === s.path)
      if (owner && s.signedUrl) thumbs.set(owner.object_id, s.signedUrl)
    }
  }
  const out: BridgeRow[] = []
  for (const r of rows) {
    const advised = adviseTargets({ category: attributeOf(r.attributes, 'category'), brand: attributeOf(r.attributes, 'brand'), title: r.title, persona, country })
    const badge = badges[r.id] ?? null
    const state = bridgeStateOf(r, badge)
    if (state === 'gone') continue
    const whole = r.sale_price_lot ?? (r.sale_price !== null ? r.sale_price * Math.max(1, r.quantity ?? 1) : null)
    out.push({
      id: r.id, title: r.title ?? 'Tiroir', description: r.description, attributes: r.attributes, thumb: thumbs.get(r.id) ?? null,
      state, platform: state === 'listed' ? bridgeOf(r) : null,
      endsAt: badge && !badge.sold ? badge.endsAt : null, price: whole !== null ? Number(whole) : null,
      currency: r.value_currency === '$' ? 'USD' : r.value_currency === '£' ? 'GBP' : 'EUR',
      advised, targets: offeredTargets(country, advised), canPrepareLeboncoin,
    })
  }
  return out.sort((a, b) => ORDER[a.state] - ORDER[b.state] || a.title.localeCompare(b.title))
}

export type BridgeResult = { ok: true; state: BridgeState } | { ok: false; error: 'NOT_FOUND' | 'NOT_ALLOWED' | 'DB' }

/**
 * Applique un geste du vendeur, après avoir relu l'état réel de la pièce :
 * une pièce aux enchères ne part jamais ailleurs, même si la page du
 * vendeur était ancienne. `platform` : où la mettre en ligne (action `list`).
 */
export async function applyBridge(admin: SupabaseClient, userId: string, input: {
  objectId: string; action: BridgeAction; price: number | null; platform: Bridge | null
}): Promise<BridgeResult> {
  const { data: obj } = await admin.from('objects').select('id, status, listing_platform, quantity')
    .eq('id', input.objectId).eq('user_id', userId).maybeSingle()
  if (!obj) return { ok: false, error: 'NOT_FOUND' }
  const badges = await shareAuctionBadges(admin, userId, [obj.id]).catch(() => null)
  // Sans réponse sur les enchères, on ne prend pas le risque d'une double vente.
  if (badges === null) return { ok: false, error: 'DB' }
  const state = bridgeStateOf(obj, badges[obj.id] ?? null)
  if (!bridgeAllowed(state, input.action)) return { ok: false, error: 'NOT_ALLOWED' }
  // Réservée ou en cours de paiement ici : elle ne part pas ailleurs (lib/saleLock.ts).
  if (input.action === 'list') {
    try {
      if (await isPromised(admin, obj.id)) return { ok: false, error: 'NOT_ALLOWED' }
    } catch (e) { console.error('[ponts]', (e as Error).message); return { ok: false, error: 'DB' } }
  }

  const now = new Date().toISOString()
  // La garde se répète dans la requête : un changement entre la lecture et l'écriture ne passe pas.
  let query
  if (input.action === 'list') {
    if (!input.platform) return { ok: false, error: 'NOT_ALLOWED' }
    const lot = (obj.quantity ?? 1) > 1
    query = admin.from('objects').update({
      status: 'for_sale', listing_platform: input.platform, listed_at: now, sold_at: null, sold_price: null,
      ...(input.price !== null ? (lot ? { sale_price_lot: input.price } : { sale_price: input.price, sale_price_lot: null }) : {}),
    }).eq('id', obj.id).eq('user_id', userId).not('status', 'in', '(sold,given,lost)')
  } else if (input.action === 'sold') {
    query = admin.from('objects').update({ status: 'sold', sold_at: now, sold_price: input.price })
      .eq('id', obj.id).eq('user_id', userId).eq('status', 'for_sale').in('listing_platform', [...BRIDGES])
  } else {
    query = admin.from('objects').update({ status: 'owned', listing_platform: null, listed_at: null })
      .eq('id', obj.id).eq('user_id', userId).eq('status', 'for_sale').in('listing_platform', [...BRIDGES])
  }
  const { data: changed, error } = await query.select('id')
  if (isSaleLocked(error)) return { ok: false, error: 'NOT_ALLOWED' }
  if (error) { console.error('[ponts]', error.message); return { ok: false, error: 'DB' } }
  if (!changed?.length) return { ok: false, error: 'NOT_ALLOWED' }
  // Vendue : paiements en cours fermés, annonce eBay éventuelle retirée.
  if (input.action === 'sold') await afterGone({ admin, userId }, [obj.id], 'vendu sur une autre plateforme')
  return { ok: true, state: input.action === 'list' ? 'listed' : input.action === 'sold' ? 'gone' : 'ready' }
}
