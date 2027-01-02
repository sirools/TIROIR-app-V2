// lib/bridges.ts — les ponts vers Vinted, Vestiaire Collective, Selency et
// Reverb : remettre en vente ailleurs, sans jamais vendre deux fois la même
// pièce. Laquelle conseiller : lib/bridgeAdvice.ts.
//
// Un relais, le temps que la communauté de Tiroir grandisse : tout le pont
// tient dans ce fichier, lib/bridgesServer.ts, pages/api/sales/bridge.ts et
// components/sales/BridgeBoard.tsx, pour pouvoir le retirer d'un bloc.
//
// Aucune publication automatique vers ces plateformes : Tiroir prépare l'annonce (texte, prix fixe), le vendeur la colle sur la
// plateforme, puis le dit à Tiroir. Tiroir surveille :
//   - aux enchères (ou adjugée, pas encore remise) : les ponts sont bloqués ;
//   - invendue à la fin des enchères : prête pour un pont ;
//   - en vente sur une plateforme (objects.listing_platform = l'une des
//     BRIDGES) : plus d'enchère, d'offre ni de « j'aime »
//     dans Tiroir ; le partage affiche « En vente ailleurs » ;
//   - vendue là-bas : vendue partout.
//
// Sans dépendance serveur : lu par les pages, le navigateur et les tests.

export const BRIDGES = ['vinted', 'vestiaire_collective', 'selency', 'reverb'] as const
export type Bridge = typeof BRIDGES[number]

export const BRIDGE_NAMES: Record<Bridge, string> = {
  vinted: 'Vinted', vestiaire_collective: 'Vestiaire Collective', selency: 'Selency', reverb: 'Reverb',
}

/**
 * Où déposer l'annonce. Vinted : la page de dépôt. Vestiaire Collective
 * refuse les visites automatiques, son adresse de dépôt n'a pas pu être
 * vérifiée : l'accueil, d'où l'on clique sur « Vendre ».
 */
export const BRIDGE_URLS: Record<Bridge, string> = {
  vinted: 'https://www.vinted.fr/items/new',
  vestiaire_collective: 'https://fr.vestiairecollective.com/',
  selency: 'https://www.selency.fr/vendre',
  reverb: 'https://reverb.com/fr/sell',
}

export const isBridge = (raw: unknown): raw is Bridge => typeof raw === 'string' && (BRIDGES as readonly string[]).includes(raw)

/** La plateforme où la pièce est en vente (et pas encore vendue), ou null. */
export function bridgeOf(obj: { status: string | null; listing_platform?: string | null }): Bridge | null {
  return obj.status === 'for_sale' && isBridge(obj.listing_platform) ? obj.listing_platform : null
}

/**
 * La pièce est en vente sur une autre plateforme, qui encaisse elle-même
 * (eBay compris) : plus d'enchère, d'offre ni de « j'aime » ici. Leboncoin
 * n'en est pas : l'annonce sert de vitrine et peut renvoyer vers Tiroir.
 */
export const onOtherPlatform = (obj: { status: string | null; listing_platform?: string | null }) =>
  bridgeOf(obj) !== null || (obj.status === 'for_sale' && obj.listing_platform === 'ebay')

const GONE = ['sold', 'given', 'lost']

export type BridgeState = 'auction' | 'awarded' | 'ready' | 'listed' | 'gone'

/**
 * Où en est une pièce, vue des ponts. `auction` : la vente aux enchères de
 * la pièce encore ouverte, ou finie avec un gagnant pas encore remis
 * (`sold`) ; null si elle n'est dans aucune vente en cours.
 */
export function bridgeStateOf(
  obj: { status: string | null; listing_platform?: string | null },
  auction: { sold?: boolean } | null,
): BridgeState {
  if (GONE.includes(obj.status ?? '')) return 'gone'
  if (auction) return auction.sold ? 'awarded' : 'auction'
  if (onOtherPlatform(obj)) return 'listed'
  return 'ready'
}

export type BridgeAction = 'list' | 'sold' | 'withdraw'

/** Ce que le vendeur peut faire depuis cet état : mettre en ligne une invendue, déclarer vendue ou retirer une pièce déjà en ligne. */
export function bridgeAllowed(state: BridgeState, action: BridgeAction): boolean {
  if (action === 'list') return state === 'ready'
  return state === 'listed'
}

/** Un prix saisi (« 45 », « 45,50 ») en euros, entre 1 € et 100 000 €, ou null. */
export function parseBridgePrice(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw >= 1 && raw <= 100_000 ? Math.round(raw * 100) / 100 : null
  if (typeof raw !== 'string') return null
  const s = raw.replace(/\s|€/g, '').replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null
  return parseBridgePrice(Number(s))
}

/** Les attributs repris dans l'annonce, dans cet ordre. */
export const BRIDGE_ATTRS = ['brand', 'size', 'condition', 'color', 'material'] as const

/**
 * Le texte de l'annonce, à coller sur la plateforme : le titre, la
 * description, les détails connus (une ligne chacun, déjà mis en forme dans
 * la langue du vendeur, « Marque : … »), puis le prix.
 */
export function listingText(input: {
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
