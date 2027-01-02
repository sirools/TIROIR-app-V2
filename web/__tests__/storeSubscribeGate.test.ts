import { describe, expect, test } from 'vitest'
import { storeSubscribeGate, subscriptionOwner } from '../../mobile/src/lib/plan'

// Écran d'abonnement de l'app : jamais un deuxième abonnement payé
// (audit du 09/11/2026). Le webhook RevenueCat ignore un achat des stores
// sur un compte payé ailleurs : l'app ne doit donc pas le proposer.
const TODAY = '2026-11-09'

describe('storeSubscribeGate', () => {
  test('gratuit : Premium et Pro', () => {
    expect(storeSubscribeGate({ plan: 'free' }, TODAY)).toBe('all')
    expect(storeSubscribeGate(null, TODAY)).toBe('all')
  })

  test('Premium acheté dans l’app : seulement la montée en Pro', () => {
    expect(storeSubscribeGate({ plan: 'premium', plan_source: 'app' }, TODAY)).toBe('pro_only')
  })

  test('déjà payé ailleurs ou déjà Pro : aucun abonnement', () => {
    expect(storeSubscribeGate({ plan: 'premium', plan_source: 'web' }, TODAY)).toBe('none')
    expect(storeSubscribeGate({ plan: 'pro', plan_source: 'web' }, TODAY)).toBe('none')
    expect(storeSubscribeGate({ plan: 'pro', plan_source: 'app' }, TODAY)).toBe('none')
    // Compte offert à la main, Pro sur facture, ancien abonné sans source.
    expect(storeSubscribeGate({ plan: 'premium', plan_source: null }, TODAY)).toBe('none')
    expect(storeSubscribeGate({ plan: 'pro', plan_source: null, pro_expires_at: null }, TODAY)).toBe('none')
    expect(storeSubscribeGate({ plan: 'pro', plan_source: null, pro_expires_at: '2030-02-16' }, TODAY)).toBe('none')
  })

  test('Pro sur facture échu : redevenu gratuit, peut s’abonner', () => {
    expect(storeSubscribeGate({ plan: 'pro', plan_source: null, pro_expires_at: '2026-11-08' }, TODAY)).toBe('all')
  })
})

// Chaque abonné peut résilier, là où il paie (version 4.4.2).
describe('subscriptionOwner', () => {
  test('acheté dans l’app, Premium comme Pro : le store', () => {
    expect(subscriptionOwner({ plan: 'premium', plan_source: 'app' }, TODAY)).toBe('store')
    expect(subscriptionOwner({ plan: 'pro', plan_source: 'app' }, TODAY)).toBe('store')
    expect(subscriptionOwner({ plan: 'premium', plan_source: null }, TODAY)).toBe('store')
  })
  test('pris sur le site : le site, même depuis un iPhone', () => {
    expect(subscriptionOwner({ plan: 'premium', plan_source: 'web' }, TODAY)).toBe('web')
    expect(subscriptionOwner({ plan: 'pro', plan_source: 'web' }, TODAY)).toBe('web')
  })
  test('Pro sur facture ou offert : rien à résilier ; gratuit : rien', () => {
    expect(subscriptionOwner({ plan: 'pro', plan_source: null }, TODAY)).toBe('invoice')
    expect(subscriptionOwner({ plan: 'pro', plan_source: null, pro_expires_at: '2026-11-08' }, TODAY)).toBeNull()
    expect(subscriptionOwner({ plan: 'free' }, TODAY)).toBeNull()
  })
})
