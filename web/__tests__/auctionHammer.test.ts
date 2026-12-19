import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, test, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

// La clôture elle-même (e-mails, conversation, commande) est testée ailleurs : ici on la remplace.
vi.mock('../lib/messagingServer', () => ({
  formatAmount: (_l: string, n: number) => `${n} €`, memberContact: vi.fn(), messagingNames: async () => new Map(),
  openWinnerThread: async () => ({ ok: false }), threadLink: () => '',
}))
vi.mock('../lib/ululeServer', () => ({ sendEmail: async () => ({ ok: true }) }))
vi.mock('../lib/market/sales', () => ({ openOrderFor: async () => undefined }))

import { hammerAuction } from '../lib/auctionClose'
import type { AuctionRecord } from '../lib/auctionServer'

const NOW = Date.parse('2026-12-19T12:00:00Z')
const auction = (over: Partial<AuctionRecord> = {}): AuctionRecord => ({
  id: 'a1', user_id: 'seller', token: 'tok', title: 'Veste', object_ids: ['o1'], currency: 'EUR',
  start_price: 100, reserve_price: null, password_hash: null, ends_at: '2027-01-02T10:35:00Z',
  cancelled_at: null, handed_over_at: null, created_at: '2026-12-19T10:00:00Z', ...over,
} as AuctionRecord)

type Bid = { id: string; bidder_id: string; amount: number; created_at: string }

// Base factice : enchères en mémoire, et les mises à jour de `auctions` enregistrées.
function fakeAdmin(bids: Bid[], opts: { endUpdates?: number } = {}) {
  const updates: Record<string, unknown>[] = []
  const admin = {
    from(table: string) {
      const q: Record<string, unknown> = {}
      const self = () => q
      for (const m of ['eq', 'is', 'gt', 'lte', 'in', 'order', 'limit']) q[m] = self
      if (table === 'auction_bids') {
        q.select = () => q
        q.limit = async () => ({ data: bids, error: null })
        return q
      }
      if (table === 'auctions') {
        return {
          update(values: Record<string, unknown>) {
            updates.push(values)
            const chain: Record<string, unknown> = {}
            for (const m of ['eq', 'is', 'gt']) chain[m] = () => chain
            const n = 'ends_at' in values ? (opts.endUpdates ?? 1) : 1
            chain.select = async () => ({ data: Array.from({ length: n }, () => ({ id: 'a1' })), error: null })
            return chain
          },
        }
      }
      return { select: () => q, update: () => q, insert: async () => ({ error: null }) }
    },
  } as unknown as SupabaseClient
  return { admin, updates }
}

const tom = { id: 'b-tom', bidder_id: 'tom', amount: 400, created_at: '2026-12-19T11:00:00Z' }
const beret = { id: 'b-beret', bidder_id: 'beret', amount: 300, created_at: '2026-12-19T10:30:00Z' }

describe('Adjuger maintenant', () => {
  test('au meilleur enchérisseur vu : la fin est posée à maintenant, puis la vente est close', async () => {
    const { admin, updates } = fakeAdmin([tom, beret])
    const r = await hammerAuction(admin, auction(), 'b-tom', 'https://www.tiroir.app', NOW)
    expect(r).toEqual({ ok: true, amount: 400 })
    expect(updates[0]).toEqual({ ends_at: new Date(NOW).toISOString() })
    expect(updates.some(u => 'closed_at' in u)).toBe(true)
  })

  test('une enchère plus haute est arrivée entre-temps : CHANGED, rien ne bouge', async () => {
    const { admin, updates } = fakeAdmin([tom, beret])
    expect(await hammerAuction(admin, auction(), 'b-beret', 'o', NOW)).toEqual({ ok: false, error: 'CHANGED' })
    expect(updates).toEqual([])
  })

  test('sans enchère, réserve pas atteinte, finie ou retirée : refusé', async () => {
    expect(await hammerAuction(fakeAdmin([]).admin, auction(), 'x', 'o', NOW)).toEqual({ ok: false, error: 'NOT_ALLOWED' })
    expect(await hammerAuction(fakeAdmin([tom]).admin, auction({ reserve_price: 500 }), 'b-tom', 'o', NOW)).toEqual({ ok: false, error: 'NOT_ALLOWED' })
    expect(await hammerAuction(fakeAdmin([tom]).admin, auction({ ends_at: '2026-12-19T11:59:00Z' }), 'b-tom', 'o', NOW)).toEqual({ ok: false, error: 'NOT_ALLOWED' })
    expect(await hammerAuction(fakeAdmin([tom]).admin, auction({ cancelled_at: '2026-12-19T11:00:00Z' }), 'b-tom', 'o', NOW)).toEqual({ ok: false, error: 'NOT_ALLOWED' })
  })

  test('déjà adjugée par un autre clic (la fin n’a pas bougé) : refusé', async () => {
    const { admin } = fakeAdmin([tom], { endUpdates: 0 })
    expect(await hammerAuction(admin, auction(), 'b-tom', 'o', NOW)).toEqual({ ok: false, error: 'NOT_ALLOWED' })
  })

  test('la route réserve l’action au vendeur, avant la clé des visiteurs', () => {
    const src = readFileSync(join(__dirname, '../pages/api/auctions/[token].ts'), 'utf8')
    const at = src.indexOf("action === 'hammer'")
    expect(at).toBeGreaterThan(src.indexOf('const isSeller'))
    expect(src.slice(at, at + 200)).toContain("if (!isSeller) return res.status(404)")
  })
})
