import { describe, expect, test } from 'vitest'
import { HISTORY_MAX, isPending, pendingCount, rankOffers, type OfferRow } from '../lib/offerRanking'

let n = 0
const row = (p: Partial<OfferRow> & Pick<OfferRow, 'thread_id' | 'amount' | 'created_at'>): OfferRow => ({
  id: `o${++n}`, object_id: 'veste', author_role: 'buyer', currency: 'EUR', status: 'open', delivered_at: p.created_at, ...p,
})
const names = new Map([['t1', 'Agathe'], ['t2', 'Basile'], ['t3', 'Céleste']])
const titles = new Map([['veste', 'Veste en jean'], ['sac', 'Sac camel']])

describe('classement des offres', () => {
  test('du plus offrant au moins offrant, sur le même objet', () => {
    const groups = rankOffers([
      row({ thread_id: 't1', amount: 50, created_at: '2026-12-19T10:00:00Z' }),
      row({ thread_id: 't2', amount: 65, created_at: '2026-12-19T10:05:00Z' }),
      row({ thread_id: 't3', amount: 40, created_at: '2026-12-19T10:10:00Z' }),
    ], names, titles)
    expect(groups).toHaveLength(1)
    expect(groups[0].title).toBe('Veste en jean')
    expect(groups[0].offers.map(o => [o.rank, o.from, o.amount])).toEqual([[1, 'Basile', 65], [2, 'Agathe', 50], [3, 'Céleste', 40]])
  })

  test('à montant égal, le premier arrivé passe devant', () => {
    const [g] = rankOffers([
      row({ thread_id: 't2', amount: 60, created_at: '2026-12-19T11:00:00Z' }),
      row({ thread_id: 't1', amount: 60, created_at: '2026-12-19T10:00:00Z' }),
    ], names, titles)
    expect(g.offers.map(o => o.from)).toEqual(['Agathe', 'Basile'])
  })

  test('une négociation compte pour sa dernière offre ouverte, avec son historique', () => {
    const [g] = rankOffers([
      row({ thread_id: 't1', amount: 40, status: 'countered', created_at: '2026-12-19T10:00:00Z' }),
      row({ thread_id: 't1', amount: 70, author_role: 'seller', status: 'countered', created_at: '2026-12-19T10:10:00Z' }),
      row({ thread_id: 't1', amount: 55, created_at: '2026-12-19T10:20:00Z' }),
    ], names, titles)
    expect(g.offers).toHaveLength(1)
    expect(g.offers[0].amount).toBe(55)
    expect(g.offers[0].history.map(h => [h.by, h.amount])).toEqual([['buyer', 40], ['seller', 70], ['buyer', 55]])
  })

  test('sans offre de l’acheteur en attente, le fil ne figure pas', () => {
    expect(rankOffers([
      row({ thread_id: 't1', amount: 40, status: 'countered', created_at: '2026-12-19T10:00:00Z' }),
      row({ thread_id: 't1', amount: 70, author_role: 'seller', created_at: '2026-12-19T10:10:00Z' }),
    ], names, titles)).toEqual([])
    expect(rankOffers([row({ thread_id: 't2', amount: 80, status: 'closed', created_at: '2026-12-19T10:00:00Z' })], names, titles)).toEqual([])
  })

  test('une offre d’invité non confirmée n’est ni classée ni dans l’historique', () => {
    expect(isPending(row({ thread_id: 't3', amount: 99, created_at: '2026-12-19T10:00:00Z', delivered_at: null }))).toBe(false)
    const [g] = rankOffers([
      row({ thread_id: 't3', amount: 99, created_at: '2026-12-19T10:00:00Z', delivered_at: null }),
      row({ thread_id: 't1', amount: 30, created_at: '2026-12-19T10:00:00Z' }),
    ], names, titles)
    expect(g.offers.map(o => o.from)).toEqual(['Agathe'])
  })

  test('plusieurs objets : un groupe chacun, le plus récemment actif d’abord', () => {
    const groups = rankOffers([
      row({ thread_id: 't1', amount: 50, created_at: '2026-12-19T10:00:00Z' }),
      row({ thread_id: 't2', amount: 30, object_id: 'sac', created_at: '2026-12-19T12:00:00Z' }),
      row({ thread_id: 't3', amount: 45, created_at: '2026-12-19T11:00:00Z' }),
    ], names, titles)
    expect(groups.map(g => [g.title, g.offers.length])).toEqual([['Sac camel', 1], ['Veste en jean', 2]])
    expect(pendingCount(groups)).toBe(3)
  })

  test('historique borné, nom et titre inconnus remplacés', () => {
    const rows = Array.from({ length: 9 }, (_, i) => row({
      thread_id: 'tx', object_id: 'inconnu', amount: 10 + i, status: i === 8 ? 'open' : 'countered',
      author_role: i % 2 ? 'seller' : 'buyer', created_at: `2026-12-19T10:0${i}:00Z`,
    }))
    const [g] = rankOffers(rows, names, titles)
    expect(g.offers[0].history).toHaveLength(HISTORY_MAX)
    expect(g.offers[0].from).toBe('—')
    expect(g.title).toBe('Tiroir')
  })
})
