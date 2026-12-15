import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

// Le cadeau du labyrinthe : un an de Premium, un code personnel par compte
// (décision de Clément, 15/12/2026). Base, Stripe et compte connecté
// simulés : aucun appel réseau, rien n'est écrit nulle part.

const CLE = 'cle-des-tests-labyrinthe-2026'
const COMPTE = '11111111-2222-4333-8444-555555555555'
const AUTRE = '66666666-7777-4888-8999-aaaaaaaaaaaa'
const OUVERT = Date.parse('2026-12-15T12:00:00+01:00')

let connecte: string | null = COMPTE
const cadeaux = new Map<string, { compte: string; code: string; promotion_code_id: string; livemode: boolean }>()
const promos: { id: string; code: string; params: Record<string, unknown>; cle?: string }[] = []
const appels: { method: string; path: string; params: Record<string, unknown> }[] = []

vi.mock('@supabase/auth-helpers-nextjs', () => ({
  createServerSupabaseClient: () => ({ auth: { getUser: async () => ({ data: { user: connecte ? { id: connecte, email: 'joueur@exemple.fr' } : null } }) } }),
}))
vi.mock('../lib/supabase', () => ({
  adminSupabase: () => ({
    from: (table: string) => ({
      select: () => ({
        eq: (_: string, compte: string) => ({
          maybeSingle: async () => table === 'labyrinthe_cadeaux'
            ? { data: cadeaux.get(compte) ?? null, error: null }
            : { data: { stripe_customer_id: `cus_${compte.slice(0, 4)}`, stripe_livemode: false }, error: null },
        }),
      }),
      upsert: async (ligne: { compte: string; code: string; promotion_code_id: string; livemode: boolean }) => {
        if (!cadeaux.has(ligne.compte)) cadeaux.set(ligne.compte, ligne)
        return { error: null }
      },
    }),
    rpc: async () => ({ data: 'OK', error: null }),
  }),
}))
vi.mock('../lib/stripe/api', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/stripe/api')>()),
  priceIdFor: async () => 'price_premium_annuel',
  stripeClient: () => async (method: string, path: string, params: Record<string, unknown> = {}, opts: { idempotencyKey?: string } = {}) => {
    appels.push({ method, path, params })
    if (path === '/v1/promotion_codes' && method === 'POST') {
      // Comme Stripe : même clé d'idempotence, même objet.
      const deja = promos.find(p => p.cle && p.cle === opts.idempotencyKey)
      if (deja) return { id: deja.id }
      const p = { id: `promo_${promos.length + 1}`, code: String(params.code), params, cle: opts.idempotencyKey }
      promos.push(p)
      return { id: p.id }
    }
    if (path === '/v1/promotion_codes') return { data: promos.filter(p => p.code === params.code) }
    if (path.startsWith('/v1/customers')) return { id: 'cus_x' }
    return { url: 'https://checkout.stripe.test/s', id: 'cs_1' }
  },
}))
vi.mock('../lib/stripeConfig', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/stripeConfig')>()),
  stripeEnv: () => ({ secretKey: 'sk_test_factice', mode: 'test', webhookSecret: 'w' }),
  missingVatConfig: () => null,
  stripeTaxRates: () => ({ exclusive: 'txr_1', inclusive: 'txr_2' }),
}))

import { CODE_LABYRINTHE, promoFor } from '../lib/promoNoel'
import { codeDuCompte, COUPON_ENV, couponLabyrinthe } from '../lib/labyrintheCadeau'
import { LABYRINTHE_COOKIE, labyrintheCookieValue } from '../lib/labyrintheCle'
import { LABYRINTHE_FERMETURE } from '../lib/labyrintheFermeture'
import cadeauHandler from '../pages/api/labyrinthe/cadeau'
import paiementHandler from '../pages/api/stripe/subscription'

function fauxRes() {
  const res = {
    statut: 0, corps: {} as Record<string, unknown>,
    setHeader() { return res },
    status(s: number) { res.statut = s; return res },
    json(b: Record<string, unknown>) { res.corps = b; return res },
    end() { return res },
  }
  return res
}

async function franchir(cookie: string | null = labyrintheCookieValue(CLE)) {
  const res = fauxRes()
  await cadeauHandler({ method: 'POST', headers: {}, cookies: cookie ? { [LABYRINTHE_COOKIE]: cookie } : {} } as never, res as never)
  return res
}

async function payer(body: Record<string, unknown>) {
  const res = fauxRes()
  await paiementHandler({ method: 'POST', body, headers: {}, cookies: {} } as never, res as never)
  return res
}
const session = () => appels.find(a => a.path === '/v1/checkout/sessions')?.params

let avant: NodeJS.ProcessEnv
beforeEach(() => {
  avant = { ...process.env }
  process.env.LABYRINTHE_CLE = CLE
  process.env[COUPON_ENV] = 'coupon_labyrinthe_test'
  connecte = COMPTE
  cadeaux.clear(); promos.length = 0; appels.length = 0
  vi.useFakeTimers({ now: OUVERT, toFake: ['Date'] })
})
afterEach(() => { process.env = avant; vi.useRealTimers() })

