import { beforeEach, describe, expect, test, vi } from 'vitest'
import { discounted, PROMO_NOEL, promoFor } from '../lib/promoNoel'
import { offerFromNext, subscribePath } from '../lib/subscribeFlow'

// Paiement : compte connecté, base et Stripe simulés (aucun appel réseau).
const appels: { method: string; path: string; params: Record<string, unknown> }[] = []
let codesStripe: { id: string }[] = [{ id: 'promo_1' }]
vi.mock('@supabase/auth-helpers-nextjs', () => ({
  createServerSupabaseClient: () => ({ auth: { getUser: async () => ({ data: { user: { id: 'user-1', email: 'a@b.c' } } }) } }),
}))
vi.mock('../lib/supabase', () => ({
  adminSupabase: () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { stripe_customer_id: 'cus_1', stripe_livemode: false }, error: null }) }) }) }),
    rpc: async () => ({ data: 'OK', error: null }),
  }),
}))
vi.mock('../lib/stripe/api', () => ({
  priceIdFor: async () => 'price_1',
  stripeClient: () => async (method: string, path: string, params: Record<string, unknown> = {}) => {
    appels.push({ method, path, params })
    if (path === '/v1/promotion_codes') return { data: codesStripe }
    return { url: 'https://checkout.stripe.test/s', id: 'x' }
  },
}))
vi.mock('../lib/stripeConfig', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/stripeConfig')>()),
  stripeEnv: () => ({ secretKey: 'cle-factice', mode: 'test', webhookSecret: 'w' }),
  missingVatConfig: () => null,
  stripeTaxRates: () => ({ exclusive: 'txr_1', inclusive: 'txr_2' }),
}))

import handler from '../pages/api/stripe/subscription'

async function payer(body: Record<string, unknown>) {
  const res = {
    statut: 0, corps: {} as Record<string, unknown>,
    setHeader() { return res },
    status(s: number) { res.statut = s; return res },
    json(b: Record<string, unknown>) { res.corps = b; return res },
  }
  await handler({ method: 'POST', body, headers: {}, cookies: {} } as never, res as never)
  return res
}
const session = () => appels.find(a => a.path === '/v1/checkout/sessions')?.params

const NOEL = Date.parse('2026-12-24T12:00:00+01:00')

describe('coupon de Noël NOEL24', () => {
  test('Premium seulement, jusqu’au 31 janvier 2027 inclus', () => {
    expect(promoFor('NOEL24', 'premium', NOEL)).toMatchObject({ code: 'NOEL24', percentOff: 24, kind: 'noel' })
    expect(promoFor(' noel24 ', 'premium', NOEL)).toMatchObject({ code: 'NOEL24', percentOff: 24, kind: 'noel' })
    expect(promoFor(['NOEL24'], 'premium', NOEL)).toMatchObject({ code: 'NOEL24', percentOff: 24, kind: 'noel' })
    expect(promoFor('NOEL24', 'pro', NOEL)).toBeNull()
    expect(promoFor('NOEL25', 'premium', NOEL)).toBeNull()
    expect(promoFor(undefined, 'premium', NOEL)).toBeNull()
    expect(promoFor('NOEL24', 'premium', Date.parse('2027-01-31T23:59:00+01:00'))).toMatchObject({ code: 'NOEL24', percentOff: 24, kind: 'noel' })
    expect(promoFor('NOEL24', 'premium', Date.parse('2027-02-01T00:00:00+01:00'))).toBeNull()
  })

  test('−24 % sur le prix TTC : 13,68 € au lieu de 18 €, 136,80 € au lieu de 180 €', () => {
    expect(discounted(18, promoFor('NOEL24', 'premium', NOEL))).toBe(13.68)
    expect(discounted(180, promoFor('NOEL24', 'premium', NOEL))).toBe(136.8)
    expect(discounted(18, null)).toBe(18)
  })

  test('le code suit l’offre jusqu’au paiement, rien d’autre', () => {
    expect(subscribePath('premium', 'yearly', 'NOEL24')).toBe('/abonnement?offre=premium&periode=annuel&code=NOEL24')
    expect(subscribePath('premium', 'monthly')).toBe('/abonnement?offre=premium&periode=mensuel')
    expect(subscribePath('premium', 'monthly', '"><script>')).toBe('/abonnement?offre=premium&periode=mensuel')

    // Récapitulatif de l'inscription et de la connexion : le code est lu dans ?next=.
    expect(offerFromNext('/abonnement?offre=premium&periode=annuel&code=NOEL24', NOEL)?.code).toBe('NOEL24')
    expect(offerFromNext('/abonnement?offre=pro&periode=mensuel&code=NOEL24', NOEL)?.code).toBeNull()
    expect(offerFromNext('/abonnement?offre=premium&periode=annuel', NOEL)?.code).toBeNull()
  })

  test('le script Stripe crée le même coupon', async () => {
    const { PROMOS } = await import('../../scripts/stripe-setup.mjs')
    const p = PROMOS.find((x: { code: string }) => x.code === PROMO_NOEL.code)!
    expect(p.couponId).toBe(PROMO_NOEL.couponId)
    expect(p.percentOff).toBe(PROMO_NOEL.percentOff)
    expect(p.product).toBe(PROMO_NOEL.tier)
    expect(p.duration).toBe('once')
    expect(Date.parse(p.until)).toBe(PROMO_NOEL.until)
  })
})

describe('paiement avec le code', () => {
  beforeEach(() => { appels.length = 0; codesStripe = [{ id: 'promo_1' }]; vi.useFakeTimers({ now: NOEL, toFake: ['Date'] }) })

  test('Premium + NOEL24 : la réduction part à Stripe', async () => {
    const res = await payer({ tier: 'premium', period: 'yearly', locale: 'fr', code: 'NOEL24' })
    expect(res.statut).toBe(200)
    expect(session()?.discounts).toEqual([{ promotion_code: 'promo_1' }])
    expect((session()?.metadata as Record<string, string>).promo).toBe('NOEL24')
  })

  test('sans code : rien ne change', async () => {
    const res = await payer({ tier: 'premium', period: 'monthly', locale: 'fr' })
    expect(res.statut).toBe(200)
    expect(session()?.discounts).toBeUndefined()
    expect(appels.some(a => a.path === '/v1/promotion_codes')).toBe(false)
  })

  test('code sur Pro, code inconnu de Stripe ou expiré : refusé, aucun paiement', async () => {
    expect((await payer({ tier: 'pro', period: 'monthly', code: 'NOEL24' })).corps.error).toBe('PROMO')
    codesStripe = []
    expect((await payer({ tier: 'premium', period: 'monthly', code: 'NOEL24' })).corps.error).toBe('PROMO')
    vi.useFakeTimers({ now: Date.parse('2027-02-02T10:00:00+01:00'), toFake: ['Date'] })
    expect((await payer({ tier: 'premium', period: 'monthly', code: 'NOEL24' })).corps.error).toBe('PROMO')
    expect(session()).toBeUndefined()
    vi.useRealTimers()
  })
})
