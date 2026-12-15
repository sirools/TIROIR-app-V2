// Vendre ailleurs — de la fiche objet Tiroir aux payloads eBay. Pur, sans
// réseau ni base : testé dans web/__tests__/channelsEbay.test.ts, partagé par
// le formulaire (navigateur) et les routes (serveur).
//
// Les validateurs `checkInventoryItem` / `checkOffer` disent ce qu'eBay
// refuserait : le faux eBay (ebayMock.ts) les applique, pour qu'un payload
// accepté en mode test le soit aussi par le vrai.
import {
  EBAY_CONDITIONS, EBAY_MARKETPLACE,
  type Amount, type EbayCondition, type EbayInventoryItem, type EbayOffer, type EbayPolicies,
} from './ebayClient'
import { publicAttributes } from '../listing'

export const EBAY_TITLE_MAX = 80
/** eBay accepte jusqu'à 24 photos par annonce. */
export const EBAY_MAX_PHOTOS = 24
export const AUCTION_DAYS = [3, 5, 7, 10] as const
export type AuctionDays = (typeof AUCTION_DAYS)[number]

/** sku = `tiroir-{object_id}` : une seule offre par objet et par marketplace. */
export const skuFor = (objectId: string) => `tiroir-${objectId}`

/** Clé de l'emplacement d'inventaire du membre (une par compte eBay relié). */
export const locationKeyFor = (userId: string) => `tiroir-${userId.replace(/-/g, '').slice(0, 24)}`

/** Ce que la fiche objet apporte à l'annonce. */
export type ObjectForEbay = {
  id: string
  title: string
  description: string | null
  attributes: Record<string, unknown> | null
  /** Adresses HTTPS publiques des photos, dans l'ordre de la fiche. */
  photoUrls: string[]
}

/** Ce que le membre a choisi dans le formulaire. */
export type EbayForm = {
  format: 'AUCTION' | 'FIXED_PRICE'
  title: string
  categoryId: string
  condition: EbayCondition
  /** Enchère : prix de départ (obligatoire), réserve et Achat immédiat (facultatifs). */
  startPrice: number | null
  reservePrice: number | null
  buyNowPrice: number | null
  /** Prix fixe. */
  price: number | null
  days: AuctionDays
}

export type EbayFormError =
  | 'format' | 'title' | 'category' | 'condition' | 'startPrice' | 'reservePrice'
  | 'buyNowPrice' | 'buyNowBelowStart' | 'price' | 'days'

/** Titre eBay : une ligne, 80 caractères au plus, coupé sur un mot. */
export function ebayTitle(raw: string): string {
  const one = raw.replace(/\s+/g, ' ').trim()
  if (one.length <= EBAY_TITLE_MAX) return one
  const cut = one.slice(0, EBAY_TITLE_MAX + 1)
  const space = cut.lastIndexOf(' ')
  return (space > 40 ? cut.slice(0, space) : one.slice(0, EBAY_TITLE_MAX)).trim()
}

const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** L'état noté sur la fiche (texte libre, souvent en français) → ConditionEnum ; à confirmer par le membre. */
export function suggestCondition(attributes: Record<string, unknown> | null): EbayCondition {
  const raw = publicAttributes(attributes).condition
  if (!raw) return 'USED_EXCELLENT'
  const s = plain(raw)
  if (/pieces|hors service|\bhs\b|casse|en panne|ne fonctionne|for parts|broken/.test(s)) return 'FOR_PARTS_OR_NOT_WORKING'
  if (/sous blister|scelle|jamais ouvert|sealed/.test(s)) return 'NEW'
  if (/neuf avec|neuf sans|new other|open box/.test(s)) return 'NEW_OTHER'
  if (/comme neuf|like new|etat neuf|parfait/.test(s)) return 'LIKE_NEW'
  if (/^neuf|^new/.test(s)) return 'NEW_OTHER'
  if (/excellent/.test(s)) return 'USED_EXCELLENT'
  if (/tres bon|very good/.test(s)) return 'USED_VERY_GOOD'
  if (/bon|good/.test(s)) return 'USED_GOOD'
  if (/correct|use|moyen|acceptable|fair|abime/.test(s)) return 'USED_ACCEPTABLE'
  return 'USED_EXCELLENT'
}

