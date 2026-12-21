import { describe, expect, it } from 'vitest'
import { hiddenCount, liveFirst, shortList } from '../lib/shortList'

const n = (k: number) => Array.from({ length: k }, (_, i) => i)

describe('listes courtes de l’onglet Ventes', () => {
  it('montre 5 lignes puis le reste au clic', () => {
    expect(shortList(n(22), false)).toEqual([0, 1, 2, 3, 4])
    expect(hiddenCount(22)).toBe(17)
    expect(shortList(n(22), true)).toHaveLength(22)
  })
  it('ne cache jamais une seule ligne', () => {
    expect(hiddenCount(6)).toBe(0)
    expect(shortList(n(6), false)).toHaveLength(6)
    expect(hiddenCount(7)).toBe(2)
  })
  it('remonte les ventes qui ont des offres, puis la fin la plus proche', () => {
    const a = (id: string, hasBids: boolean, endsAt: string) => ({ id, hasBids, endsAt })
    const list = [a('tard', false, '2027-01-03T10:00:00Z'), a('tôt', false, '2027-01-02T10:00:00Z'), a('offre', true, '2027-01-04T10:00:00Z')]
    expect(liveFirst(list).map(x => x.id)).toEqual(['offre', 'tôt', 'tard'])
    expect(list[0].id).toBe('tard')
  })
})
