// Supprimer son compte arrête ses abonnements du site, tout de suite, ou
// ne supprime rien (lib/stripe/accountDeletion.ts, fonction delete-account).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { StripeApiError, type StripeCall } from '../lib/stripe/api'
import { endForDeletion } from '../lib/stripe/accountDeletion'
import { individualSubscriptionChanged } from '../lib/stripe/subscriptions'

const ACCOUNT = { userId: 'user-1', stripe_customer_id: 'cus_1', stripe_livemode: true }
const sub = (id: string, over: Record<string, unknown> = {}) => ({
  id, customer: 'cus_1', status: 'active', livemode: true, metadata: { user_id: 'user-1' },
  items: { data: [{ price: { id: 'p', lookup_key: 'tiroir_web_premium_monthly', recurring: { interval: 'month' } } }] }, ...over,
})
function fake(subs: ReturnType<typeof sub>[], fail?: Error) {
  const deleted: string[] = []
  const calls: string[] = []
  const stripe = (async (method: string, path: string) => {
    calls.push(`${method} ${path}`)
    if (fail) throw fail
    if (path === '/v1/subscriptions') return { data: subs }
    if (method === 'DELETE') deleted.push(path.split('/').at(-1)!)
    return subs.find(s => path.endsWith(s.id))
  }) as unknown as StripeCall
  return { stripe, deleted, calls }
}

describe('suppression de compte', () => {
  test('tous les abonnements en cours arrêtés, doublon et retard de paiement compris', async () => {
    const f = fake([sub('sub_1'), sub('sub_2', { status: 'past_due' }), sub('sub_old', { status: 'canceled' })])
    expect(await endForDeletion(ACCOUNT, { stripe: f.stripe, livemode: true })).toEqual(['sub_1', 'sub_2'])
    expect(f.deleted).toEqual(['sub_1', 'sub_2'])
  })
  test('Business et abonnement d’un autre compte : intacts', async () => {
    const f = fake([
      sub('sub_biz', { items: { data: [{ price: { id: 'price_business' } }] } }),
      sub('sub_autre', { metadata: { user_id: 'user-2' } }),
    ])
    expect(await endForDeletion(ACCOUNT, { stripe: f.stripe, livemode: true })).toEqual([])
    expect(f.deleted).toEqual([])
  })
  test('ancien tarif archivé : reconnu par son produit', async () => {
    const f = fake([sub('sub_1', { items: { data: [{ price: { id: 'p0', product: { metadata: { tier: 'premium' } } } }] } })])
    expect(await endForDeletion(ACCOUNT, { stripe: f.stripe, livemode: true })).toEqual(['sub_1'])
  })
  test('jamais client, ou client de test : Stripe n’est pas appelé', async () => {
    const f = fake([sub('sub_1')])
    expect(await endForDeletion({ ...ACCOUNT, stripe_customer_id: null }, { stripe: f.stripe, livemode: true })).toEqual([])
    expect(await endForDeletion({ ...ACCOUNT, stripe_livemode: false }, { stripe: f.stripe, livemode: true })).toEqual([])
    expect(f.calls).toEqual([])
  })
  test('client effacé chez Stripe : rien à arrêter ; panne : erreur, pas de suppression', async () => {
    const gone = fake([], new StripeApiError('No such customer', 404, 'resource_missing'))
    expect(await endForDeletion(ACCOUNT, { stripe: gone.stripe, livemode: true })).toEqual([])
    const down = fake([], new StripeApiError('panne', 500))
    await expect(endForDeletion(ACCOUNT, { stripe: down.stripe, livemode: true })).rejects.toThrow('panne')
  })
  test('delete-account arrête l’abonnement avant la première suppression', () => {
    const code = readFileSync(join(__dirname, '../../supabase/functions/delete-account/index.ts'), 'utf8')
    const stop = code.indexOf('await endSiteSubscriptions(authHeader)')
    expect(stop).toBeGreaterThan(0)
    expect(stop).toBeLessThan(code.indexOf('.remove('))
    expect(stop).toBeLessThan(code.indexOf('.delete()'))
  })
  test('webhook : la fin arrivée après la suppression est acceptée, un abonnement actif sans compte non', async () => {
    const deps = { stripe: fake([]).stripe, subscribers: { findUser: async () => null, apply: async () => 'x', logActivity: async () => {} } }
    expect(await individualSubscriptionChanged(sub('sub_1', { status: 'canceled', metadata: {} }), deps)).toContain('compte inconnu')
    await expect(individualSubscriptionChanged(sub('sub_1', { metadata: {} }), deps)).rejects.toThrow('sans compte')
  })
})
