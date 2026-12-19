import { describe, expect, test } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { parseBulkAuction, planShareAuctions, wholePrice, type AuctionableObject, type BulkAuctionInput } from '../lib/shareAuctions'
import { auctionFromShare } from '../lib/auctionServer'

const NOW = Date.parse('2026-12-19T12:00:00Z')
const obj = (p: Partial<AuctionableObject> & { id: string }): AuctionableObject => ({ title: 'Veste', status: 'owned', quantity: 1, sale_price: 130, sale_price_lot: null, ...p })
const input = (p: Partial<BulkAuctionInput> = {}): BulkAuctionInput => ({ percent: 50, reserveAtSalePrice: true, fallbackStart: null, endsAt: null, days: 3, ...p })

describe('formulaire « Tout mettre aux enchères »', () => {
  test('valeurs acceptées', () => {
    const r = parseBulkAuction({ percent: 50, reserveAtSalePrice: true, days: 3 }, NOW)
    expect(r).toEqual({ ok: true, value: { percent: 50, reserveAtSalePrice: true, fallbackStart: null, endsAt: null, days: 3 } })
    const d = parseBulkAuction({ percent: 30, endsAt: '2026-12-21T18:00:00Z', days: 99 }, NOW)
    expect(d.ok && d.value.endsAt).toBe('2026-12-21T18:00:00.000Z')
  })
  test('valeurs refusées', () => {
    expect(parseBulkAuction({ percent: 5, days: 3 }, NOW)).toEqual({ ok: false, error: 'percent' })
    expect(parseBulkAuction({ percent: 101, days: 3 }, NOW)).toEqual({ ok: false, error: 'percent' })
    expect(parseBulkAuction({ percent: 50, days: 2 }, NOW)).toEqual({ ok: false, error: 'days' })
    expect(parseBulkAuction({ percent: 50, days: 3, endsAt: '2026-12-19T12:10:00Z' }, NOW)).toEqual({ ok: false, error: 'endsAt' })
    expect(parseBulkAuction({ percent: 50, days: 3, endsAt: '2027-03-01T12:00:00Z' }, NOW)).toEqual({ ok: false, error: 'endsAt' })
    expect(parseBulkAuction({ percent: 50, days: 3, fallbackStart: 'abc' }, NOW)).toEqual({ ok: false, error: 'fallbackStart' })
  })
})

describe('une enchère par objet', () => {
  test('prix de départ en % du prix de vente, réserve au prix de vente', () => {
    const { create } = planShareAuctions([obj({ id: 'a', sale_price: 130 }), obj({ id: 'b', sale_price: 7 })], new Set(), input())
    expect(create).toEqual([
      { id: 'a', title: 'Veste', startPrice: 65, reservePrice: 130 },
      { id: 'b', title: 'Veste', startPrice: 4, reservePrice: 7 },
    ])
  })
  test('sans réserve, ou à 100 % : pas de réserve', () => {
    expect(planShareAuctions([obj({ id: 'a' })], new Set(), input({ reserveAtSalePrice: false })).create[0].reservePrice).toBeNull()
    expect(planShareAuctions([obj({ id: 'a' })], new Set(), input({ percent: 100 })).create[0]).toMatchObject({ startPrice: 130, reservePrice: null })
  })
  test('au moins 1 €, lot au prix du lot', () => {
    expect(planShareAuctions([obj({ id: 'a', sale_price: 1 })], new Set(), input({ percent: 10 })).create[0].startPrice).toBe(1)
    expect(wholePrice(obj({ id: 'l', quantity: 3, sale_price: 10 }))).toBe(30)
    expect(wholePrice(obj({ id: 'l', quantity: 3, sale_price: 10, sale_price_lot: 25 }))).toBe(25)
  })
  test('laissés de côté : vendu, donné, perdu, déjà aux enchères, sans prix', () => {
    const { create, skipped } = planShareAuctions([
      obj({ id: 's', status: 'sold' }), obj({ id: 'g', status: 'given' }), obj({ id: 'r' }), obj({ id: 'n', sale_price: null }), obj({ id: 'ok' }),
    ], new Set(['r']), input())
    expect(create.map(c => c.id)).toEqual(['ok'])
    expect(skipped).toEqual([{ id: 's', reason: 'unavailable' }, { id: 'g', reason: 'unavailable' }, { id: 'r', reason: 'running' }, { id: 'n', reason: 'noPrice' }])
  })
  test('sans prix : prix de départ commun s’il est donné', () => {
    expect(planShareAuctions([obj({ id: 'n', sale_price: null })], new Set(), input({ fallbackStart: 20 })).create[0]).toMatchObject({ startPrice: 20, reservePrice: null })
  })
  test('titre nettoyé et borné', () => {
    expect(planShareAuctions([obj({ id: 'a', title: '  Veste   en  jean ' })], new Set(), input()).create[0].title).toBe('Veste en jean')
    expect(planShareAuctions([obj({ id: 'a', title: 'x'.repeat(200) })], new Set(), input()).create[0].title).toHaveLength(80)
  })
})

