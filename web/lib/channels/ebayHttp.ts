// Vendre ailleurs — les vrais appels REST à eBay (sandbox ou production).
// Serveur uniquement. Aucun secret ni jeton n'est écrit dans les journaux :
// une erreur ne garde que les codes et messages renvoyés par eBay.
import {
  EBAY_MARKETPLACE, EBAY_SCOPES, EbayApiError,
  type EbayCategory, type EbayClient, type EbayErrorDetail, type EbayInventoryItem, type EbayLocation,
  type EbayOffer, type EbayPolicies, type EbayTokens,
} from './ebayClient'

export type EbayHttpConfig = {
  env: 'sandbox' | 'production'
  clientId: string
  clientSecret: string
  /** RuName : le nom eBay de l'adresse de retour OAuth (pas une URL). */
  ruName: string
  /**
   * Service d'envoi suivi de la politique créée par défaut. À vérifier sur
   * le compte (Metadata API / GeteBayDetails) avant la production :
   * EBAY_FR_SHIPPING_SERVICE le remplace sans toucher au code.
   */
  shippingService?: string
  fetchImpl?: typeof fetch
}

const HOSTS = {
  sandbox: { auth: 'https://auth.sandbox.ebay.com', api: 'https://api.sandbox.ebay.com', site: 'https://www.sandbox.ebay.com' },
  production: { auth: 'https://auth.ebay.com', api: 'https://api.ebay.com', site: 'https://www.ebay.fr' },
} as const

const CATEGORY_TYPES = [{ name: 'ALL_EXCLUDING_MOTORS_VEHICLES', default: true }]

export class EbayHttpClient implements EbayClient {
  readonly env: 'sandbox' | 'production'
  private readonly hosts: (typeof HOSTS)[keyof typeof HOSTS]
  private readonly fetchImpl: typeof fetch
  private appToken: { token: string; until: number } | null = null

  constructor(private readonly config: EbayHttpConfig) {
    this.env = config.env
    this.hosts = HOSTS[config.env]
    this.fetchImpl = config.fetchImpl ?? fetch
  }

  getConsentUrl(state: string): string {
    const q = new URLSearchParams({
      client_id: this.config.clientId,
      response_type: 'code',
      redirect_uri: this.config.ruName,
      scope: EBAY_SCOPES.join(' '),
      state,
      locale: 'fr-FR',
    })
    return `${this.hosts.auth}/oauth2/authorize?${q}`
  }

  private basic() {
    return `Basic ${Buffer.from(`${this.config.clientId}:${this.config.clientSecret}`).toString('base64')}`
  }

