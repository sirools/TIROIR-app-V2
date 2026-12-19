import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, test } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { shareKeyOf, syncShareAuctionKey } from '../lib/auctionServer'

const OLD = 'a'.repeat(64)
const NEW = 'b'.repeat(64)

// Base factice : enregistre la requête (table, valeurs, filtres) et renvoie `rows` lignes.
function recorder(rows = 3) {
  const calls: { table?: string; values?: unknown; filters: [string, ...unknown[]][] } = { filters: [] }
  const chain: Record<string, unknown> = {}
  for (const m of ['eq', 'is', 'gt', 'containedBy']) chain[m] = (...a: unknown[]) => { calls.filters.push([m, ...a]); return chain }
  chain.select = async () => ({ data: Array.from({ length: rows }, (_, i) => ({ id: `x${i}` })), error: null })
  const admin = { from: (t: string) => { calls.table = t; return { update: (v: unknown) => { calls.values = v; return chain } } } } as unknown as SupabaseClient
  return { admin, calls }
}

describe('la clé des enchères suit celle du partage', () => {
  test('clé du partage : seulement si protégé et avec une empreinte', () => {
    expect(shareKeyOf({ password_protected: true, password_hash: OLD })).toBe(OLD)
    expect(shareKeyOf({ password_protected: false, password_hash: OLD })).toBeNull()
    expect(shareKeyOf({ password_protected: true })).toBeNull()
    expect(shareKeyOf(null)).toBeNull()
  })

  test('partage rendu public : les enchères qui avaient sa clé n’en ont plus', async () => {
    const { admin, calls } = recorder()
    expect(await syncShareAuctionKey(admin, 'u1', ['o1', 'o2'], OLD, null)).toBe(3)
    expect(calls.table).toBe('auctions')
    expect(calls.values).toEqual({ password_hash: null })
    expect(calls.filters).toEqual(expect.arrayContaining([
      ['eq', 'user_id', 'u1'], ['is', 'cancelled_at', null], ['is', 'handed_over_at', null],
      ['containedBy', 'object_ids', ['o1', 'o2']], ['eq', 'password_hash', OLD],
    ]))
    expect(calls.filters.some(f => f[0] === 'gt' && f[1] === 'ends_at')).toBe(true)
  })

  test('remis en privé : les enchères sans clé prennent la nouvelle', async () => {
    const { admin, calls } = recorder()
    await syncShareAuctionKey(admin, 'u1', ['o1'], null, NEW)
    expect(calls.values).toEqual({ password_hash: NEW })
    expect(calls.filters).toContainEqual(['is', 'password_hash', null])
  })

  test('nouvelle clé : d’une empreinte à l’autre', async () => {
    const { admin, calls } = recorder()
    await syncShareAuctionKey(admin, 'u1', ['o1'], OLD, NEW)
    expect(calls.values).toEqual({ password_hash: NEW })
    expect(calls.filters).toContainEqual(['eq', 'password_hash', OLD])
  })

  test('rien ne change, ou partage vide : aucune requête', async () => {
    const { admin, calls } = recorder()
    expect(await syncShareAuctionKey(admin, 'u1', ['o1'], OLD, OLD)).toBe(0)
    expect(await syncShareAuctionKey(admin, 'u1', [], OLD, null)).toBe(0)
    expect(calls.table).toBeUndefined()
  })

  test('« Mes partages » fait suivre la clé après l’enregistrement', () => {
    const src = readFileSync(join(__dirname, '../pages/api/shares/settings.ts'), 'utf8')
    expect(src).toContain("syncShareAuctionKey(admin, user.id, objectIds, shareKeyOf(link.options), shareKeyOf(merged.options))")
    expect(src.indexOf('syncShareAuctionKey(')).toBeGreaterThan(src.indexOf(".update({ options: merged.options"))
  })
})
