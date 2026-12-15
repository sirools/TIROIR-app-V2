// Vendre ailleurs — jetons chiffrés, état OAuth signé, lien Nextdoor, et
// client HTTP (requêtes envoyées, sans réseau).
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openToken, readState, sealToken, signState, STATE_TTL_MS } from '../lib/channels/tokenCrypto'
import { NEXTDOOR_BODY_MAX, nextdoorBody, nextdoorShareUrl } from '../lib/channels/nextdoor'
import { EbayHttpClient } from '../lib/channels/ebayHttp'
import { EbayApiError } from '../lib/channels/ebayClient'

const saved = { ...process.env }
beforeEach(() => {
  process.env.CHANNEL_TOKENS_KEY = 'cle-de-test-actuelle'
  delete process.env.CHANNEL_TOKENS_KEY_PREVIOUS
  delete process.env.SUPABASE_SERVICE_ROLE_KEY
})
afterEach(() => {
  process.env = { ...saved }
})

describe('jetons eBay chiffrés', () => {
  it('se rouvrent avec le bon contexte seulement', () => {
    const stored = sealToken('channel_accounts:u1:ebay:access', 'v^1.1#i^1#secret')
    expect(stored).toMatch(/^v1\./)
    expect(stored).not.toContain('secret')
    expect(openToken('channel_accounts:u1:ebay:access', stored)).toBe('v^1.1#i^1#secret')
    expect(openToken('channel_accounts:u2:ebay:access', stored)).toBeNull()
    expect(openToken('channel_accounts:u1:ebay:access', stored.slice(0, -2) + 'AA')).toBeNull()
    expect(openToken('x', null)).toBeNull()
  })

  it('survivent à la rotation de clé', () => {
    const stored = sealToken('ctx', 'jeton')
    process.env.CHANNEL_TOKENS_KEY = 'nouvelle-cle'
    process.env.CHANNEL_TOKENS_KEY_PREVIOUS = 'cle-de-test-actuelle'
    expect(openToken('ctx', stored)).toBe('jeton')
    process.env.CHANNEL_TOKENS_KEY_PREVIOUS = ''
    expect(openToken('ctx', stored)).toBeNull()
  })
})

describe('état OAuth', () => {
  const state = { userId: 'u1', objectId: 'o1', city: 'Paris', postalCode: '75016' }
  it('signé, lu, expiré au bout de 15 minutes', () => {
    const now = 1_800_000_000_000
    const raw = signState(state, now)
    expect(readState(raw, now + 1000)).toEqual(state)
    expect(readState(raw, now + STATE_TTL_MS + 1)).toBeNull()
  })
  it('refuse un état modifié', () => {
    const raw = signState(state)
    const [payload, sig] = raw.split('.')
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, 'base64url').toString()), userId: 'u2' })).toString('base64url')
    expect(readState(`${forged}.${sig}`)).toBeNull()
    expect(readState('n.importe.quoi')).toBeNull()
  })
})

describe('Nextdoor', () => {
  const share = { title: 'Apple Vision Pro', price: '3 000 €', description: 'Très peu servi.', url: 'https://www.ebay.fr/itm/123', forSaleLabel: 'À vendre' }
  it('lien ShareKit : source et body, lien en dernier', () => {
    const url = new URL(nextdoorShareUrl(share))
    expect(`${url.origin}${url.pathname}`).toBe('https://nextdoor.com/sharekit/')
    expect(url.searchParams.get('source')).toBe('tiroir')
    expect(url.searchParams.get('body')).toBe('À vendre : Apple Vision Pro — 3 000 €\n\nTrès peu servi.\n\nhttps://www.ebay.fr/itm/123')
    expect(nextdoorShareUrl(share)).not.toContain('+')
  })
  it('tient dans 3 500 caractères encodés', () => {
    const body = nextdoorBody({ ...share, description: 'mot '.repeat(3000) })
    expect(encodeURIComponent(body).length).toBeLessThanOrEqual(NEXTDOOR_BODY_MAX)
    expect(body.endsWith('https://www.ebay.fr/itm/123')).toBe(true)
  })
  it('sans prix ni lien', () => {
    expect(nextdoorBody({ ...share, price: null, url: null, description: null })).toBe('À vendre : Apple Vision Pro')
  })
})

describe('client HTTP eBay (sans réseau)', () => {
  type Sent = { url: string; init: RequestInit }
  const fake = (responses: { status: number; body: unknown }[], sent: Sent[]) =>
    (async (url: string, init: RequestInit) => {
      sent.push({ url, init })
      const r = responses.shift() ?? { status: 200, body: {} }
      return new Response(r.body === null ? null : JSON.stringify(r.body), { status: r.status })
    }) as unknown as typeof fetch
  const config = { env: 'sandbox' as const, clientId: 'id', clientSecret: 'secret', ruName: 'RuName' }

  it('createOffer : POST sandbox, en-têtes Content-Language fr-FR et Bearer', async () => {
    const sent: Sent[] = []
    const c = new EbayHttpClient({ ...config, fetchImpl: fake([{ status: 201, body: { offerId: '42' } }], sent) })
    const offer = { sku: 's' } as never
    expect(await c.createOffer('jeton', offer)).toEqual({ offerId: '42' })
    expect(sent[0].url).toBe('https://api.sandbox.ebay.com/sell/inventory/v1/offer')
    const h = sent[0].init.headers as Record<string, string>
    expect(h.Authorization).toBe('Bearer jeton')
    expect(h['Content-Language']).toBe('fr-FR')
    expect(sent[0].init.method).toBe('POST')
  })

  it('échange du code : Basic auth et RuName', async () => {
    const sent: Sent[] = []
    const c = new EbayHttpClient({ ...config, fetchImpl: fake([{ status: 200, body: { access_token: 'a', refresh_token: 'r', expires_in: 7200, refresh_token_expires_in: 47304000 } }], sent) })
    const t = await c.exchangeCode('code')
    expect(t.accessToken).toBe('a')
    expect(t.refreshToken).toBe('r')
    expect(sent[0].url).toBe('https://api.sandbox.ebay.com/identity/v1/oauth2/token')
    expect((sent[0].init.headers as Record<string, string>).Authorization).toBe(`Basic ${Buffer.from('id:secret').toString('base64')}`)
    expect(String(sent[0].init.body)).toContain('redirect_uri=RuName')
  })

  it('erreur eBay : codes gardés, aucun jeton dans le message', async () => {
    const sent: Sent[] = []
    const c = new EbayHttpClient({ ...config, fetchImpl: fake([{ status: 400, body: { errors: [{ errorId: 25005, message: 'invalid category ID.' }] } }], sent) })
    const err = await c.publishOffer('jeton-tres-secret', '42').catch(e => e)
    expect(err).toBeInstanceOf(EbayApiError)
    expect(err.errorIds).toEqual([25005])
    expect(String(err.message)).not.toContain('jeton-tres-secret')
  })

  it('emplacement déjà créé (409) : pas une erreur', async () => {
    const c = new EbayHttpClient({ ...config, fetchImpl: fake([{ status: 409, body: { errors: [{ errorId: 25803, message: 'exists' }] } }], []) })
    await expect(c.createInventoryLocation('t', 'k', {} as never)).resolves.toBeUndefined()
  })

  it('URL d’annonce en production : ebay.fr', () => {
    expect(new EbayHttpClient({ ...config, env: 'production' }).listingUrl('123')).toBe('https://www.ebay.fr/itm/123')
  })
})
