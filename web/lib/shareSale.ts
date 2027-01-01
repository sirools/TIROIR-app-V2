// lib/shareSale.ts — un partage peut servir de vente : les visiteurs du lien
// (mot de passe compris, s'il y en a un) voient « Faire une offre » et vont
// sur la fiche de vente de l'objet (/s/<jeton>/<objet>/vente).
//
// Deux cas ouvrent le bouton, jamais sur un objet vendu :
//   - le propriétaire a coché « Ce partage est une vente » dans les réglages
//     du lien (share_links.options.sale_mode) : tous les objets du partage ;
//   - l'objet est au statut « en vente » (for_sale), quel que soit le partage.
// Un prix de vente seul ne suffit pas : l'estimation existe sur des objets
// partagés pour une assurance ou une succession, pas pour être vendus.
// Sans dépendance serveur : lu par les pages et par le navigateur.

import { onOtherPlatform } from './bridges'
import { isPrivateAttribute } from './listing'

export function isSaleShare(options: Record<string, unknown> | null | undefined): boolean {
  return options?.sale_mode === true
}

export function canOffer(obj: { status: string | null; listing_platform?: string | null }, saleShare: boolean): boolean {
  if (obj.status === 'sold' || obj.status === 'given' || obj.status === 'lost') return false
  // En vente sur Vinted ou Vestiaire Collective (lib/bridges.ts) : pas d'offre dans Tiroir en même temps.
  if (onOtherPlatform(obj)) return false
  return saleShare || obj.status === 'for_sale'
}

export const saleHref = (token: string, objectId: string) =>
  `/s/${encodeURIComponent(token)}/${encodeURIComponent(objectId)}/vente`

/** Dans l'adresse d'un partage de vente : le vendeur ouvre ses outils. Sans lui, il voit sa vente comme un acheteur. */
export const MANAGE_PARAM = 'gerer'

/**
 * Le lien d'une vente se donne à des acheteurs (bio Instagram, message…) :
 * il montre à tous la vue acheteur, vendeur compris. Le vendeur passe à ses
 * outils par `?gerer=1`, qui ne donne rien à un autre compte.
 */
export function managesShare(saleShare: boolean, isAccountOwner: boolean, manage: unknown): boolean {
  return isAccountOwner && (!saleShare || manage === '1')
}

/** Ce qu'un partage de vente montre à un acheteur : ni emplacement, ni assurance, quels que soient les réglages du lien. */
export function buyerFields<F extends { location: boolean; insurance: boolean }>(fields: F): F {
  return { ...fields, location: false, insurance: false }
}

/** Les montants qu'un acheteur peut lire : le prix de vente, jamais le prix d'achat, l'estimation ni la caution. */
export const BUYER_MONEY_COLUMNS = ['value_currency', 'sale_price', 'sale_price_lot']

/** Les caractéristiques sans ce qui regarde le vendeur seul (numéro de série, valeur estimée…). */
export function buyerAttributes<V>(attributes: Record<string, V> | null | undefined): Record<string, V> | null {
  if (!attributes) return null
  return Object.fromEntries(Object.entries(attributes).filter(([k]) => !isPrivateAttribute(k)))
}
