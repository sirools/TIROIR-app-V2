// Vendre ailleurs — mapping fiche objet → payloads eBay, faux eBay, et
// parcours complet (connexion, politiques, publication) sur le mock.
import { describe, expect, it } from 'vitest'
import { EbayApiError } from '../lib/channels/ebayClient'
import {
  checkInventoryItem, checkOffer, ebayErrorKey, ebayTitle, parseEbayForm, skuFor, suggestCondition,
  toInventoryItem, toOffer, type EbayForm, type ObjectForEbay,
} from '../lib/channels/ebayMapping'
import { EbayMockClient, parseMockFail } from '../lib/channels/ebayMock'
import { parseLocation, publishOnEbay, setupSeller } from '../lib/channels/ebayFlow'
import { channelsEnabledFor, channelsFlag, ebayClient, ebayEnv } from '../lib/channels/config'

const OBJECT_ID = '7f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f'
const USER_ID = '11111111-2222-3333-4444-555555555555'

const visionPro: ObjectForEbay = {
  id: OBJECT_ID,
  title: 'Apple Vision Pro 256 Go avec bandeau Dual Loop, batterie et étui de transport officiel',
  description: 'Acheté en 2025, très peu servi.\nBoîte d’origine.',
  attributes: { marque: 'Apple', modele: 'Vision Pro', etat: 'Comme neuf', numero_de_serie: 'SECRET123', prix_achat: 3999 },
  photoUrls: ['https://cdn.example/1.jpg', 'https://cdn.example/2.jpg'],
}

const seller = {
  policies: { fulfillmentPolicyId: '601', paymentPolicyId: '602', returnPolicyId: '603' },
  merchantLocationKey: 'tiroir-loc',
}

const auctionForm: EbayForm = {
  format: 'AUCTION', title: 'Apple Vision Pro 256 Go', categoryId: '183067', condition: 'LIKE_NEW',
  startPrice: 1500, reservePrice: 2500, buyNowPrice: 3000, price: null, days: 7,
}
const fixedForm: EbayForm = { ...auctionForm, format: 'FIXED_PRICE', startPrice: null, reservePrice: null, buyNowPrice: null, price: 2990 }

