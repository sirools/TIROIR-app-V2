// « Mon abonnement » (/abonnement) : un compte abonné voit son abonnement,
// jamais la grille des prix ; un compte gratuit garde les offres.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { STORE_MANAGE_URL, subscriptionFromProfile, subscriptionView, type ProfileRow } from '../lib/subscriptionState'
import { isTranslated } from '../lib/localeRouting'
import fr from '../locales/account/fr'
import en from '../locales/account/en'
import es from '../locales/account/es'
import de from '../locales/account/de'

const FREE: ProfileRow = {
  plan: 'free', pro_expires_at: null, pro_invoice_ref: null, plan_source: null,
  subscription_status: null, subscription_period_end: null, subscription_cancel_at_period_end: null, stripe_customer_id: null,
}
const TODAY = '2026-12-06'

describe('ce que /abonnement montre', () => {
  test('abonné : son abonnement, avec ou sans offre dans l’adresse (le lien du menu n’en porte pas)', () => {
    expect(subscriptionView({ signedIn: true, paid: true, offer: false })).toBe('mine')
    expect(subscriptionView({ signedIn: true, paid: true, offer: true })).toBe('mine')
  })
  test('compte gratuit : les offres, ou le paiement de l’offre choisie', () => {
    expect(subscriptionView({ signedIn: true, paid: false, offer: false })).toBe('offers')
    expect(subscriptionView({ signedIn: true, paid: false, offer: true })).toBe('checkout')
  })
  test('visiteur : les offres, ou la création de compte', () => {
    expect(subscriptionView({ signedIn: false, paid: false, offer: false })).toBe('offers')
    expect(subscriptionView({ signedIn: false, paid: false, offer: true })).toBe('signup')
  })
})