  private async token(call: string, form: Record<string, string>): Promise<EbayTokens & { raw: Record<string, unknown> }> {
    const res = await this.send(call, `${this.hosts.api}/identity/v1/oauth2/token`, {
      method: 'POST',
      headers: { Authorization: this.basic(), 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(form).toString(),
    })
    const now = Date.now()
    const ttl = Number(res.expires_in) || 7200
    const refreshTtl = Number(res.refresh_token_expires_in) || 0
    return {
      raw: res,
      accessToken: String(res.access_token),
      ...(res.refresh_token ? { refreshToken: String(res.refresh_token) } : {}),
      expiresAt: new Date(now + ttl * 1000).toISOString(),
      ...(refreshTtl ? { refreshExpiresAt: new Date(now + refreshTtl * 1000).toISOString() } : {}),
    }
  }

  async exchangeCode(code: string): Promise<EbayTokens> {
    const { raw: _raw, ...t } = await this.token('exchangeCode', { grant_type: 'authorization_code', code, redirect_uri: this.config.ruName })
    return t
  }

  async refreshToken(refreshToken: string): Promise<EbayTokens> {
    const { raw: _raw, ...t } = await this.token('refreshToken', { grant_type: 'refresh_token', refresh_token: refreshToken, scope: EBAY_SCOPES.join(' ') })
    return t
  }

  /** Jeton applicatif (client credentials) pour la Taxonomy API, gardé tant qu'il vit. */
  private async applicationToken(): Promise<string> {
    if (this.appToken && this.appToken.until > Date.now() + 60_000) return this.appToken.token
    const t = await this.token('applicationToken', { grant_type: 'client_credentials', scope: 'https://api.ebay.com/oauth/api_scope' })
    this.appToken = { token: t.accessToken, until: new Date(t.expiresAt).getTime() }
    return t.accessToken
  }

  private async send(call: string, url: string, init: RequestInit): Promise<Record<string, unknown>> {
    let res: Response
    try {
      res = await this.fetchImpl(url, init)
    } catch {
      throw new EbayApiError(0, [{ errorId: 0, message: 'network error' }], call)
    }
    const text = await res.text()
    let json: Record<string, unknown> = {}
    try {
      json = text ? JSON.parse(text) : {}
    } catch {
      /* corps non JSON */
    }
    if (!res.ok) {
      const errors = Array.isArray(json.errors)
        ? (json.errors as EbayErrorDetail[]).map(e => ({ errorId: Number(e.errorId) || 0, domain: e.domain, category: e.category, message: String(e.message ?? ''), longMessage: e.longMessage }))
        : json.error
          ? [{ errorId: res.status === 401 ? 1001 : 0, message: `${json.error}: ${json.error_description ?? ''}` }]
          : []
      throw new EbayApiError(res.status, errors, call)
    }
    return json
  }

  private api(call: string, accessToken: string, method: string, path: string, body?: unknown, extraHeaders: Record<string, string> = {}) {
    return this.send(call, `${this.hosts.api}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json', 'Content-Language': 'fr-FR' } : {}),
        ...extraHeaders,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    })
  }

  async getPolicies(accessToken: string): Promise<EbayPolicies> {
    const q = `?marketplace_id=${EBAY_MARKETPLACE}`
    const [f, p, r] = await Promise.all([
      this.api('getPolicies', accessToken, 'GET', `/sell/account/v1/fulfillment_policy${q}`),
      this.api('getPolicies', accessToken, 'GET', `/sell/account/v1/payment_policy${q}`),
      this.api('getPolicies', accessToken, 'GET', `/sell/account/v1/return_policy${q}`),
    ])
    const first = (list: unknown, key: string) =>
      Array.isArray(list) && list.length ? String((list[0] as Record<string, unknown>)[key] ?? '') || null : null
    return {
      fulfillmentPolicyId: first(f.fulfillmentPolicies, 'fulfillmentPolicyId'),
      paymentPolicyId: first(p.paymentPolicies, 'paymentPolicyId'),
      returnPolicyId: first(r.returnPolicies, 'returnPolicyId'),
    }
  }

  async createPolicies(accessToken: string, missing: EbayPolicies): Promise<EbayPolicies> {
    // Les politiques vendeur exigent l'adhésion au programme ; déjà inscrit → erreur ignorée.
    await this.api('optInToProgram', accessToken, 'POST', '/sell/account/v1/program/opt_in', { programType: 'SELLING_POLICY_MANAGEMENT' })
      .catch(() => undefined)
    const base = { marketplaceId: EBAY_MARKETPLACE, categoryTypes: CATEGORY_TYPES }
    const out = { ...missing }
    if (!out.paymentPolicyId) {
      // Paiement géré par eBay : aucun moyen de paiement à déclarer.
      const r = await this.api('createPolicies', accessToken, 'POST', '/sell/account/v1/payment_policy', {
        ...base, name: 'Tiroir — paiement eBay', immediatePay: false,
      })
      out.paymentPolicyId = String(r.paymentPolicyId)
    }
    if (!out.returnPolicyId) {
      const r = await this.api('createPolicies', accessToken, 'POST', '/sell/account/v1/return_policy', {
        ...base, name: 'Tiroir — retour 30 jours', returnsAccepted: true,
        returnPeriod: { value: 30, unit: 'DAY' }, refundMethod: 'MONEY_BACK', returnShippingCostPayer: 'BUYER',
      })
      out.returnPolicyId = String(r.returnPolicyId)
    }
    if (!out.fulfillmentPolicyId) {
      const r = await this.api('createPolicies', accessToken, 'POST', '/sell/account/v1/fulfillment_policy', {
        ...base, name: 'Tiroir — envoi suivi', handlingTime: { value: 3, unit: 'DAY' },
        shippingOptions: [{
          optionType: 'DOMESTIC', costType: 'FLAT_RATE',
          shippingServices: [{
            shippingServiceCode: this.config.shippingService || 'FR_ColiposteColissimo',
            shippingCost: { value: '0.00', currency: 'EUR' }, freeShipping: true, sortOrder: 1,
          }],
        }],
      })
      out.fulfillmentPolicyId = String(r.fulfillmentPolicyId)
    }
    return out
  }

  async createInventoryLocation(accessToken: string, key: string, location: EbayLocation) {
    try {
      await this.api('createInventoryLocation', accessToken, 'POST', `/sell/inventory/v1/location/${encodeURIComponent(key)}`, location)
    } catch (e) {
      // 409 : l'emplacement existe déjà (reconnexion du même compte).
      if (!(e instanceof EbayApiError && e.status === 409)) throw e
    }
  }

  async upsertInventoryItem(accessToken: string, sku: string, item: EbayInventoryItem) {
    await this.api('upsertInventoryItem', accessToken, 'PUT', `/sell/inventory/v1/inventory_item/${encodeURIComponent(sku)}`, item)
  }

  async suggestCategory(query: string): Promise<EbayCategory[]> {
    const token = await this.applicationToken()
    const tree = await this.send('suggestCategory', `${this.hosts.api}/commerce/taxonomy/v1/get_default_category_tree_id?marketplace_id=${EBAY_MARKETPLACE}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    })
    const res = await this.send('suggestCategory',
      `${this.hosts.api}/commerce/taxonomy/v1/category_tree/${encodeURIComponent(String(tree.categoryTreeId))}/get_category_suggestions?q=${encodeURIComponent(query)}`,
      { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'Accept-Language': 'fr-FR' } })
    const list = Array.isArray(res.categorySuggestions) ? res.categorySuggestions as Record<string, any>[] : []
    return list.slice(0, 6).map(s => ({
      categoryId: String(s.category?.categoryId ?? ''),
      categoryName: String(s.category?.categoryName ?? ''),
      path: (Array.isArray(s.categoryTreeNodeAncestors) ? s.categoryTreeNodeAncestors as Record<string, any>[] : [])
        .map(a => String(a.categoryName ?? '')).reverse().filter(Boolean),
    })).filter(c => c.categoryId)
  }

  async createOffer(accessToken: string, offer: EbayOffer) {
    const r = await this.api('createOffer', accessToken, 'POST', '/sell/inventory/v1/offer', offer)
    return { offerId: String(r.offerId) }
  }

  async updateOffer(accessToken: string, offerId: string, offer: EbayOffer) {
    await this.api('updateOffer', accessToken, 'PUT', `/sell/inventory/v1/offer/${encodeURIComponent(offerId)}`, offer)
  }

  async publishOffer(accessToken: string, offerId: string) {
    const r = await this.api('publishOffer', accessToken, 'POST', `/sell/inventory/v1/offer/${encodeURIComponent(offerId)}/publish`)
    return { listingId: String(r.listingId) }
  }

  async withdrawOffer(accessToken: string, offerId: string) {
    await this.api('withdrawOffer', accessToken, 'POST', `/sell/inventory/v1/offer/${encodeURIComponent(offerId)}/withdraw`)
  }

  listingUrl(listingId: string) {
    return `${this.hosts.site}/itm/${listingId}`
  }
}