/** Caractéristiques eBay (aspects) en français : Marque, Modèle, Couleur… */
const ASPECT_NAMES: Record<string, string> = {
  brand: 'Marque', model: 'Modèle', color: 'Couleur', material: 'Matière', size: 'Taille', year: 'Année',
}

export function ebayAspects(attributes: Record<string, unknown> | null): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const [key, value] of Object.entries(publicAttributes(attributes))) {
    const name = ASPECT_NAMES[key]
    if (name) out[name] = [value.slice(0, 65)]
  }
  return out
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Description de l'annonce : le texte de la fiche puis ses caractéristiques publiques, en HTML simple. */
export function ebayDescription(o: Pick<ObjectForEbay, 'title' | 'description' | 'attributes'>): string {
  const parts: string[] = []
  const text = o.description?.trim()
  parts.push(`<p>${escapeHtml(text || o.title).replace(/\n/g, '<br>')}</p>`)
  const attrs = Object.entries(publicAttributes(o.attributes)).filter(([k]) => k !== 'category')
  if (attrs.length) {
    parts.push(`<ul>${attrs.map(([k, v]) => `<li>${escapeHtml(ASPECT_NAMES[k] ?? k.replace(/_/g, ' '))} : ${escapeHtml(v)}</li>`).join('')}</ul>`)
  }
  return parts.join('')
}

export const amount = (n: number): Amount => ({ value: n.toFixed(2), currency: 'EUR' })

/** Fiche objet + formulaire → createOrReplaceInventoryItem. Quantité 1 : un objet, une annonce. */
export function toInventoryItem(o: ObjectForEbay, form: Pick<EbayForm, 'title' | 'condition'>): EbayInventoryItem {
  const aspects = ebayAspects(o.attributes)
  return {
    availability: { shipToLocationAvailability: { quantity: 1 } },
    condition: form.condition,
    product: {
      title: ebayTitle(form.title),
      description: ebayDescription(o),
      ...(Object.keys(aspects).length ? { aspects } : {}),
      imageUrls: o.photoUrls.slice(0, EBAY_MAX_PHOTOS),
    },
  }
}

/** Fiche objet + formulaire + compte relié → createOffer. */
export function toOffer(
  o: Pick<ObjectForEbay, 'id' | 'title' | 'description' | 'attributes'>,
  form: EbayForm,
  account: { policies: EbayPolicies; merchantLocationKey: string },
): EbayOffer {
  const { fulfillmentPolicyId, paymentPolicyId, returnPolicyId } = account.policies
  if (!fulfillmentPolicyId || !paymentPolicyId || !returnPolicyId) throw new Error('POLICIES_MISSING')
  const auction = form.format === 'AUCTION'
  const pricingSummary: EbayOffer['pricingSummary'] = auction
    ? {
        auctionStartPrice: amount(form.startPrice ?? 0),
        ...(form.reservePrice ? { auctionReservePrice: amount(form.reservePrice) } : {}),
        ...(form.buyNowPrice ? { price: amount(form.buyNowPrice) } : {}),
      }
    : { price: amount(form.price ?? 0) }
  return {
    sku: skuFor(o.id),
    marketplaceId: EBAY_MARKETPLACE,
    format: form.format,
    availableQuantity: 1,
    categoryId: form.categoryId,
    listingDescription: ebayDescription(o),
    listingDuration: auction ? (`DAYS_${form.days}` as EbayOffer['listingDuration']) : 'GTC',
    listingPolicies: { fulfillmentPolicyId, paymentPolicyId, returnPolicyId },
    merchantLocationKey: account.merchantLocationKey,
    pricingSummary,
  }
}