describe('état de l’abonnement', () => {
  test('gratuit', () => {
    expect(subscriptionFromProfile(FREE, TODAY)).toMatchObject({ plan: 'free', source: null, periodEnd: null })
  })
  test('abonnement du site : statut, échéance et résiliation programmée viennent de Stripe', () => {
    const row = { ...FREE, plan: 'premium', plan_source: 'web', subscription_status: 'active', subscription_period_end: '2027-01-06T10:00:00Z', stripe_customer_id: 'cus_1' }
    expect(subscriptionFromProfile(row, TODAY)).toEqual({
      plan: 'premium', source: 'web', status: 'active', periodEnd: '2027-01-06T10:00:00Z', cancelAtPeriodEnd: false, store: null, canManage: true,
    })
    expect(subscriptionFromProfile({ ...row, subscription_cancel_at_period_end: true }, TODAY).cancelAtPeriodEnd).toBe(true)
  })
  test('achat dans l’app : store et échéance lus dans le journal, abonnement vivant seulement', () => {
    const row = { ...FREE, plan: 'pro', plan_source: 'app' }
    expect(subscriptionFromProfile(row, TODAY)).toMatchObject({ plan: 'pro', source: 'app', store: null, periodEnd: null })
    const state = subscriptionFromProfile(row, TODAY, [
      { source: 'google', status: 'expired', current_period_end: '2026-05-01T00:00:00Z', cancel_at_period_end: false },
      { source: 'apple', status: 'active', current_period_end: '2027-02-01T00:00:00Z', cancel_at_period_end: true },
      { source: 'stripe', status: 'active', current_period_end: '2028-01-01T00:00:00Z', cancel_at_period_end: false },
    ])
    expect(state).toMatchObject({ source: 'app', store: 'apple', periodEnd: '2027-02-01T00:00:00Z', cancelAtPeriodEnd: true })
  })
  test('Pro sur facture : valable jusqu’à son terme, gratuit ensuite', () => {
    const row = { ...FREE, plan: 'pro', pro_invoice_ref: 'F-2026-01', pro_expires_at: '2027-03-01' }
    expect(subscriptionFromProfile(row, TODAY)).toMatchObject({ plan: 'pro', source: 'invoice', periodEnd: '2027-03-01' })
    expect(subscriptionFromProfile(row, '2027-03-02')).toMatchObject({ plan: 'free', source: null })
  })
  test('liens de résiliation des stores', () => {
    expect(STORE_MANAGE_URL.apple).toMatch(/^https:\/\/apps\.apple\.com\//)
    expect(STORE_MANAGE_URL.google).toMatch(/^https:\/\/play\.google\.com\//)
  })
})

describe('page', () => {
  const read = (path: string) => readFileSync(join(__dirname, '..', path), 'utf8')
  test('la vue abonné ne montre aucun prix', () => {
    const view = read('components/billing/MySubscription.tsx')
    expect(view).not.toMatch(/formatEur|OfferRecap\b(?!')|withVat|amount/)
    expect(view).toMatch(/\/api\/stripe\/portal/)
  })
  test('le lien « Abonnement » du menu mène à /abonnement, servi dans les quatre langues', () => {
    expect(read('components/layout/AccountMenu.tsx')).toMatch(/href="\/abonnement"/)
    for (const locale of ['fr', 'en', 'es', 'de'] as const) expect(isTranslated(locale, '/abonnement')).toBe(true)
  })
  test('textes dans les quatre langues, mêmes clés et mêmes marqueurs', () => {
    const keys = Object.keys(fr.subscription).sort()
    const marks = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join()
    for (const copy of [en, es, de]) {
      expect(Object.keys(copy.subscription).sort()).toEqual(keys)
      for (const key of keys as (keyof typeof fr.subscription)[]) {
        expect(marks(copy.subscription[key]), key).toBe(marks(fr.subscription[key]))
      }
    }
  })
})

// ── Résiliation d'un abonnement du site, depuis la page ──────────────
import { CancelError, setCancellation, type CancelAccount } from '../lib/stripe/cancel'
import type { StripeCall } from '../lib/stripe/api'
import type { IndividualSubscription } from '../lib/stripe/subscriptions'

describe('résiliation sur le site', () => {
  const ACCOUNT: CancelAccount = {
    userId: 'user-1', plan_source: 'web', subscription_status: 'active',
    stripe_subscription_id: 'sub_1', stripe_customer_id: 'cus_1', stripe_livemode: false,
  }
  /** Faux Stripe : un abonnement en mémoire, et le relevé des appels. */
  function setup(over: Record<string, unknown> = {}) {
    let sub: Record<string, unknown> = {
      id: 'sub_1', customer: 'cus_1', status: 'active', livemode: false, cancel_at_period_end: false, cancel_at: null,
      metadata: { user_id: 'user-1' },
      items: { data: [{ current_period_end: 1800000000, price: { id: 'price_x', lookup_key: 'tiroir_web_premium_monthly', recurring: { interval: 'month' } } }] },
      ...over,
    }
    const calls: { method: string; path: string; params: Record<string, unknown> }[] = []
    const stripe = (async (method: string, path: string, params: Record<string, unknown> = {}) => {
      calls.push({ method, path, params })
      if (method === 'POST') {
        if ('cancel_at_period_end' in params) sub = { ...sub, cancel_at_period_end: params.cancel_at_period_end, cancel_at: null }
        if (params.cancel_at === '') sub = { ...sub, cancel_at: null }
      }
      return sub
    }) as unknown as StripeCall
    const applied: IndividualSubscription[] = []
    const logged: string[] = []
    const deps = {
      stripe, livemode: false,
      subscribers: {
        apply: async (_user: string, s: IndividualSubscription) => { applied.push(s); return 'ok' },
        logActivity: async (_user: string, action: string) => { logged.push(action) },
      },
    }
    const posts = () => calls.filter(c => c.method === 'POST')
    return { deps, calls, posts, applied, logged }
  }

  test('résilier : fin de période seulement, jamais de suppression, état appliqué au compte', async () => {
    const { deps, calls, posts, applied, logged } = setup()
    const result = await setCancellation(ACCOUNT, true, deps)
    expect(result).toEqual({ cancelAtPeriodEnd: true, periodEnd: new Date(1800000000 * 1000).toISOString(), status: 'active' })
    expect(posts()).toHaveLength(1)
    expect(posts()[0].path).toBe('/v1/subscriptions/sub_1')
    expect(posts()[0].params.cancel_at_period_end).toBe(true)
    expect(calls.some(c => c.method === 'DELETE')).toBe(false)
    expect(applied.at(-1)).toMatchObject({ id: 'sub_1', cancelAtPeriodEnd: true, status: 'active', tier: 'premium' })
    expect(logged).toEqual(['subscription.cancel_scheduled'])
  })
  test('rejouable : déjà résilié, Stripe n’est pas rappelé', async () => {
    const { deps, posts, logged } = setup({ cancel_at_period_end: true })
    expect((await setCancellation(ACCOUNT, true, deps)).cancelAtPeriodEnd).toBe(true)
    expect(posts()).toHaveLength(0)
    expect(logged).toEqual([])
  })
  test('reprendre : drapeau baissé, ou date de fin vidée si le portail l’avait posée', async () => {
    const flag = setup({ cancel_at_period_end: true })
    expect((await setCancellation(ACCOUNT, false, flag.deps)).cancelAtPeriodEnd).toBe(false)
    expect(flag.posts()[0].params.cancel_at_period_end).toBe(false)
    expect(flag.logged).toEqual(['subscription.resumed'])

    const dated = setup({ cancel_at: 1800000000 })
    expect((await setCancellation(ACCOUNT, false, dated.deps)).cancelAtPeriodEnd).toBe(false)
    expect(dated.posts()[0].params.cancel_at).toBe('')
  })
  test('refus sans appel à Stripe : achat dans l’app, facture, pas d’abonnement en cours, autre mode', async () => {
    for (const [account, code] of [
      [{ ...ACCOUNT, plan_source: 'app' }, 'NOT_WEB'],
      [{ ...ACCOUNT, plan_source: null }, 'NOT_WEB'],
      [{ ...ACCOUNT, subscription_status: 'canceled' }, 'NO_SUBSCRIPTION'],
      [{ ...ACCOUNT, stripe_subscription_id: null }, 'NO_SUBSCRIPTION'],
      [{ ...ACCOUNT, stripe_livemode: true }, 'NO_SUBSCRIPTION'],
    ] as const) {
      const { deps, calls } = setup()
      await expect(setCancellation(account, true, deps)).rejects.toMatchObject({ code })
      expect(calls).toHaveLength(0)
    }
  })
  test('refus sans écriture : l’abonnement relu n’est pas celui du compte, ou n’est plus en cours', async () => {
    for (const [over, code] of [
      [{ customer: 'cus_autre' }, 'MISMATCH'],
      [{ metadata: { user_id: 'user-2' } }, 'MISMATCH'],
      [{ status: 'canceled' }, 'NO_SUBSCRIPTION'],
      [{ items: { data: [{ price: { id: 'price_business' } }] } }, 'NO_SUBSCRIPTION'],
    ] as const) {
      const { deps, posts, applied } = setup(over)
      await expect(setCancellation(ACCOUNT, true, deps)).rejects.toBeInstanceOf(CancelError)
      await expect(setCancellation(ACCOUNT, true, deps)).rejects.toMatchObject({ code })
      expect(posts()).toHaveLength(0)
      expect(applied).toHaveLength(0)
    }
  })
  test('la route ne vise que le compte de la session, et la page demande confirmation', () => {
    const read = (path: string) => readFileSync(join(__dirname, '..', path), 'utf8')
    const route = read('pages/api/stripe/cancel.ts')
    expect(route).toMatch(/auth\.getUser\(\)/)
    expect(route).toMatch(/\.eq\('id', user\.id\)/)
    expect(route).not.toMatch(/req\.body\?\.(user|subscription|customer)/i)
    const view = read('components/billing/MySubscription.tsx')
    expect(view).toMatch(/role="alertdialog"/)
    // Un seul appel à la résiliation, depuis le bouton de confirmation.
    expect(view.match(/setCancelled\(true\)/g)).toHaveLength(1)
  })
})

describe('Premium à vie offert (brief du 17/12/2026)', () => {
  const gift = { ...FREE, plan: 'premium', plan_source: 'gift' }

  test('origine « offert », sans échéance, rien à gérer chez Stripe ni chez les stores', () => {
    for (const today of [TODAY, '2028-12-17']) {
      const state = subscriptionFromProfile(gift, today)
      expect(state).toMatchObject({ plan: 'premium', source: 'gift', periodEnd: null, cancelAtPeriodEnd: false, store: null, canManage: false })
    }
  })

  test('textes présents dans les quatre langues du site', () => {
    for (const copy of [fr, en, es, de]) {
      expect(copy.subscription.sourceGift).toBeTruthy()
      expect(copy.subscription.manageGift).toBeTruthy()
    }
  })
})
