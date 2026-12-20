// La salle des ventes bouclée (étape 4) : e-mails d'enchère, clôture par le
// cron (une seule fois), conversation ouverte entre le gagnant et le vendeur,
// refus des enchères trop basses et sur sa propre vente. Base simulée
// (__tests__/support/fakeDb.ts), Resend simulé.
import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { NextApiRequest, NextApiResponse } from 'next'
import type { AuctionRecord } from '../lib/auctionServer'
import { closeAuction, notifyBid } from '../lib/auctionClose'
import { renderAuctionEmail } from '../lib/auctionEmails'
import { COPIES } from '../locales'
import { fakeDb } from './support/fakeDb'

const SELLER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const ALICE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const BRUNO = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const OBJECT = '44444444-4444-4444-8444-444444444444'
const AUCTION = '99999999-9999-4999-8999-999999999999'
const ORIGIN = 'https://www.tiroir.app'
const EMAILS = { [SELLER]: 'vendeur.prive@example.org', [ALICE]: 'alice.privee@example.org', [BRUNO]: 'bruno.prive@example.org' }

type Sent = { to: string[]; subject: string; html: string; text: string }
let sent: Sent[]
let db: ReturnType<typeof fakeDb>
let user: { id: string } | null
let rpc: (name: string, args: Record<string, unknown>) => Promise<{ data?: unknown; error: { message: string } | null }>

vi.mock('../lib/supabase', () => ({ adminSupabase: () => db.admin }))
// Vente entre professionnels (lib/proSales.ts) : les enchérisseurs de ces tests sont des entreprises.
vi.mock('../lib/proSalesServer', () => ({ canBuyPro: async () => true, canSellPro: async () => true }))
vi.mock('@supabase/auth-helpers-nextjs', () => ({
  createPagesServerClient: () => ({ auth: { getUser: async () => ({ data: { user } }) } }),
}))

const auctionRow = (over: Partial<AuctionRecord> = {}): AuctionRecord & { closed_at: string | null } => ({
  id: AUCTION, user_id: SELLER, token: 'enchere16e', title: 'Apple Vision Pro', object_ids: [OBJECT],
  start_price: 2000, reserve_price: null, currency: 'EUR', password_hash: null,
  ends_at: '2026-12-21T19:00:00Z', cancelled_at: null, handed_over_at: null, created_at: '2026-12-16T10:00:00Z',
  closed_at: null, ...over,
})
const bid = (bidder: string, amount: number, at: string) => ({ id: `${bidder}-${amount}`, auction_id: AUCTION, bidder_id: bidder, amount, created_at: at })
const to = (who: string) => sent.filter(m => m.to[0] === EMAILS[who])

beforeEach(() => {
  vi.useRealTimers()
  vi.useFakeTimers({ now: new Date('2026-12-16T12:00:00Z'), toFake: ['Date'] })
  process.env.MESSAGES_KEY = 'cle-de-test'
  process.env.RESEND_API_KEY = 'test'
  delete process.env.CRON_SECRET
  sent = []
  user = null
  vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
    sent.push(JSON.parse(init.body) as Sent)
    return { ok: true, json: async () => ({ id: 'email' }) }
  })
  db = fakeDb({
    auctions: [auctionRow()],
    auction_bids: [],
    objects: [{ id: OBJECT, user_id: SELLER, title: 'Apple Vision Pro', status: 'for_sale' }],
    profiles: [
      { id: SELLER, display_name: 'Clément', pseudo: 'clem16', pseudo_key: 'clem16' },
      { id: ALICE, display_name: 'Alice', pseudo: 'alice16', pseudo_key: 'alice16' },
      { id: BRUNO, display_name: 'Bruno', pseudo: 'bruno16', pseudo_key: 'bruno16' },
    ],
  }, EMAILS)
  rpc = async () => ({ data: null, error: null })
  ;(db.admin as unknown as { rpc: typeof rpc }).rpc = (name, args) => rpc(name, args)
})

async function call(path: string, query: Record<string, string>, body: Record<string, unknown>, headers: Record<string, string> = {}) {
  const mod = await import(path)
  let status = 0
  let json: unknown = null
  const res = {
    setHeader: () => res,
    status(s: number) { status = s; return res },
    json(j: unknown) { json = j; return res },
    end() { return res },
  }
  await mod.default({ method: 'POST', query, body, headers: { host: 'www.tiroir.app', ...headers } } as unknown as NextApiRequest, res as unknown as NextApiResponse)
  return { status, json }
}

