// Vendre ailleurs — un faux eBay, pour coder et tester sans clés.
//
// Il valide les payloads comme eBay (ebayMapping.ts : checkInventoryItem,
// checkOffer) et renvoie des identifiants factices mais réalistes. Sans
// état entre deux requêtes (le site tourne en fonctions serverless) : les
// identifiants sont dérivés des entrées, un même objet donne toujours la
// même offre.
//
// Simuler une erreur eBay : `new EbayMockClient({ failOn: { publishOffer: 25014 } })`
// dans un test, ou EBAY_MOCK_FAIL=publishOffer:25014 sur le serveur.
import { createHash } from 'node:crypto'
import {
  EbayApiError,
  type EbayCategory, type EbayClient, type EbayInventoryItem, type EbayLocation, type EbayOffer, type EbayPolicies, type EbayTokens,
} from './ebayClient'
import { checkInventoryItem, checkOffer } from './ebayMapping'

type Call = 'exchangeCode' | 'refreshToken' | 'getPolicies' | 'createPolicies' | 'createInventoryLocation'
  | 'upsertInventoryItem' | 'suggestCategory' | 'createOffer' | 'updateOffer' | 'publishOffer' | 'withdrawOffer'

const MESSAGES: Record<number, string> = {
  1001: 'Invalid access token.',
  25001: 'A system error has occurred.',
  25005: 'The eBay listing associated with the inventory item, or the unpublished offer has an invalid category ID.',
  25007: 'The eBay listing associated with the inventory item, or the unpublished offer has invalid data in the associated fulfillment policy.',
  25014: 'The eBay listing associated with the inventory item, or the unpublished offer has invalid pictures.',
  25021: 'The eBay listing associated with the inventory item, or the unpublished offer has invalid item condition information.',
  25026: 'Selling limit exceeded.',
}

/** Quelques catégories d'EBAY_FR, pour des suggestions crédibles. Les numéros sont factices. */
const CATEGORIES: { words: RegExp; category: EbayCategory }[] = [
  { words: /vision pro|casque|realite|vr|oculus|quest/i, category: { categoryId: '183067', categoryName: 'Casques de réalité virtuelle', path: ['Jeux vidéo et consoles', 'Réalité virtuelle'] } },
  { words: /iphone|smartphone|telephone|galaxy|pixel/i, category: { categoryId: '9355', categoryName: 'Téléphones mobiles et smartphones', path: ['Téléphonie, mobilité'] } },
  { words: /macbook|ordinateur|laptop|portable/i, category: { categoryId: '177', categoryName: 'Ordinateurs portables', path: ['Informatique, réseaux'] } },
  { words: /appareil photo|leica|canon|nikon|sony a|fuji/i, category: { categoryId: '31388', categoryName: 'Appareils photo numériques', path: ['Photo, caméscopes'] } },
  { words: /montre|watch|rolex|omega/i, category: { categoryId: '31387', categoryName: 'Montres-bracelets', path: ['Montres, bijoux'] } },
  { words: /lampe|luminaire|chaise|fauteuil|table/i, category: { categoryId: '20697', categoryName: 'Mobilier', path: ['Maison, jardin'] } },
]
const FALLBACK: EbayCategory = { categoryId: '99', categoryName: 'Autres', path: ['Autres'] }

const digits = (seed: string, n: number) => {
  const hex = createHash('sha256').update(seed).digest('hex')
  return (BigInt(`0x${hex.slice(0, 15)}`) % BigInt(10 ** n)).toString().padStart(n, '1')
}

export function parseMockFail(raw: string | undefined): Partial<Record<Call, number>> {
  const out: Partial<Record<Call, number>> = {}
  for (const part of (raw ?? '').split(',')) {
    const [call, id] = part.split(':').map(s => s.trim())
    if (call && /^\d+$/.test(id ?? '')) out[call as Call] = Number(id)
  }
  return out
}

export class EbayMockClient implements EbayClient {
  readonly env = 'mock' as const
  /** Appels reçus, dans l'ordre : les tests y lisent les payloads envoyés. */
  readonly calls: { call: Call; payload?: unknown }[] = []
  private readonly failOn: Partial<Record<Call, number>>
  private readonly now: () => number

  constructor(options: { failOn?: Partial<Record<Call, number>>; now?: () => number } = {}) {
    this.failOn = options.failOn ?? {}
    this.now = options.now ?? Date.now
  }

