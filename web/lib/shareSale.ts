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