describe('mapping fiche objet → eBay', () => {
  it('coupe le titre à 80 caractères sur un mot', () => {
    const t = ebayTitle(visionPro.title)
    expect(t.length).toBeLessThanOrEqual(80)
    expect(visionPro.title.startsWith(t)).toBe(true)
    expect(t.endsWith(' ')).toBe(false)
  })

  it('suggère l’état à partir de la fiche', () => {
    expect(suggestCondition({ etat: 'Comme neuf' })).toBe('LIKE_NEW')
    expect(suggestCondition({ condition: 'Très bon état' })).toBe('USED_VERY_GOOD')
    expect(suggestCondition({ etat: 'Bon état' })).toBe('USED_GOOD')
    expect(suggestCondition({ etat: 'Pour pièces, écran cassé' })).toBe('FOR_PARTS_OR_NOT_WORKING')
    expect(suggestCondition({ etat: 'Neuf sous blister' })).toBe('NEW')
    expect(suggestCondition(null)).toBe('USED_EXCELLENT')
  })

  it('inventory item : quantité 1, aspects, photos HTTPS, sans numéro de série ni prix d’achat', () => {
    const item = toInventoryItem(visionPro, auctionForm)
    expect(item).toEqual({
      availability: { shipToLocationAvailability: { quantity: 1 } },
      condition: 'LIKE_NEW',
      product: {
        title: 'Apple Vision Pro 256 Go',
        description: expect.stringContaining('<p>Acheté en 2025, très peu servi.<br>Boîte d’origine.</p>'),
        aspects: { Marque: ['Apple'], 'Modèle': ['Vision Pro'] },
        imageUrls: visionPro.photoUrls,
      },
    })
    expect(JSON.stringify(item)).not.toMatch(/SECRET123|3999/)
    expect(checkInventoryItem(skuFor(OBJECT_ID), item)).toEqual([])
  })

  it('échappe le HTML de la description', () => {
    const item = toInventoryItem({ ...visionPro, description: '<script>alert(1)</script>' }, auctionForm)
    expect(item.product.description).not.toContain('<script>')
    expect(item.product.description).toContain('&lt;script&gt;')
  })

  it('offre enchère : départ, réserve, Achat immédiat, durée DAYS_n', () => {
    const offer = toOffer(visionPro, auctionForm, seller)
    expect(offer).toEqual({
      sku: `tiroir-${OBJECT_ID}`,
      marketplaceId: 'EBAY_FR',
      format: 'AUCTION',
      availableQuantity: 1,
      categoryId: '183067',
      listingDescription: expect.any(String),
      listingDuration: 'DAYS_7',
      listingPolicies: { fulfillmentPolicyId: '601', paymentPolicyId: '602', returnPolicyId: '603' },
      merchantLocationKey: 'tiroir-loc',
      pricingSummary: {
        auctionStartPrice: { value: '1500.00', currency: 'EUR' },
        auctionReservePrice: { value: '2500.00', currency: 'EUR' },
        price: { value: '3000.00', currency: 'EUR' },
      },
    })
    expect(offer.sku.length).toBeLessThanOrEqual(50)
    expect(checkOffer(offer)).toEqual([])
  })

  it('offre enchère sans options : seulement le prix de départ', () => {
    const offer = toOffer(visionPro, { ...auctionForm, reservePrice: null, buyNowPrice: null, days: 10 }, seller)
    expect(offer.pricingSummary).toEqual({ auctionStartPrice: { value: '1500.00', currency: 'EUR' } })
    expect(offer.listingDuration).toBe('DAYS_10')
  })

  it('offre prix fixe : price seul, durée GTC', () => {
    const offer = toOffer(visionPro, fixedForm, seller)
    expect(offer.format).toBe('FIXED_PRICE')
    expect(offer.listingDuration).toBe('GTC')
    expect(offer.pricingSummary).toEqual({ price: { value: '2990.00', currency: 'EUR' } })
    expect(checkOffer(offer)).toEqual([])
  })

  it('refuse une offre sans politiques', () => {
    expect(() => toOffer(visionPro, auctionForm, { ...seller, policies: { ...seller.policies, returnPolicyId: null } })).toThrow('POLICIES_MISSING')
  })

  it('les validateurs repèrent ce qu’eBay refuserait', () => {
    const offer = toOffer(visionPro, auctionForm, seller)
    expect(checkOffer({ ...offer, listingDuration: 'GTC' }).map(p => p.errorId)).toContain(25006)
    expect(checkOffer({ ...offer, categoryId: '' }).map(p => p.errorId)).toContain(25005)
    expect(checkOffer({ ...offer, format: 'FIXED_PRICE' }).map(p => p.errorId)).toContain(25006)
    const item = toInventoryItem(visionPro, auctionForm)
    expect(checkInventoryItem('x', { ...item, product: { ...item.product, imageUrls: ['http://insecure/1.jpg'] } }).map(p => p.errorId)).toContain(25015)
    expect(checkInventoryItem('x', { ...item, product: { ...item.product, imageUrls: [] } }).map(p => p.errorId)).toContain(25014)
  })
})

describe('formulaire « Publier sur eBay »', () => {
  const base = { format: 'AUCTION', title: 'Vision Pro', categoryId: '183067', condition: 'LIKE_NEW', days: 7 }

  it('accepte une enchère avec prix en français', () => {
    const r = parseEbayForm({ ...base, startPrice: '1 500', reservePrice: '2500,50', buyNowPrice: '3 000' })
    expect(r).toEqual({ ok: true, value: expect.objectContaining({ startPrice: 1500, reservePrice: 2500.5, buyNowPrice: 3000, price: null }) })
  })

  it('garde-fous : prix > 0, Achat immédiat au-dessus du départ, réserve au-dessus du départ', () => {
    expect(parseEbayForm({ ...base, startPrice: '0' })).toEqual({ ok: false, error: 'startPrice' })
    expect(parseEbayForm({ ...base, startPrice: '' })).toEqual({ ok: false, error: 'startPrice' })
    expect(parseEbayForm({ ...base, startPrice: '100', buyNowPrice: '0' })).toEqual({ ok: false, error: 'buyNowPrice' })
    expect(parseEbayForm({ ...base, startPrice: '100', buyNowPrice: '100' })).toEqual({ ok: false, error: 'buyNowBelowStart' })
    expect(parseEbayForm({ ...base, startPrice: '100', reservePrice: '50' })).toEqual({ ok: false, error: 'reservePrice' })
    expect(parseEbayForm({ ...base, startPrice: '100', days: 14 })).toEqual({ ok: false, error: 'days' })
    expect(parseEbayForm({ ...base, format: 'FIXED_PRICE', price: '-3' })).toEqual({ ok: false, error: 'price' })
    expect(parseEbayForm({ ...base, startPrice: '100', title: 'x'.repeat(81) })).toEqual({ ok: false, error: 'title' })
    expect(parseEbayForm({ ...base, startPrice: '100', categoryId: 'abc' })).toEqual({ ok: false, error: 'category' })
    expect(parseEbayForm({ ...base, startPrice: '100', condition: 'MINT' })).toEqual({ ok: false, error: 'condition' })
  })

  it('prix fixe : ignore les champs d’enchère', () => {
    const r = parseEbayForm({ ...base, format: 'FIXED_PRICE', price: '2990', startPrice: '10' })
    expect(r).toEqual({ ok: true, value: expect.objectContaining({ price: 2990, startPrice: null, buyNowPrice: null }) })
  })
})