  private hit(call: Call, payload?: unknown) {
    this.calls.push({ call, payload })
    const id = this.failOn[call]
    if (id) {
      throw new EbayApiError(id === 1001 ? 401 : id === 25001 ? 500 : 400, [
        { errorId: id, domain: 'API_INVENTORY', category: 'REQUEST', message: MESSAGES[id] ?? 'A user error has occurred.' },
      ], call)
    }
  }

  private reject(call: string, problems: { errorId: number; message: string }[]) {
    if (problems.length) {
      throw new EbayApiError(400, problems.map(p => ({ ...p, domain: 'API_INVENTORY', category: 'REQUEST' })), call)
    }
  }

  getConsentUrl(): null {
    return null
  }

  private tokens(seed: string, withRefresh: boolean): EbayTokens {
    const now = this.now()
    return {
      accessToken: `mock-access-${digits(`${seed}:${now}`, 12)}`,
      ...(withRefresh ? { refreshToken: `mock-refresh-${digits(seed, 12)}`, refreshExpiresAt: new Date(now + 547 * 86400_000).toISOString() } : {}),
      expiresAt: new Date(now + 7200_000).toISOString(),
    }
  }

  async exchangeCode(code: string) {
    this.hit('exchangeCode')
    return this.tokens(code, true)
  }

  async refreshToken(refreshToken: string) {
    this.hit('refreshToken')
    if (!refreshToken.startsWith('mock-refresh-')) throw new EbayApiError(400, [{ errorId: 1001, message: 'invalid_grant' }], 'refreshToken')
    return this.tokens(refreshToken, false)
  }

  async getPolicies(): Promise<EbayPolicies> {
    this.hit('getPolicies')
    // Un compte vendeur neuf : aucune politique, Tiroir les crée.
    return { fulfillmentPolicyId: null, paymentPolicyId: null, returnPolicyId: null }
  }

  async createPolicies(accessToken: string, missing: EbayPolicies): Promise<EbayPolicies> {
    this.hit('createPolicies')
    return {
      fulfillmentPolicyId: missing.fulfillmentPolicyId ?? digits(`f:${accessToken}`, 11),
      paymentPolicyId: missing.paymentPolicyId ?? digits(`p:${accessToken}`, 11),
      returnPolicyId: missing.returnPolicyId ?? digits(`r:${accessToken}`, 11),
    }
  }

  async createInventoryLocation(_token: string, key: string, location: EbayLocation) {
    this.hit('createInventoryLocation', location)
    const a = location.location?.address
    this.reject('createInventoryLocation', [
      ...(!/^[A-Za-z0-9_-]{1,36}$/.test(key) ? [{ errorId: 25802, message: 'Invalid merchantLocationKey.' }] : []),
      ...(!a?.city?.trim() || !/^\d{5}$/.test(a?.postalCode ?? '') || a?.country !== 'FR'
        ? [{ errorId: 25012, message: 'Invalid inventory location.' }] : []),
    ])
  }

  async upsertInventoryItem(_token: string, sku: string, item: EbayInventoryItem) {
    this.hit('upsertInventoryItem', item)
    this.reject('upsertInventoryItem', checkInventoryItem(sku, item))
  }

  async suggestCategory(query: string): Promise<EbayCategory[]> {
    this.hit('suggestCategory', query)
    const plain = query.normalize('NFD').replace(/[̀-ͯ]/g, '')
    const found = CATEGORIES.filter(c => c.words.test(plain)).map(c => c.category)
    return found.length ? found : [FALLBACK]
  }

  async createOffer(_token: string, offer: EbayOffer) {
    this.hit('createOffer', offer)
    this.reject('createOffer', checkOffer(offer))
    return { offerId: digits(`offer:${offer.sku}`, 10) }
  }

  async updateOffer(_token: string, _offerId: string, offer: EbayOffer) {
    this.hit('updateOffer', offer)
    this.reject('updateOffer', checkOffer(offer))
  }

  async publishOffer(_token: string, offerId: string) {
    this.hit('publishOffer', offerId)
    return { listingId: `11${digits(`listing:${offerId}`, 10)}` }
  }

  async withdrawOffer(_token: string, offerId: string) {
    this.hit('withdrawOffer', offerId)
  }

  listingUrl(listingId: string) {
    // Domaine réservé (.invalid) : une annonce de test ne mène jamais à une vraie page.
    return `https://ebay-mode-test.invalid/itm/${listingId}`
  }
}