describe('le code personnel', () => {
  test('PORTE + 8 signes, le même pour un compte, un autre pour chaque compte et chaque mode', () => {
    const code = codeDuCompte(COMPTE, 'test', CLE)!
    expect(code).toMatch(CODE_LABYRINTHE)
    expect(codeDuCompte(COMPTE, 'test', CLE)).toBe(code)
    expect(codeDuCompte(AUTRE, 'test', CLE)).not.toBe(code)
    expect(codeDuCompte(COMPTE, 'live', CLE)).not.toBe(code)
    expect(codeDuCompte(COMPTE, 'test', '')).toBeNull()
  })

  test('reconnu pour Premium à l’année seulement, jusqu’au 31 janvier 2027', () => {
    const code = codeDuCompte(COMPTE, 'test', CLE)!
    expect(promoFor(code, 'premium', OUVERT, 'yearly')).toMatchObject({ code, percentOff: 100, kind: 'labyrinthe' })
    expect(promoFor(code.toLowerCase(), 'premium', OUVERT, 'yearly')?.code).toBe(code)
    expect(promoFor(code, 'premium', OUVERT, 'monthly')).toBeNull()
    expect(promoFor(code, 'premium', OUVERT)).toBeNull()
    expect(promoFor(code, 'pro', OUVERT, 'yearly')).toBeNull()
    expect(promoFor(code, 'premium', Date.parse('2027-02-01T00:00:00+01:00'), 'yearly')).toBeNull()
    expect(promoFor('PORTE0O1I2345', 'premium', OUVERT, 'yearly')).toBeNull()
  })

  test('l’identifiant du coupon vient de la variable d’environnement, jamais du code', () => {
    expect(COUPON_ENV).toBe('STRIPE_COUPON_LABYRINTHE')
    expect(couponLabyrinthe({ STRIPE_COUPON_LABYRINTHE: ' abc ' })).toBe('abc')
    expect(couponLabyrinthe({})).toBeNull()
  })
})

describe('franchir la porte : /api/labyrinthe/cadeau', () => {
  test('un code Stripe utilisable une fois, réservé au client du compte, rattaché au coupon', async () => {
    const res = await franchir()
    expect(res.statut).toBe(200)
    const code = codeDuCompte(COMPTE, 'test', CLE)
    expect(res.corps).toEqual({ code, lien: `/abonnement?offre=premium&periode=annuel&code=${code}` })
    expect(promos).toHaveLength(1)
    expect(promos[0].params).toMatchObject({ coupon: 'coupon_labyrinthe_test', code, max_redemptions: 1, customer: `cus_${COMPTE.slice(0, 4)}` })
    expect(cadeaux.get(COMPTE)).toEqual({ compte: COMPTE, code, promotion_code_id: 'promo_1', livemode: false })
  })

  test('un seul code par compte : le second passage rend le même, sans rien créer', async () => {
    const premier = await franchir()
    appels.length = 0
    const second = await franchir()
    expect(second.corps).toEqual(premier.corps)
    expect(appels.filter(a => a.method === 'POST' && a.path === '/v1/promotion_codes')).toHaveLength(0)
    expect(cadeaux.size).toBe(1)
  })

  test('deux comptes, deux codes', async () => {
    const a = await franchir()
    connecte = AUTRE
    const b = await franchir()
    expect(b.corps.code).not.toBe(a.corps.code)
    expect(cadeaux.size).toBe(2)
  })

  test('sans compte connecté : 401, rien n’est créé', async () => {
    connecte = null
    expect((await franchir()).statut).toBe(401)
    expect(promos).toHaveLength(0)
  })

  test('sans cookie du labyrinthe, ou une fois refermé : introuvable', async () => {
    expect((await franchir(null)).statut).toBe(404)
    vi.setSystemTime(Date.parse(LABYRINTHE_FERMETURE))
    expect((await franchir()).statut).toBe(404)
    expect(promos).toHaveLength(0)
  })

  test('coupon pas encore configuré : pas de cadeau (l’écran retombe sur NOEL24)', async () => {
    delete process.env[COUPON_ENV]
    expect((await franchir()).corps.error).toBe('CADEAU_FERME')
    expect(promos).toHaveLength(0)
  })
})

describe('activer l’année offerte : /api/stripe/subscription', () => {
  test('son propre code : la réduction part à Stripe, sans carte demandée', async () => {
    const { code } = (await franchir()).corps as { code: string }
    const res = await payer({ tier: 'premium', period: 'yearly', locale: 'fr', code })
    expect(res.statut).toBe(200)
    expect(session()?.discounts).toEqual([{ promotion_code: 'promo_1' }])
    expect(session()?.payment_method_collection).toBe('if_required')
  })

  test('le code d’un autre compte, ou sur le mois : refusé, aucun paiement', async () => {
    const { code } = (await franchir()).corps as { code: string }
    connecte = AUTRE
    expect((await payer({ tier: 'premium', period: 'yearly', code })).corps.error).toBe('PROMO')
    connecte = COMPTE
    expect((await payer({ tier: 'premium', period: 'monthly', code })).corps.error).toBe('PROMO')
    // Le coupon n'est restreint à aucun produit dans Stripe : Pro et Business refusés ici.
    expect((await payer({ tier: 'pro', period: 'yearly', code })).corps.error).toBe('PROMO')
    expect((await payer({ tier: 'business', period: 'yearly', code })).corps.error).toMatch(/^(PLAN|PROMO)$/)
    expect(session()).toBeUndefined()
  })
})