/** « 3 000 », « 2999,90 » → montant positif à deux décimales, ou null. */
export function parsePrice(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null
  const text = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw.replace(/[\s  €]/g, '').replace(',', '.') : ''
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return NaN
  const n = Number(text)
  return n > 0 && n < 1e7 ? n : NaN
}

const isSet = (n: number | null) => n !== null
const bad = (n: number | null) => n !== null && Number.isNaN(n)

/** Contrôle du formulaire « Publier sur eBay », côté navigateur comme côté serveur. */
export function parseEbayForm(body: Record<string, unknown>): { ok: true; value: EbayForm } | { ok: false; error: EbayFormError } {
  const format = body.format
  if (format !== 'AUCTION' && format !== 'FIXED_PRICE') return { ok: false, error: 'format' }
  const title = typeof body.title === 'string' ? body.title.replace(/\s+/g, ' ').trim() : ''
  if (!title || title.length > EBAY_TITLE_MAX) return { ok: false, error: 'title' }
  const categoryId = typeof body.categoryId === 'string' ? body.categoryId.trim() : ''
  if (!/^\d{1,10}$/.test(categoryId)) return { ok: false, error: 'category' }
  const condition = body.condition as EbayCondition
  if (!(EBAY_CONDITIONS as readonly string[]).includes(condition)) return { ok: false, error: 'condition' }
  const startPrice = parsePrice(body.startPrice)
  const reservePrice = parsePrice(body.reservePrice)
  const buyNowPrice = parsePrice(body.buyNowPrice)
  const price = parsePrice(body.price)
  const days = Number(body.days ?? 7)
  if (format === 'AUCTION') {
    if (!isSet(startPrice) || bad(startPrice)) return { ok: false, error: 'startPrice' }
    if (bad(reservePrice) || (isSet(reservePrice) && reservePrice! <= startPrice!)) return { ok: false, error: 'reservePrice' }
    if (bad(buyNowPrice)) return { ok: false, error: 'buyNowPrice' }
    if (isSet(buyNowPrice) && buyNowPrice! <= startPrice!) return { ok: false, error: 'buyNowBelowStart' }
    if (!(AUCTION_DAYS as readonly number[]).includes(days)) return { ok: false, error: 'days' }
    return {
      ok: true,
      value: { format, title, categoryId, condition, startPrice, reservePrice, buyNowPrice, price: null, days: days as AuctionDays },
    }
  }
  if (!isSet(price) || bad(price)) return { ok: false, error: 'price' }
  return {
    ok: true,
    value: { format, title, categoryId, condition, startPrice: null, reservePrice: null, buyNowPrice: null, price, days: 7 },
  }
}

// ── Ce qu'eBay refuserait ─────────────────────────────────────────
// Chaque problème porte l'errorId qu'eBay renverrait (spéc. Inventory API).

export type PayloadProblem = { errorId: number; message: string }

const isAmount = (a: unknown): a is Amount =>
  !!a && typeof a === 'object' && /^\d+\.\d{2}$/.test((a as Amount).value) && (a as Amount).currency === 'EUR' && Number((a as Amount).value) > 0

