import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { classifyPath, computeShareStats, dayOf, daysBetween, isDevVisit, type PageviewRow } from '../lib/shareStats'

const TOKEN = 'abc123xy'
const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const auctions = new Set(['enchA'])

const row = (p: Partial<PageviewRow> & { path: string }): PageviewRow => ({
  created_at: '2026-12-19T10:00:00Z', visitor_id: 'v1', ip_hash: null, source: 'direct', referrer: null, ...p,
})

describe('classifyPath', () => {
  it('reconnaît la vitrine, avec ou sans langue et paramètres', () => {
    for (const p of [`/s/${TOKEN}`, `/en/s/${TOKEN}`, `/s/${TOKEN}/`, `/s/${TOKEN}?utm_source=instagram`, `/de/s/${TOKEN}/annonces`]) {
      expect(classifyPath(p, TOKEN, auctions)).toEqual({ kind: 'showcase' })
    }
  })
  it('reconnaît une fiche et une salle des enchères', () => {
    expect(classifyPath(`/es/s/${TOKEN}/${A.toUpperCase()}`, TOKEN, auctions)).toEqual({ kind: 'object', objectId: A })
    expect(classifyPath('/ventes/enchA?x=1', TOKEN, auctions)).toEqual({ kind: 'auction', auctionToken: 'enchA' })
  })
  it('ignore les autres partages, les autres ventes et les clics mesurés', () => {
    expect(classifyPath(`/s/${TOKEN}zz`, TOKEN, auctions)).toBeNull()
    expect(classifyPath('/ventes/autre', TOKEN, auctions)).toBeNull()
    expect(classifyPath('/ventes', TOKEN, auctions)).toBeNull()
    expect(classifyPath(`/s/${TOKEN}/clic/partager`, TOKEN, auctions)).toBeNull()
  })
})

describe('jours', () => {
  it('compte à l’heure de Paris', () => {
    expect(dayOf('2026-12-19T23:30:00Z')).toBe('2026-12-20')
    expect(dayOf('2026-12-19T22:59:00Z')).toBe('2026-12-19')
  })
  it('liste les jours, bornes comprises', () => {
    expect(daysBetween('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
  })
})

describe('computeShareStats', () => {
  const base = {
    shareToken: TOKEN, createdAt: '2026-12-19T09:00:00Z', now: new Date('2026-12-21T12:00:00Z'), linkCounter: 9,
    objects: [{ id: A, title: 'Veste A', thumb: null }, { id: B, title: 'Veste B', thumb: null }],
    auctions: [{ token: 'enchA', objectIds: [A], bids: 2, bidderIds: ['u1', 'u2'], best: 80, currency: 'EUR' },
      { token: 'enchB', objectIds: [B], bids: 1, bidderIds: ['u1'], best: 30, currency: 'EUR' }],
    likes: [{ objectId: B, count: 3, members: ['Léa'] }],
  }
  const rows: PageviewRow[] = [
    row({ path: `/s/${TOKEN}`, visitor_id: 'v1', source: 'instagram' }),
    row({ path: `/s/${TOKEN}/${A}`, visitor_id: 'v1', source: 'instagram' }),
    row({ path: '/ventes/enchA', visitor_id: 'v2', created_at: '2026-12-20T08:00:00Z' }),
    row({ path: `/en/s/${TOKEN}`, visitor_id: null, ip_hash: 'ip9', created_at: '2026-12-20T09:00:00Z', source: null }),
    row({ path: `/s/${TOKEN}`, visitor_id: 'moi' }),
    row({ path: `/s/${TOKEN}`, visitor_id: 'dev', source: 'localhost' }),
    row({ path: '/accueil', visitor_id: 'v7' }),
  ]

  it('compte visiteurs, pages vues et provenance, et met de côté ce qui est écarté', () => {
    const st = computeShareStats({ ...base, rows, ownVisitorId: 'moi' })
    expect(st.totals).toMatchObject({ visitors: 3, views: 4, showcaseViews: 2, objectViews: 1, auctionViews: 1, linkCounter: 9, likes: 3, bids: 3, bidders: 2 })
    expect(st.excluded).toEqual({ mine: 1, dev: 1 })
    expect(st.daily).toEqual([
      { day: '2026-12-19', visitors: 1, views: 2 },
      { day: '2026-12-20', visitors: 2, views: 2 },
      { day: '2026-12-21', visitors: 0, views: 0 },
    ])
    expect(st.sources[0]).toEqual({ source: 'direct', visitors: 2, views: 2 })
    expect(st.sources).toContainEqual({ source: 'instagram', visitors: 1, views: 2 })
  })

  it('rattache fiches et salles des enchères à leur pièce, et garde les « j’aime »', () => {
    const st = computeShareStats({ ...base, rows, ownVisitorId: 'moi' })
    const a = st.objects.find(o => o.id === A)!
    const b = st.objects.find(o => o.id === B)!
    expect(a).toMatchObject({ visitors: 2, views: 2, bids: 2, best: 80, auctionToken: 'enchA' })
    expect(b).toMatchObject({ visitors: 0, views: 0, likes: 3, likers: ['Léa'], bids: 1 })
    expect(st.objects[0].id).toBe(A)
  })

  it('compte ses propres visites quand on ne les exclut pas', () => {
    const st = computeShareStats({ ...base, rows, ownVisitorId: null })
    expect(st.totals.visitors).toBe(4)
    expect(st.excluded.mine).toBe(0)
  })

  it('écarte les visites de test', () => {
    expect(isDevVisit({ source: null, referrer: 'http://localhost:3292/mes-partages' })).toBe(true)
    expect(isDevVisit({ source: 'instagram', referrer: 'https://l.instagram.com/' })).toBe(false)
  })
})

describe('page Statistiques', () => {
  const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8')
  it('est réservée au vendeur, côté page comme côté API', () => {
    const page = read('pages/statistiques/[token].tsx')
    expect(page).toMatch(/requireOwner\(ctx\)/)
    expect(page).toMatch(/ownedShare\(/)
    const api = read('pages/api/shares/[token]/stats.ts')
    expect(api).toMatch(/auth\.getUser\(\)/)
    expect(api).toMatch(/ownedShare\(/)
  })
  it('ne renvoie ni IP ni identifiant de visiteur', () => {
    const src = read('lib/shareStats.ts')
    const type = src.slice(src.indexOf('export type ShareStats'), src.indexOf('const TZ'))
    expect(type).not.toMatch(/ip_hash|visitor_id/)
  })
})