describe('parcours complet sur le faux eBay', () => {
  it('connexion : jetons, politiques créées, emplacement d’inventaire', async () => {
    const ebay = new EbayMockClient()
    expect(ebay.getConsentUrl()).toBeNull()
    const tokens = await ebay.exchangeCode('code')
    expect(tokens.refreshToken).toMatch(/^mock-refresh-/)
    const setup = await setupSeller(ebay, tokens.accessToken, USER_ID, { city: 'Paris', postalCode: '75016' })
    expect(setup.policies.fulfillmentPolicyId).toBeTruthy()
    expect(setup.policies.paymentPolicyId).toBeTruthy()
    expect(setup.policies.returnPolicyId).toBeTruthy()
    expect(setup.merchantLocationKey.length).toBeLessThanOrEqual(36)
    expect(ebay.calls.map(c => c.call)).toEqual(['exchangeCode', 'getPolicies', 'createPolicies', 'createInventoryLocation'])
    expect(ebay.calls[3].payload).toEqual({
      location: { address: { city: 'Paris', postalCode: '75016', country: 'FR' } },
      locationTypes: ['WAREHOUSE'], merchantLocationStatus: 'ENABLED', name: 'Tiroir — Paris',
    })
  })

  it('publication d’une enchère : item, offre, publication, listingId et URL', async () => {
    const ebay = new EbayMockClient()
    const offers: string[] = []
    const pub = await publishOnEbay(ebay, 'mock-access', visionPro, auctionForm, seller, null, id => { offers.push(id) })
    expect(pub.sku).toBe(`tiroir-${OBJECT_ID}`)
    expect(pub.listingId).toMatch(/^11\d{10}$/)
    expect(pub.url).toBe(`https://ebay-mode-test.invalid/itm/${pub.listingId}`)
    expect(offers).toEqual([pub.offerId])
    expect(ebay.calls.map(c => c.call)).toEqual(['upsertInventoryItem', 'createOffer', 'publishOffer'])
    // Ce que le mock a reçu est exactement ce qu'eBay recevrait.
    expect(ebay.calls[1].payload).toEqual(toOffer(visionPro, auctionForm, seller))
  })

  it('republier après une erreur met à jour l’offre existante', async () => {
    const ebay = new EbayMockClient()
    await publishOnEbay(ebay, 'mock-access', visionPro, fixedForm, seller, '9999')
    expect(ebay.calls.map(c => c.call)).toEqual(['upsertInventoryItem', 'updateOffer', 'publishOffer'])
  })

  it('une erreur eBay simulée remonte avec son code, et garde l’offre créée', async () => {
    const ebay = new EbayMockClient({ failOn: { publishOffer: 25014 } })
    let kept: string | null = null
    const err = await publishOnEbay(ebay, 'mock-access', visionPro, auctionForm, seller, null, id => { kept = id }).catch(e => e)
    expect(err).toBeInstanceOf(EbayApiError)
    expect(err.errorIds).toEqual([25014])
    expect(ebayErrorKey(err.errorIds, err.status)).toBe('pictures')
    expect(kept).toBeTruthy()
  })

  it('le mock refuse un payload mal formé comme eBay', async () => {
    const ebay = new EbayMockClient()
    const bad = { ...toOffer(visionPro, auctionForm, seller), listingDuration: 'GTC' as const }
    await expect(ebay.createOffer('t', bad)).rejects.toMatchObject({ status: 400, errorIds: [25006] })
    await expect(ebay.createInventoryLocation('t', 'k', {
      location: { address: { city: 'Paris', postalCode: '7501', country: 'FR' } },
      locationTypes: ['WAREHOUSE'], merchantLocationStatus: 'ENABLED', name: 'x',
    })).rejects.toMatchObject({ errorIds: [25012] })
  })

  it('rafraîchit un jeton, refuse un jeton inconnu', async () => {
    const ebay = new EbayMockClient()
    const t = await ebay.exchangeCode('c')
    const fresh = await ebay.refreshToken(t.refreshToken!)
    expect(new Date(fresh.expiresAt).getTime()).toBeGreaterThan(Date.now())
    await expect(ebay.refreshToken('volé')).rejects.toBeInstanceOf(EbayApiError)
  })

  it('suggère une catégorie pour le Vision Pro', async () => {
    const [first] = await new EbayMockClient().suggestCategory('Apple Vision Pro 256 Go')
    expect(first.categoryName).toMatch(/réalité virtuelle/i)
  })

  it('EBAY_MOCK_FAIL', () => {
    expect(parseMockFail('publishOffer:25014, createOffer:25005')).toEqual({ publishOffer: 25014, createOffer: 25005 })
    expect(parseMockFail(undefined)).toEqual({})
  })
})

