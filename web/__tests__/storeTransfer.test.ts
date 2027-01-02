import { describe, expect, test } from 'vitest'
import { applyTransfer } from '../../supabase/functions/_shared/storeTransfer'
import { handleRevenueCatWebhook } from '../../supabase/functions/revenuecat-webhook/handler'

// Même compte Apple, autre compte Tiroir : l'abonnement suit (essai
// TestFlight du 02/01/2027, où TRANSFER échouait en 500).
const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const T0 = Date.parse('2027-01-02T08:00:00Z')
type R = Record<string, unknown>

/** Petite base en mémoire : select / update avec eq et in. */
function memory(profiles: R[], subscriptions: R[]) {
  const tables: Record<string, R[]> = { profiles, subscriptions }
  let broken: string | null = null
  const from = (table: string) => {
    const filters: ((r: R) => boolean)[] = []
    let patch: R | null = null
    const run = () => {
      if (broken === table && patch) return { data: null, error: { message: 'panne' } }
      const hit = tables[table].filter(r => filters.every(f => f(r)))
      if (patch) hit.forEach(r => Object.assign(r, patch))
      return { data: hit.map(r => ({ ...r })), error: null }
    }
    const q = {
      select: () => q, update: (p: R) => { patch = p; return q },
      eq: (k: string, v: unknown) => { filters.push(r => r[k] === v); return q },
      in: (k: string, v: unknown[]) => { filters.push(r => v.includes(r[k])); return q },
      maybeSingle: async () => ({ data: run().data?.[0] ?? null, error: null }),
      then: (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok),
    }
    return q
  }
  return { db: { from }, break: (t: string | null) => { broken = t } }
}
const profile = (id: string, over: R = {}): R => ({ id, plan: 'free', plan_source: null, pro_since: null, pro_expires_at: null, subscription_status: null, ...over })
const sub = (user_id: string, over: R = {}): R => ({ user_id, source: 'apple', external_id: '1', tier: 'pro', status: 'active', updated_at: '2027-01-02T07:47:35Z', ...over })
const event = (over: R = {}) => ({ transferred_from: [A], transferred_to: [B], event_timestamp_ms: T0, ...over })

describe('abonnement passé d’un compte à l’autre', () => {
  test('le nouveau compte devient Pro, l’ancien gratuit, le journal suit', async () => {
    const p = [profile(A, { plan: 'pro', plan_source: 'app' }), profile(B)], s = [sub(A)]
    await applyTransfer(memory(p, s).db, event())
    expect(p[0]).toMatchObject({ plan: 'free', plan_source: null })
    expect(p[1]).toMatchObject({ plan: 'pro', plan_source: 'app' })
    expect(s[0].user_id).toBe(B)
  })
  test('aller-retour, et vieux renvoi ignoré', async () => {
    const p = [profile(A, { plan: 'pro', plan_source: 'app' }), profile(B)], s = [sub(A)]
    const { db } = memory(p, s)
    await applyTransfer(db, event())
    await applyTransfer(db, event({ transferred_from: [B], transferred_to: [A], event_timestamp_ms: T0 + 60_000 }))
    await applyTransfer(db, event()) // renvoi tardif du premier
    expect(s[0].user_id).toBe(A)
    expect(p.map(x => x.plan)).toEqual(['pro', 'free'])
  })
  test('panne au milieu : erreur, et le renvoi termine', async () => {
    const p = [profile(A, { plan: 'pro', plan_source: 'app' }), profile(B)], s = [sub(A)]
    const m = memory(p, s)
    m.break('subscriptions')
    await expect(applyTransfer(m.db, event())).rejects.toThrow('panne')
    m.break(null)
    await applyTransfer(m.db, event())
    expect(s[0].user_id).toBe(B)
    expect(p.map(x => x.plan)).toEqual(['free', 'pro'])
  })
  test('comptes payés autrement : jamais touchés', async () => {
    const p = [
      profile(A, { plan: 'pro', plan_source: null, pro_since: '2026-08-01' }),
      profile(B, { plan: 'premium', plan_source: 'web', subscription_status: 'active' }),
    ]
    await applyTransfer(memory(p, [sub(A)]).db, event())
    expect(p.map(x => x.plan)).toEqual(['pro', 'premium'])
  })
  test('identifiants anonymes : rien à faire, réponse 200', async () => {
    const m = memory([profile(B)], [])
    const secret = 'rc_7f3a9c1e5b2d4f6a8c0e1b3d5f7a9c2e4b6d8f0a'
    for (const e of [
      { type: 'TRANSFER', transferred_from: ['$RCAnonymousID:1'], transferred_to: [B] },
      { type: 'INITIAL_PURCHASE', app_user_id: '$RCAnonymousID:1', product_id: 'tiroir_pro_monthly' },
    ]) {
      const req = new Request('https://x.test', { method: 'POST', headers: { Authorization: secret }, body: JSON.stringify({ event: e }) })
      expect((await handleRevenueCatWebhook(req, { secrets: [secret], db: () => m.db })).status).toBe(200)
    }
  })
})