describe('enchères : e-mails à chaque offre', () => {
  test('le vendeur apprend la nouvelle enchère, l’ancien premier qu’il est dépassé', async () => {
    db.tables.auction_bids.push(bid(ALICE, 2200, '2026-12-16T10:00:00Z'), bid(BRUNO, 2400, '2026-12-16T11:00:00Z'))
    await notifyBid(db.admin, { auction: auctionRow(), bidderId: BRUNO, amount: 2400, previousLeader: ALICE, origin: ORIGIN })
    const [seller] = to(SELLER)
    expect(seller.subject).toMatch(/Nouvelle enchère : 2\s?400\s?€ pour « Apple Vision Pro »/u)
    expect(seller.text).toContain('bruno16')
    expect(seller.text).toContain('https://www.tiroir.app/ventes/enchere16e')
    const [alice] = to(ALICE)
    expect(alice.subject).toBe('Quelqu’un a offert plus pour « Apple Vision Pro »')
    expect(alice.text).toMatch(/2\s?401\s?€/u)
    // Jamais l'adresse d'un autre participant.
    expect(seller.html + seller.text).not.toContain(EMAILS[BRUNO])
    expect(alice.html + alice.text).not.toContain(EMAILS[BRUNO])
    expect(to(BRUNO)).toHaveLength(0)
  })

  test('qui renchérit sur sa propre offre n’est pas « dépassé »', async () => {
    db.tables.auction_bids.push(bid(ALICE, 2200, '2026-12-16T10:00:00Z'), bid(ALICE, 2300, '2026-12-16T11:00:00Z'))
    await notifyBid(db.admin, { auction: auctionRow(), bidderId: ALICE, amount: 2300, previousLeader: ALICE, origin: ORIGIN })
    expect(to(SELLER)).toHaveLength(1)
    expect(to(ALICE)).toHaveLength(0)
  })

  test('route : enchère trop basse et enchère sur sa propre vente refusées, sans e-mail', async () => {
    rpc = async (_n, args) => args.p_bidder === SELLER
      ? { error: { message: 'OWN_AUCTION' } }
      : (args.p_amount as number) < 2001 ? { error: { message: 'BID_TOO_LOW' } } : { error: null }
    user = { id: ALICE }
    expect(await call('../pages/api/auctions/[token]', { token: 'enchere16e' }, { action: 'bid', amount: '1500' }))
      .toEqual({ status: 409, json: { error: 'BID_TOO_LOW' } })
    user = { id: SELLER }
    expect(await call('../pages/api/auctions/[token]', { token: 'enchere16e' }, { action: 'bid', amount: '2500' }))
      .toEqual({ status: 403, json: { error: 'OWN_AUCTION' } })
    expect(sent).toHaveLength(0)
  })

  test('audit : rafale d’enchères — au plus un e-mail au vendeur par 10 minutes', async () => {
    db.tables.auction_bids.push(bid(ALICE, 2200, '2026-12-16T11:55:00Z'), bid(BRUNO, 2300, '2026-12-16T12:00:00Z'))
    await notifyBid(db.admin, { auction: auctionRow(), bidderId: BRUNO, amount: 2300, previousLeader: ALICE, origin: ORIGIN })
    expect(to(SELLER)).toHaveLength(0)
    expect(to(ALICE)).toHaveLength(1)
  })

  test('audit : 30 enchères par heure et par compte, au-delà refusé', async () => {
    for (let i = 0; i < 30; i++) db.tables.auction_bids.push(bid(ALICE, 2000 + i, '2026-12-16T11:30:00Z'))
    let called = false
    rpc = async () => { called = true; return { error: null } }
    user = { id: ALICE }
    expect(await call('../pages/api/auctions/[token]', { token: 'enchere16e' }, { action: 'bid', amount: '2100' }))
      .toEqual({ status: 429, json: { error: 'RATE_LIMITED' } })
    expect(called).toBe(false)
  })

  test('route : une enchère acceptée prévient le vendeur', async () => {
    rpc = async (_n, args) => {
      db.tables.auction_bids.push(bid(args.p_bidder as string, args.p_amount as number, new Date().toISOString()))
      return { error: null }
    }
    user = { id: ALICE }
    expect(await call('../pages/api/auctions/[token]', { token: 'enchere16e' }, { action: 'bid', amount: '2100' }))
      .toEqual({ status: 201, json: { ok: true } })
    expect(to(SELLER)[0].subject).toMatch(/2\s?100\s?€/u)
  })
})