export function checkInventoryItem(sku: string, item: EbayInventoryItem): PayloadProblem[] {
  const out: PayloadProblem[] = []
  if (!sku || sku.length > 50) out.push({ errorId: 25709, message: 'Invalid value for sku (50 characters max).' })
  if (item.availability?.shipToLocationAvailability?.quantity !== 1) out.push({ errorId: 25004, message: 'Invalid quantity.' })
  if (!(EBAY_CONDITIONS as readonly string[]).includes(item.condition)) out.push({ errorId: 25021, message: 'Invalid condition information.' })
  const title = item.product?.title ?? ''
  if (!title.trim() || title.length > EBAY_TITLE_MAX) out.push({ errorId: 25016, message: 'The title value is invalid.' })
  if (!item.product?.description?.trim()) out.push({ errorId: 25016, message: 'The description value is invalid.' })
  const urls = item.product?.imageUrls ?? []
  if (urls.length === 0 || urls.length > EBAY_MAX_PHOTOS) out.push({ errorId: 25014, message: 'Invalid pictures.' })
  if (urls.some(u => !/^https:\/\//.test(u))) out.push({ errorId: 25015, message: 'Invalid picture URL (HTTPS required).' })
  return out
}

export function checkOffer(offer: EbayOffer): PayloadProblem[] {
  const out: PayloadProblem[] = []
  if (offer.marketplaceId !== EBAY_MARKETPLACE) out.push({ errorId: 25002, message: 'Invalid marketplaceId.' })
  if (offer.availableQuantity !== 1) out.push({ errorId: 25004, message: 'Invalid quantity.' })
  if (!/^\d+$/.test(offer.categoryId ?? '')) out.push({ errorId: 25005, message: 'Invalid category ID.' })
  const p = offer.listingPolicies ?? ({} as EbayOffer['listingPolicies'])
  if (!p.fulfillmentPolicyId) out.push({ errorId: 25007, message: 'Invalid shipping policy information.' })
  if (!p.paymentPolicyId) out.push({ errorId: 25008, message: 'Invalid payment policy information.' })
  if (!p.returnPolicyId) out.push({ errorId: 25009, message: 'Invalid return policy information.' })
  if (!offer.merchantLocationKey) out.push({ errorId: 25012, message: 'Invalid inventory location.' })
  const s = offer.pricingSummary ?? {}
  if (offer.format === 'AUCTION') {
    if (!/^DAYS_(3|5|7|10)$/.test(offer.listingDuration)) out.push({ errorId: 25006, message: 'Invalid listing duration for an auction.' })
    if (!isAmount(s.auctionStartPrice)) out.push({ errorId: 25003, message: 'Invalid auction start price.' })
    if (s.auctionReservePrice && (!isAmount(s.auctionReservePrice) || Number(s.auctionReservePrice.value) <= Number(s.auctionStartPrice?.value)))
      out.push({ errorId: 25003, message: 'Invalid reserve price.' })
    if (s.price && (!isAmount(s.price) || Number(s.price.value) <= Number(s.auctionStartPrice?.value)))
      out.push({ errorId: 25003, message: 'Invalid Buy It Now price.' })
  } else if (offer.format === 'FIXED_PRICE') {
    if (offer.listingDuration !== 'GTC') out.push({ errorId: 25006, message: 'Fixed-price listings must be GTC.' })
    if (!isAmount(s.price)) out.push({ errorId: 25003, message: 'Invalid price.' })
    if (s.auctionStartPrice || s.auctionReservePrice) out.push({ errorId: 25003, message: 'Auction prices on a fixed-price offer.' })
  } else {
    out.push({ errorId: 25006, message: 'Invalid format.' })
  }
  return out
}

// ── Erreurs eBay → message pour le membre ─────────────────────────

/** Clé de texte (design/i18n, inventory.channels.ebayErrors) pour une erreur eBay. */
export type EbayErrorKey =
  | 'auth' | 'category' | 'policies' | 'location' | 'pictures' | 'condition' | 'price'
  | 'missingField' | 'sellingLimit' | 'account' | 'busy' | 'network' | 'generic'

export function ebayErrorKey(errorIds: number[], status?: number): EbayErrorKey {
  const has = (...ids: number[]) => ids.some(id => errorIds.includes(id))
  if (status === 401 || has(1001, 1100)) return 'auth'
  if (has(25005)) return 'category'
  if (has(25007, 25008, 25009, 25034, 25035, 25036)) return 'policies'
  if (has(25012)) return 'location'
  if (has(25014, 25015, 25052, 25086)) return 'pictures'
  if (has(25021, 25047, 25048)) return 'condition'
  if (has(25003, 25031)) return 'price'
  if (has(25029, 25017, 25022, 25129)) return 'missingField'
  if (has(25026)) return 'sellingLimit'
  if (has(25018)) return 'account'
  if (has(25001, 25025)) return 'busy'
  if (errorIds.includes(0)) return 'network'
  return 'generic'
}