describe('erreurs eBay → message', () => {
  it('classe les codes typiques', () => {
    expect(ebayErrorKey([25005])).toBe('category')
    expect(ebayErrorKey([25007])).toBe('policies')
    expect(ebayErrorKey([25021])).toBe('condition')
    expect(ebayErrorKey([25026])).toBe('sellingLimit')
    expect(ebayErrorKey([], 401)).toBe('auth')
    expect(ebayErrorKey([0])).toBe('network')
    expect(ebayErrorKey([25999])).toBe('generic')
  })
})

describe('réglages', () => {
  const owner = { email: 'clement.ougier@gmail.com', email_confirmed_at: '2026-01-01' }
  it('drapeau MULTI_CHANNEL_SELLING', () => {
    expect(channelsFlag(undefined)).toBe('off')
    expect(channelsFlag('ON')).toBe('on')
    expect(channelsEnabledFor(owner, 'off')).toBe(false)
    expect(channelsEnabledFor(owner, 'owner')).toBe(true)
    expect(channelsEnabledFor({ ...owner, email_confirmed_at: null }, 'owner')).toBe(false)
    expect(channelsEnabledFor({ email: 'membre@example.com', email_confirmed_at: '2026-01-01' }, 'owner')).toBe(false)
    expect(channelsEnabledFor({ email: 'membre@example.com', email_confirmed_at: '2026-01-01' }, 'on')).toBe(true)
    expect(channelsEnabledFor(null, 'on')).toBe(false)
  })

  it('mock tant que EBAY_CLIENT_ID est vide, même si EBAY_ENV dit production', () => {
    expect(ebayEnv({ EBAY_ENV: 'production' } as unknown as NodeJS.ProcessEnv)).toBe('mock')
    expect(ebayEnv({ EBAY_ENV: 'sandbox', EBAY_CLIENT_ID: 'x' } as unknown as NodeJS.ProcessEnv)).toBe('sandbox')
    expect(ebayEnv({ EBAY_ENV: 'production', EBAY_CLIENT_ID: 'x' } as unknown as NodeJS.ProcessEnv)).toBe('production')
    expect(ebayEnv({ EBAY_CLIENT_ID: 'x' } as unknown as NodeJS.ProcessEnv)).toBe('mock')
    expect(ebayClient({} as unknown as NodeJS.ProcessEnv).env).toBe('mock')
    expect(() => ebayClient({ EBAY_ENV: 'sandbox', EBAY_CLIENT_ID: 'x' } as unknown as NodeJS.ProcessEnv)).toThrow(/EBAY_CLIENT_SECRET/)
  })

  it('adresse de consentement sandbox', () => {
    const c = ebayClient({ EBAY_ENV: 'sandbox', EBAY_CLIENT_ID: 'id', EBAY_CLIENT_SECRET: 's', EBAY_RUNAME: 'Tiroir-RuName' } as unknown as NodeJS.ProcessEnv)
    const url = new URL(c.getConsentUrl('etat')!)
    expect(url.origin).toBe('https://auth.sandbox.ebay.com')
    expect(url.searchParams.get('redirect_uri')).toBe('Tiroir-RuName')
    expect(url.searchParams.get('scope')).toContain('sell.inventory')
    expect(url.searchParams.get('scope')).toContain('sell.account')
    expect(url.searchParams.get('scope')).toContain('sell.fulfillment')
    expect(url.searchParams.get('state')).toBe('etat')
  })

  it('emplacement : ville et code postal à 5 chiffres', () => {
    expect(parseLocation(' Paris ', '75 016')).toEqual({ city: 'Paris', postalCode: '75016' })
    expect(parseLocation('Paris', '7501')).toBeNull()
    expect(parseLocation('', '75016')).toBeNull()
  })
})

describe('clés abîmées par l’app, côté eBay', () => {
  it('« tat : Neuf » donne l’état, « n_srie » ne part pas', () => {
    expect(suggestCondition({ tat: 'Neuf' })).toBe('NEW_OTHER')
    const item = toInventoryItem({ ...visionPro, attributes: { tat: 'Neuf', modle: 'Vision Pro', n_srie: 'C02XYZ' } }, auctionForm)
    expect(item.product.aspects).toEqual({ 'Modèle': ['Vision Pro'] })
    expect(JSON.stringify(item)).not.toContain('C02XYZ')
  })
})
