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
    expect(read('components/layout/HeaderApp.tsx')).toMatch(/href="\/abonnement"/)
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
