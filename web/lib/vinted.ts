// lib/vinted.ts — remettre en vente sur Vinted, sans jamais vendre deux fois
// la même pièce.
//
// Vinted n'ouvre pas de publication automatique : Tiroir prépare l'annonce
// (texte, prix fixe), le vendeur la colle sur Vinted, puis le dit à Tiroir.
// Tiroir surveille :
//   - aux enchères (ou adjugée, pas encore remise) : Vinted est bloqué ;
//   - invendue à la fin des enchères : prête pour Vinted ;
//   - en vente sur Vinted (objects.listing_platform = 'vinted') : plus
//     d'enchère, plus d'offre, plus de « j'aime » dans Tiroir ; le partage
//     affiche « En vente ailleurs » ;
//   - vendue sur Vinted : vendue partout.
//
// Sans dépendance serveur : lu par les pages, le navigateur et les tests.

export const VINTED = 'vinted'
/** La page de Vinted où l'on dépose une annonce. */
export const VINTED_NEW_ITEM_URL = 'https://www.vinted.fr/items/new'

const GONE = ['sold', 'given', 'lost']

/** La pièce est en vente sur Vinted (et pas encore vendue). */
export function onVinted(obj: { status: string | null; listing_platform?: string | null }): boolean {
  return obj.status === 'for_sale' && obj.listing_platform === VINTED
}

export type VintedState = 'auction' | 'awarded' | 'ready' | 'listed' | 'gone'

/**
 * Où en est une pièce, vue de Vinted. `auction` : la vente aux enchères de
 * la pièce encore ouverte (`open`), ou finie avec un gagnant pas encore
 * remis (`won`) ; null si elle n'est dans aucune vente en cours.
 */
export function vintedStateOf(
  obj: { status: string | null; listing_platform?: string | null },
  auction: { sold?: boolean } | null,
): VintedState {
  if (GONE.includes(obj.status ?? '')) return 'gone'
  if (auction) return auction.sold ? 'awarded' : 'auction'
  if (onVinted(obj)) return 'listed'
  return 'ready'
}

export type VintedAction = 'list' | 'sold' | 'withdraw'

/** Ce que le vendeur peut faire depuis cet état : mettre en ligne une invendue, déclarer vendue ou retirer une pièce sur Vinted. */
export function vintedAllowed(state: VintedState, action: VintedAction): boolean {
  if (action === 'list') return state === 'ready'
  return state === 'listed'
}

/** Un prix saisi (« 45 », « 45,50 ») en euros, entre 1 € et 100 000 €, ou null. */
export function parseVintedPrice(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw >= 1 && raw <= 100_000 ? Math.round(raw * 100) / 100 : null
  if (typeof raw !== 'string') return null
  const s = raw.replace(/\s|€/g, '').replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null
  return parseVintedPrice(Number(s))
}

/** Les attributs repris dans l'annonce, dans cet ordre. */
export const VINTED_ATTRS = ['brand', 'size', 'condition', 'color', 'material'] as const

/**
 * Le texte de l'annonce, à coller dans Vinted : le titre, la description,
 * les détails connus (une ligne chacun, déjà mis en forme dans la langue du
 * vendeur, « Marque : … »), puis le prix.
 */
export function vintedText(input: {
  title: string
  description: string | null
  details: string[]
  priceLine: string | null
}): string {
  const parts: string[] = [input.title.trim()]
  const description = input.description?.trim()
  if (description) parts.push(description)
  const details = input.details.map(d => d.trim()).filter(Boolean)
  if (details.length) parts.push(details.join('\n'))
  if (input.priceLine) parts.push(input.priceLine)
  return parts.join('\n\n')
}
