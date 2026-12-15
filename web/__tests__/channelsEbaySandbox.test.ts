// Vendre ailleurs — test d'intégration sur la SANDBOX eBay.
//
// Ne tourne que si on le demande, avec des clés sandbox et un compte de
// test eBay déjà relié (jeton de rafraîchissement de ce compte) :
//   EBAY_SANDBOX_TEST=1 EBAY_ENV=sandbox EBAY_CLIENT_ID=… EBAY_CLIENT_SECRET=… \
//   EBAY_RUNAME=… EBAY_SANDBOX_REFRESH_TOKEN=… npx vitest run channelsEbaySandbox
// Ne publie JAMAIS en production : il s'arrête si EBAY_ENV n'est pas sandbox.
import { describe, expect, it } from 'vitest'
import { EbayHttpClient } from '../lib/channels/ebayHttp'
import { publishOnEbay, setupSeller } from '../lib/channels/ebayFlow'

const env = process.env
const enabled = env.EBAY_SANDBOX_TEST === '1'

describe.skipIf(!enabled)('sandbox eBay : connexion, politiques, publication', () => {
  it('publie une enchère de test et récupère le listingId', async () => {
    if (env.EBAY_ENV !== 'sandbox') throw new Error('Refusé : ce test ne tourne que sur EBAY_ENV=sandbox.')
    const client = new EbayHttpClient({
      env: 'sandbox', clientId: env.EBAY_CLIENT_ID!, clientSecret: env.EBAY_CLIENT_SECRET!, ruName: env.EBAY_RUNAME!,
      shippingService: env.EBAY_FR_SHIPPING_SERVICE,
    })
    const { accessToken } = await client.refreshToken(env.EBAY_SANDBOX_REFRESH_TOKEN!)
    const seller = await setupSeller(client, accessToken, '00000000-0000-4000-8000-000000000001', { city: 'Paris', postalCode: '75016' })
    const [category] = await client.suggestCategory('Apple Vision Pro casque')
    expect(category?.categoryId).toBeTruthy()
    const pub = await publishOnEbay(client, accessToken, {
      id: '00000000-0000-4000-8000-0000000000aa',
      title: 'TEST Tiroir — ne pas acheter',
      description: 'Annonce de test créée par la suite de tests de Tiroir (sandbox).',
      attributes: { marque: 'Apple' },
      photoUrls: [env.EBAY_SANDBOX_PHOTO_URL ?? 'https://tiroir.app/og-image.png'],
    }, {
      format: 'AUCTION', title: 'TEST Tiroir — ne pas acheter', categoryId: category.categoryId, condition: 'USED_EXCELLENT',
      startPrice: 10, reservePrice: null, buyNowPrice: null, price: null, days: 3,
    }, seller, null)
    expect(pub.listingId).toMatch(/^\d+$/)
    await client.withdrawOffer(accessToken, pub.offerId)
  }, 60_000)
})