// Base factice : share_links et auctions, lus par .from().select().eq().maybeSingle().
function fakeAdmin(link: Record<string, unknown> | null, auction: Record<string, unknown> | null): SupabaseClient {
  return {
    from: (table: string) => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: table === 'share_links' ? link : auction }) }) }),
    }),
  } as unknown as SupabaseClient
}
const HASH = 'a'.repeat(64)
const link = (p: Record<string, unknown> = {}) => ({ user_id: 'u1', object_ids: ['o1', 'o2'], options: { password_protected: true, password_hash: HASH }, expires_at: null, is_archived: false, ...p })
const auction = (p: Record<string, unknown> = {}) => ({ id: 'x', user_id: 'u1', token: 'abc123def456', title: 'Veste', object_ids: ['o1'], start_price: 65, reserve_price: null, currency: 'EUR', password_hash: HASH, ends_at: '2026-12-22T00:00:00Z', cancelled_at: null, handed_over_at: null, created_at: '2026-12-19T00:00:00Z', ...p })
const unlocked = () => true

describe('entrer dans une enchère depuis le partage, sans retaper la clé', () => {
  test('partage ouvert, même clé, même propriétaire, objet du partage : oui', async () => {
    expect(await auctionFromShare(fakeAdmin(link(), auction()), 'jeton1', 'abc123def456', unlocked)).not.toBeNull()
  })
  test('partage pas ouvert avec sa clé : non', async () => {
    expect(await auctionFromShare(fakeAdmin(link(), auction()), 'jeton1', 'abc123def456', () => false)).toBeNull()
  })
  test('clé différente, autre propriétaire, objet hors du partage : non', async () => {
    expect(await auctionFromShare(fakeAdmin(link(), auction({ password_hash: 'b'.repeat(64) })), 'jeton1', 'abc123def456', unlocked)).toBeNull()
    expect(await auctionFromShare(fakeAdmin(link(), auction({ user_id: 'u2' })), 'jeton1', 'abc123def456', unlocked)).toBeNull()
    expect(await auctionFromShare(fakeAdmin(link(), auction({ object_ids: ['o9'] })), 'jeton1', 'abc123def456', unlocked)).toBeNull()
  })
  test('partage archivé ou expiré : non', async () => {
    expect(await auctionFromShare(fakeAdmin(link({ is_archived: true }), auction()), 'jeton1', 'abc123def456', unlocked)).toBeNull()
    expect(await auctionFromShare(fakeAdmin(link({ expires_at: '2020-01-01T00:00:00Z' }), auction()), 'jeton1', 'abc123def456', unlocked)).toBeNull()
  })
  test('partage public : seulement vers une vente sans clé', async () => {
    const pub = link({ options: {} })
    expect(await auctionFromShare(fakeAdmin(pub, auction({ password_hash: null })), 'jeton1', 'abc123def456', () => false)).not.toBeNull()
    expect(await auctionFromShare(fakeAdmin(pub, auction()), 'jeton1', 'abc123def456', unlocked)).toBeNull()
  })
})
