// Vendre ailleurs — le contrat avec eBay. Une seule interface, deux
// implémentations :
//   - EbayHttpClient (ebayHttp.ts) : les vrais appels REST, sandbox ou production ;
//   - EbayMockClient (ebayMock.ts) : un faux eBay en mémoire, utilisé tant que
//     EBAY_CLIENT_ID est vide (EBAY_ENV=mock), et par les tests.
// Le reste du site ne connaît que EbayClient : l'arrivée des clés ne
// demande que de remplir les variables d'environnement (web/.env.example).
//
// Les formes ci-dessous suivent les spécifications OpenAPI d'eBay
// (developer.ebay.com/develop/api/spec : inventory_api, account_api_v1,
// taxonomy_api), relues le 15/12/2026. Serveur uniquement.

export type EbayEnv = 'mock' | 'sandbox' | 'production'
export const EBAY_MARKETPLACE = 'EBAY_FR'

/** Portées demandées au membre : inventaire, compte (politiques), commandes. */
export const EBAY_SCOPES = [
  'https://api.ebay.com/oauth/api_scope',
  'https://api.ebay.com/oauth/api_scope/sell.inventory',
  'https://api.ebay.com/oauth/api_scope/sell.account',
  'https://api.ebay.com/oauth/api_scope/sell.fulfillment',
]

export type Amount = { value: string; currency: 'EUR' }

export type EbayTokens = {
  accessToken: string
  /** Absent d'un rafraîchissement : eBay garde le même. */
  refreshToken?: string
  /** Date d'expiration (ISO) du jeton d'accès. */
  expiresAt: string
  refreshExpiresAt?: string
}

export type EbayPolicies = {
  fulfillmentPolicyId: string | null
  paymentPolicyId: string | null
  returnPolicyId: string | null
}

/** createOrReplaceInventoryItem (schéma InventoryItem). */
export type EbayInventoryItem = {
  availability: { shipToLocationAvailability: { quantity: number } }
  condition: EbayCondition
  conditionDescription?: string
  product: {
    title: string
    description: string
    aspects?: Record<string, string[]>
    imageUrls: string[]
  }
}

/** createOffer (schéma EbayOfferDetailsWithKeys). */
export type EbayOffer = {
  sku: string
  marketplaceId: typeof EBAY_MARKETPLACE
  format: 'AUCTION' | 'FIXED_PRICE'
  availableQuantity: 1
  categoryId: string
  listingDescription: string
  /** DAYS_n pour une enchère, GTC (obligatoire) pour un prix fixe. */
  listingDuration: 'DAYS_3' | 'DAYS_5' | 'DAYS_7' | 'DAYS_10' | 'GTC'
  listingPolicies: { fulfillmentPolicyId: string; paymentPolicyId: string; returnPolicyId: string }
  merchantLocationKey: string
  pricingSummary: { auctionStartPrice?: Amount; auctionReservePrice?: Amount; price?: Amount }
}

/** createInventoryLocation (schéma InventoryLocationFull), entrepôt sans adresse de rue. */
export type EbayLocation = {
  location: { address: { city: string; postalCode: string; country: 'FR' } }
  locationTypes: ['WAREHOUSE']
  merchantLocationStatus: 'ENABLED'
  name: string
}

export type EbayCategory = { categoryId: string; categoryName: string; path: string[] }

/** ConditionEnum : valeurs utiles pour des objets d'occasion (eBay les filtre ensuite par catégorie). */
export const EBAY_CONDITIONS = [
  'NEW', 'NEW_OTHER', 'LIKE_NEW', 'USED_EXCELLENT', 'USED_VERY_GOOD', 'USED_GOOD', 'USED_ACCEPTABLE', 'FOR_PARTS_OR_NOT_WORKING',
] as const
export type EbayCondition = (typeof EBAY_CONDITIONS)[number]

/** Une erreur renvoyée par eBay (ErrorDetailV3), ou une panne réseau (errorId 0). */
export type EbayErrorDetail = { errorId: number; domain?: string; category?: string; message: string; longMessage?: string }

export class EbayApiError extends Error {
  constructor(public readonly status: number, public readonly errors: EbayErrorDetail[], public readonly call: string) {
    super(`${call}: ${errors.map(e => `${e.errorId} ${e.message}`).join(' ; ') || `HTTP ${status}`}`)
    this.name = 'EbayApiError'
  }
  get errorIds(): number[] {
    return this.errors.map(e => e.errorId)
  }
}

export interface EbayClient {
  readonly env: EbayEnv
  /** Adresse de la page de consentement eBay ; null en mode mock (consentement simulé). */
  getConsentUrl(state: string): string | null
  exchangeCode(code: string): Promise<EbayTokens>
  refreshToken(refreshToken: string): Promise<EbayTokens>
  /** Les politiques vendeur existantes sur EBAY_FR (la première de chaque sorte). */
  getPolicies(accessToken: string): Promise<EbayPolicies>
  /** Crée celles qui manquent : paiement géré par eBay, retour 30 jours, envoi suivi. */
  createPolicies(accessToken: string, missing: EbayPolicies): Promise<EbayPolicies>
  createInventoryLocation(accessToken: string, key: string, location: EbayLocation): Promise<void>
  upsertInventoryItem(accessToken: string, sku: string, item: EbayInventoryItem): Promise<void>
  /** Taxonomy API, avec un jeton applicatif (pas celui du membre). */
  suggestCategory(query: string): Promise<EbayCategory[]>
  createOffer(accessToken: string, offer: EbayOffer): Promise<{ offerId: string }>
  /** Republier après une erreur ou un retrait : l'offre existe déjà pour ce sku (une seule par sku). */
  updateOffer(accessToken: string, offerId: string, offer: EbayOffer): Promise<void>
  publishOffer(accessToken: string, offerId: string): Promise<{ listingId: string }>
  withdrawOffer(accessToken: string, offerId: string): Promise<void>
  /** Adresse publique de l'annonce. */
  listingUrl(listingId: string): string
}
