// API assureurs : chaque accès est noté, visible de l'assuré, sans IP en clair.
import { describe, expect, test } from 'vitest'
import { body, makeWorld } from './insurersFixture'
import { parseConsentInput, widens } from '../lib/insurersAccount'

describe('journal des accès', () => {
  test('une ligne par assuré listé, par lecture, par rapport', async () => {
    const w = makeWorld()
    const { key: a, record } = w.addKey('a')
    const c1 = w.grant('a', w.user, [w.c1.id])
    const c2 = w.grant('a', w.otherUser, [w.cOther.id])
    await w.call(a, 'GET', 'policyholders')
    await w.call(a, 'GET', `policyholders/${c1.id}/inventory`)
    const claim = body(await w.call(a, 'POST', `policyholders/${c1.id}/claims`, {
      loss_date: '2026-12-01', loss_type: 'fire', object_ids: [w.objects.scie.id, w.objects.rabot.id],
    }))
    await w.call(a, 'GET', `claims/${claim.id}`)
    await w.call(a, 'GET', `claims/${claim.id}.pdf`)

    expect(w.log.map(l => [l.action, l.consent_id, l.object_count, l.status_code])).toEqual([
      ['list_policyholders', c1.id, null, 200],
      ['list_policyholders', c2.id, null, 200],
      ['read_inventory', c1.id, 3, 200],
      ['create_claim', c1.id, 2, 201],
      ['read_claim', c1.id, 2, 200],
      ['read_claim_pdf', c1.id, 2, 200],
    ])
    for (const l of w.log) {
      expect(l.key_id).toBe(record.id)
      expect(l.ip_hash).toMatch(/^[0-9a-f]{32}$/)
      expect(JSON.stringify(l)).not.toContain('203.0.113.7')
    }
    expect(w.log.find(l => l.action === 'create_claim')?.resource_id).toBe(claim.id)
  })

  test('une liste vide est aussi notée (sans assuré)', async () => {
    const w = makeWorld()
    await w.call(w.addKey('a').key, 'GET', 'policyholders')
    expect(w.log).toEqual([expect.objectContaining({ action: 'list_policyholders', user_id: null, object_count: 0 })])
  })

  test('clé refusée ou limite dépassée : rien chez les assurés', async () => {
    const w = makeWorld()
    w.grant('a', w.user, [w.c1.id])
    const { key } = w.addKey('a', { limit: 1 })
    await w.call(key, 'GET', 'policyholders')
    const before = w.log.length
    await w.call(key, 'GET', 'policyholders')
    await w.call('tir_live_aaaaaaaa_' + 'a'.repeat(43), 'GET', 'policyholders')
    expect(w.log.length).toBe(before)
  })
})

describe('consentement côté assuré', () => {
  const base = { insurer_id: '00000000-0000-4000-8000-000000000001', display_name: 'Camille', collection_ids: ['00000000-0000-4000-8000-000000000002'], accepted: true }

  test('champs requis', () => {
    expect(parseConsentInput({ ...base, insurer_id: null }, true)).toEqual({ ok: false, error: 'assureurRequis' })
    expect(parseConsentInput({ ...base, display_name: '  ' }, true)).toEqual({ ok: false, error: 'nomRequis' })
    expect(parseConsentInput({ ...base, collection_ids: [] }, true)).toEqual({ ok: false, error: 'collectionsRequises' })
    expect(parseConsentInput({ ...base, collection_ids: [], include_unfiled: true }, true).ok).toBe(true)
    expect(parseConsentInput({ ...base, insurer_id: undefined }, false).ok).toBe(true)
  })

  test('les cases ne sont jamais cochées par défaut', () => {
    const r = parseConsentInput({ insurer_id: base.insurer_id, display_name: 'C', collection_ids: base.collection_ids }, true)
    expect(r.ok && r.input).toMatchObject({ include_unfiled: false, share_purchase_prices: false, accepted: false })
  })

  test('élargir le partage demande un nouvel accord ; le réduire, non', () => {
    const before = { collection_ids: ['c1', 'c2'], include_unfiled: false, share_purchase_prices: false }
    const input = (o: Partial<{ collection_ids: string[]; include_unfiled: boolean; share_purchase_prices: boolean }>) => ({
      insurer_id: null, display_name: 'C', policy_ref: null, accepted: false,
      collection_ids: ['c1', 'c2'], include_unfiled: false, share_purchase_prices: false, ...o,
    })
    expect(widens(null, input({}))).toBe(true)
    expect(widens(before, input({ collection_ids: ['c1'] }))).toBe(false)
    expect(widens(before, input({ collection_ids: ['c1', 'c3'] }))).toBe(true)
    expect(widens(before, input({ include_unfiled: true }))).toBe(true)
    expect(widens(before, input({ share_purchase_prices: true }))).toBe(true)
  })
})
