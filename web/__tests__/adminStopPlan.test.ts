// Back-office › Comptes : retirer un palier payant n'arrête jamais l'accès
// en laissant courir le paiement (lib/adminStopPlan.ts, /api/admin/pro-accounts).
import type { NextApiRequest, NextApiResponse } from 'next'
import { beforeEach, describe, expect, test, vi } from 'vitest'

const h = vi.hoisted(() => ({
  profile: {} as Record<string, unknown>, rows: [] as Record<string, unknown>[],
  updates: [] as Record<string, unknown>[], logs: [] as Record<string, unknown>[], applied: [] as Record<string, unknown>[],
  posts: [] as Record<string, unknown>[], stripeDown: false, storeError: null as null | { message: string },
}))

vi.mock('@supabase/auth-helpers-nextjs', () => ({
  createServerSupabaseClient: () => ({ auth: { getUser: async () => ({ data: { user: { id: 'admin-1' } } }) } }),
}))
vi.mock('../lib/adminMfa', () => ({ hasSecondFactor: async () => true, MFA_REQUIRED: 'MFA' }))
vi.mock('../lib/supabase', () => ({
  adminSupabase: () => ({
    rpc: async (name: string, args: Record<string, unknown>) => { h.applied.push({ name, ...args }); return { data: 'ok', error: null } },
    from: (table: string) => {
      if (table === 'subscriptions') return { select: () => ({ eq: () => ({ in: async () => ({ data: h.rows, error: h.storeError }) }) }) }
      if (table === 'activity_log') return { insert: async (row: Record<string, unknown>) => { h.logs.push(row); return { error: null } } }
      return {
        select: (columns: string) => ({ eq: () => ({
          single: async () => ({ data: columns === 'is_admin' ? { is_admin: true } : h.profile, error: null }),
          maybeSingle: async () => ({ data: h.profile, error: null }),
        }) }),
        update: (patch: Record<string, unknown>) => ({ eq: async () => { h.updates.push(patch); return { error: null } } }),
      }
    },
  }),
}))
vi.mock('../lib/stripeConfig', async original => ({
  ...(await original<typeof import('../lib/stripeConfig')>()), stripeEnv: () => ({ mode: 'live', secretKey: 'x' }),
}))
vi.mock('../lib/stripe/api', () => ({
  stripeClient: () => async (method: string, _path: string, params: Record<string, unknown> = {}) => {
    if (h.stripeDown) throw new Error('timeout')
    if (method === 'POST') h.posts.push(params)
    return {
      id: 'sub_1', customer: 'cus_1', status: 'active', livemode: true, cancel_at_period_end: method === 'POST',
      metadata: { user_id: 'user-1' },
      items: { data: [{ current_period_end: 1800000000, price: { id: 'p', lookup_key: 'tiroir_web_premium_monthly', recurring: { interval: 'month' } } }] },
    }
  },
}))

import handler from '../pages/api/admin/pro-accounts'
import { stopRoute } from '../lib/adminStopPlan'

const WEB = { plan: 'premium', plan_source: 'web', subscription_status: 'active', stripe_subscription_id: 'sub_1', stripe_customer_id: 'cus_1', stripe_livemode: true }
const APP = { plan: 'pro', plan_source: 'app', subscription_status: null, stripe_subscription_id: null, stripe_customer_id: null, stripe_livemode: null }
const row = (over = {}) => ({ source: 'apple', status: 'active', current_period_end: '2099-02-01T00:00:00Z', cancel_at_period_end: false, ...over })

async function post(plan: string) {
  const out = { status: 0, body: {} as Record<string, unknown> }
  const res = { status(c: number) { out.status = c; return res }, json(b: Record<string, unknown>) { out.body = b; return res }, end() { return res } }
  await handler({ method: 'POST', body: { user_id: 'user-1', action: 'set_plan', plan } } as NextApiRequest, res as unknown as NextApiResponse)
  return out
}

beforeEach(() => {
  Object.assign(h, { profile: {}, rows: [], updates: [], logs: [], applied: [], posts: [], stripeDown: false, storeError: null })
})

describe('« Gratuit » dans le back-office', () => {
  test('abonné du site : paiement arrêté en fin de période, accès gardé jusque-là', async () => {
    h.profile = WEB
    const out = await post('free')
    expect(out).toMatchObject({ status: 200, body: { outcome: 'cancel_scheduled', periodEnd: new Date(1800000000 * 1000).toISOString() } })
    expect(h.posts).toHaveLength(1)
    expect(h.posts[0].cancel_at_period_end).toBe(true)
    expect(h.updates).toHaveLength(0)
    expect(h.applied[0]).toMatchObject({ name: 'apply_stripe_subscription', p_cancel_at_period_end: true })
    expect(h.logs.map(l => l.action)).toContain('admin.subscription_stop')
  })
  test('Stripe ne répond pas : rien ne change', async () => {
    h.profile = WEB; h.stripeDown = true
    expect((await post('free')).status).toBe(502)
    expect(h.updates).toHaveLength(0)
  })
  test('abonné Apple : palier inchangé, lien à envoyer au client', async () => {
    h.profile = APP; h.rows = [row()]
    const out = await post('free')
    expect(out.status).toBe(409)
    expect(out.body).toMatchObject({ manageUrl: 'https://apps.apple.com/account/subscriptions', cancelled: false })
    expect(out.body.error).toContain('1 février 2099')
    expect(h.updates).toHaveLength(0)
  })
  test('abonné Google déjà résilié : rien à faire', async () => {
    h.profile = APP; h.rows = [row({ source: 'google', cancel_at_period_end: true })]
    const out = await post('free')
    expect(out).toMatchObject({ status: 409, body: { cancelled: true } })
    expect(out.body.error).toContain('déjà résilié')
  })
  test('Pro → Premium à la main : refusé tant qu’un Pro est payé', async () => {
    h.profile = { ...WEB, plan: 'pro' }
    expect((await post('premium')).status).toBe(409)
    h.profile = APP; h.rows = [row()]
    expect((await post('premium')).status).toBe(409)
    expect(h.updates).toHaveLength(0)
  })
  test('journal illisible : changement bloqué', async () => {
    h.profile = APP; h.storeError = { message: 'panne' }
    expect((await post('free')).status).toBe(500)
    expect(h.updates).toHaveLength(0)
  })
  test('offert, facture ou abonnement terminé : gratuit tout de suite', async () => {
    h.profile = { ...APP, plan_source: null }
    expect(await post('free')).toMatchObject({ status: 200, body: { ok: true } })
    h.profile = APP; h.rows = [row({ status: 'expired' })]
    expect((await post('free')).status).toBe(200)
    expect(h.updates.map(u => u.plan)).toEqual(['free', 'free'])
    expect(h.posts).toHaveLength(0)
  })
  test('monter un compte reste possible', async () => {
    h.profile = { ...WEB, plan: 'premium' }
    expect((await post('pro')).status).toBe(200)
    expect(h.updates[0].plan).toBe('pro')
  })
})

describe('qui encaisse encore', () => {
  const now = new Date('2027-01-02T00:00:00Z')
  test('période échue sans nouvelle : plus de paiement ; en retard de paiement : Apple réessaie', () => {
    expect(stopRoute(APP, [row({ current_period_end: '2026-12-01T00:00:00Z' })], now).kind).toBe('direct')
    expect(stopRoute(APP, [row({ status: 'past_due', current_period_end: '2026-12-01T00:00:00Z' })], now).kind).toBe('store')
  })
})