describe('enchères : clôture', () => {
  test('le cron clôt la vente finie : gagnant, vendeur, conversation — une seule fois', async () => {
    db.tables.auction_bids.push(bid(ALICE, 2200, '2026-12-17T10:00:00Z'), bid(BRUNO, 2500, '2026-12-18T10:00:00Z'))
    vi.setSystemTime(new Date('2026-12-21T19:02:00Z'))
    process.env.CRON_SECRET = 'secret-vercel'
    rpc = async (name, args) => ({ data: name === 'encheres_cron_secret_matches' && args.p_secret === 'secret-vault', error: null })

    expect((await call('../pages/api/cron/encheres', {}, {})).status).toBe(404)
    expect((await call('../pages/api/cron/encheres', {}, {}, { authorization: 'Bearer faux' })).status).toBe(404)
    const first = await call('../pages/api/cron/encheres', {}, {}, { authorization: 'Bearer secret-vault' })
    expect(first).toEqual({ status: 200, json: { ok: true, ready: true, closed: [{ id: AUCTION, result: 'won' }], payments: null } })
    expect(db.tables.auctions[0].closed_at).toBe('2026-12-21T19:02:00.000Z')

    // La conversation gagnant ↔ vendeur, ouverte par un message automatique du vendeur.
    expect(db.tables.threads).toHaveLength(1)
    const thread = db.tables.threads[0]
    expect(thread).toMatchObject({ kind: 'annonce', auction_id: AUCTION })
    expect(db.tables.thread_participants.map(p => [p.role, p.user_id]).sort())
      .toEqual([['buyer', BRUNO], ['seller', SELLER]])
    expect(db.tables.thread_messages).toHaveLength(1)
    expect(db.tables.thread_messages[0].delivered_at).not.toBeNull()

    const [won] = to(BRUNO)
    expect(won.subject).toMatch(/Tu as remporté « Apple Vision Pro » pour 2\s?500\s?€/u)
    expect(won.text).toContain(`/messages/${thread.id}`)
    expect(won.text).toContain('clem16')
    const [sold] = to(SELLER)
    expect(sold.subject).toMatch(/Vente terminée : « Apple Vision Pro » part à 2\s?500\s?€/u)
    expect(sold.text).toContain('bruno16')
    expect(sold.html + sold.text + won.html + won.text).not.toMatch(/prive@example\.org/)
    expect(to(ALICE)).toHaveLength(0)

    // Deuxième passage (ou visite de la page) : rien de plus.
    const again = await call('../pages/api/cron/encheres', {}, {}, { authorization: 'Bearer secret-vercel' })
    expect(again).toEqual({ status: 200, json: { ok: true, ready: true, closed: [], payments: null } })
    expect(await closeAuction(db.admin, auctionRow(), ORIGIN)).toBe('skipped')
    expect(sent).toHaveLength(2)
    expect(db.tables.thread_messages).toHaveLength(1)
  })

  test('audit : une minute de marge après la fin (horloges du site et de la base)', async () => {
    db.tables.auction_bids.push(bid(ALICE, 2200, '2026-12-17T10:00:00Z'))
    vi.setSystemTime(new Date('2026-12-21T19:00:30Z'))
    expect(await closeAuction(db.admin, auctionRow(), ORIGIN)).toBe('skipped')
    expect(db.tables.auctions[0].closed_at).toBeNull()
    vi.setSystemTime(new Date('2026-12-21T19:01:01Z'))
    expect(await closeAuction(db.admin, auctionRow(), ORIGIN)).toBe('won')
  })

  test('pas encore finie, ou retirée : rien', async () => {
    expect(await closeAuction(db.admin, auctionRow(), ORIGIN)).toBe('skipped')
    vi.setSystemTime(new Date('2026-12-22T00:00:00Z'))
    expect(await closeAuction(db.admin, auctionRow({ cancelled_at: '2026-12-18T00:00:00Z' }), ORIGIN)).toBe('skipped')
    expect(sent).toHaveLength(0)
  })

  test('réserve non atteinte : le vendeur est prévenu, pas de conversation', async () => {
    db.tables.auctions[0].reserve_price = 2800
    db.tables.auction_bids.push(bid(ALICE, 2200, '2026-12-17T10:00:00Z'))
    vi.setSystemTime(new Date('2026-12-21T19:05:00Z'))
    expect(await closeAuction(db.admin, auctionRow({ reserve_price: 2800 }), ORIGIN)).toBe('unsold')
    expect(to(SELLER)[0].subject).toBe('Vente terminée sans acheteur : « Apple Vision Pro »')
    expect(to(ALICE)).toHaveLength(0)
    expect(db.tables.threads).toHaveLength(0)
  })

  test('le message automatique est dans la langue du gagnant', async () => {
    db.tables.auction_bids.push(bid(ALICE, 2200, '2026-12-17T10:00:00Z'))
    vi.setSystemTime(new Date('2026-12-21T19:05:00Z'))
    expect(await closeAuction(db.admin, auctionRow(), ORIGIN)).toBe('won')
    expect(db.tables.thread_participants.find(p => p.user_id === ALICE)?.locale).toBe('fr')
  })
})

describe('enchères : mise en forme des e-mails', () => {
  test('ce qui vient d’un utilisateur est échappé', () => {
    const mail = renderAuctionEmail(COPIES.fr.auctions, 'fr', 'newBid', {
      title: '<script>x</script>', amount: '2 400 €', name: 'a"b', end: 'lundi', bids: '2 offres', link: 'https://www.tiroir.app/ventes/x',
    })
    expect(mail.html).not.toContain('<script>')
    expect(mail.html).toContain('&lt;script&gt;')
    expect(mail.subject).toContain('<script>x</script>')
  })
})
