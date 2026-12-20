// « Faire une offre » depuis la fiche de vente d'un objet partagé, de bout
// en bout sur une base simulée (__tests__/support/fakeDb.ts) et un Resend
// simulé : le fil et l'offre créés, ce que reçoit chacun, les refus.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { NextApiRequest, NextApiResponse } from 'next'
import { readGuestToken } from '../lib/messagingCrypto'
import { answerOffer, contactSeller, deliverPending, loadThread, loadThreadView, reservationOf } from '../lib/messagingServer'
import { loadOfferTarget, offerMessage, parseOfferNote, OFFER_NOTE_MAX } from '../lib/offerServer'
import { fakeDb } from './support/fakeDb'

const SELLER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const BUYER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const OBJECT = '44444444-4444-4444-8444-444444444444'
const OTHER_OBJECT = '55555555-5555-4555-8555-555555555555'
const SHARE = 'partageVision16'
const ORIGIN = 'https://www.tiroir.app'
const SELLER_EMAIL = 'vendeur.prive@example.org'
const BUYER_EMAIL = 'acheteuse.privee@example.org'
const GUEST_EMAIL = 'voisin.du.16@example.net'

type Sent = { to: string[]; from: string; subject: string; html: string; text: string }
let sent: Sent[]
/** Adresses pour lesquelles Resend répond « quota atteint ». */
let refused: Set<string>
let db: ReturnType<typeof fakeDb>
let user: { id: string } | null

const listing = { kind: 'object' as const, id: OBJECT, sellerId: SELLER, title: 'Apple Vision Pro', shareToken: SHARE }
const offer = { amount: 2300, currency: 'EUR' }
const base = { listing, offer, locale: 'fr' as const, ip: '203.0.113.7', origin: ORIGIN }
const guest = { name: 'voisin16', email: GUEST_EMAIL }
/** Le montant au format français (espace insécable fine). */
const AMOUNT = /2\s?300\s?€/u

vi.mock('../lib/supabase', () => ({ adminSupabase: () => db.admin }))
// Deux voies (lib/proSales.ts) : un vendeur de PRO_SELLERS vend entre professionnels ; les acheteurs de PROS sont des entreprises.
const PRO_SELLERS = new Set<string>()
const PROS = new Set<string>()
vi.mock('../lib/proSalesServer', () => ({
  buyerAllowed: async (_a: unknown, sellerId: string, id: string | null | undefined) => !PRO_SELLERS.has(sellerId) || (!!id && PROS.has(id)),
}))
vi.mock('@supabase/auth-helpers-nextjs', () => ({
  createPagesServerClient: () => ({ auth: { getUser: async () => ({ data: { user } }) } }),
}))

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-16T08:00:00Z'), toFake: ['Date'] })
  process.env.MESSAGES_KEY = 'cle-de-test'
  process.env.RESEND_API_KEY = 'test'
  sent = []
  refused = new Set()
  user = null
  vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
    const mail = JSON.parse(init.body) as Sent
    if (refused.has(mail.to[0])) return { ok: false, status: 429, text: async () => 'daily quota reached', json: async () => ({}) }
    sent.push(mail)
    return { ok: true, json: async () => ({ id: 'email' }) }
  })
  db = fakeDb({
    share_links: [
      { token: SHARE, user_id: SELLER, object_ids: [OBJECT, OTHER_OBJECT], options: {}, expires_at: null, is_archived: false },
      { token: 'partageExpire', user_id: SELLER, object_ids: [OBJECT], options: {}, expires_at: '2026-12-01T00:00:00Z', is_archived: false },
    ],
    objects: [
      { id: OBJECT, user_id: SELLER, title: 'Apple Vision Pro', status: 'for_sale', value_currency: 'EUR', sale_price: 3000, quantity: 1, created_at: '2026-03-01T00:00:00Z' },
      { id: OTHER_OBJECT, user_id: SELLER, title: 'Platine', status: 'sold', value_currency: 'EUR', quantity: 1, created_at: '2026-03-01T00:00:00Z' },
    ],
    auctions: [],
    profiles: [
      { id: SELLER, display_name: 'Clément Vendeur', avatar_path: null, pseudo: 'Clement', pseudo_key: 'clement' },
      { id: BUYER, display_name: 'Nora Acheteuse', avatar_path: null, pseudo: 'nora75', pseudo_key: 'nora75' },
    ],
  }, { [SELLER]: SELLER_EMAIL, [BUYER]: BUYER_EMAIL })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

const to = (address: string) => sent.filter(m => m.to[0] === address)

describe('offre d’un membre connecté', () => {
  test('crée un fil lié à l’objet, une offre ouverte, un e-mail au vendeur et une copie', async () => {
    const text = offerMessage('Offre de 2 300 € pour « Apple Vision Pro ».', 'Je peux passer samedi.')
    const r = await contactSeller(db.admin, { ...base, buyer: { userId: BUYER }, text })
    expect(r).toMatchObject({ ok: true, pending: false, notified: true })

    expect(db.tables.threads).toHaveLength(1)
    expect(db.tables.threads[0]).toMatchObject({ kind: 'annonce', object_id: OBJECT, share_token: SHARE, dedupe_key: `offre:${OBJECT}:u:${BUYER}` })
    expect(db.tables.sale_offers).toHaveLength(1)
    expect(db.tables.sale_offers[0]).toMatchObject({ object_id: OBJECT, author_role: 'buyer', amount: 2300, status: 'open' })
    expect(db.tables.sale_offers[0].delivered_at).not.toBeNull()
    expect(db.tables.sale_offers[0].notified_at).not.toBeNull()

    const [toSeller] = to(SELLER_EMAIL)
    expect(toSeller.subject).toMatch(/^nora75 te propose 2\s?300\s?€ pour « Apple Vision Pro »$/u)
    expect(toSeller.text).toContain(`${ORIGIN}/messages/${db.tables.threads[0].id}`)
    // Le mot de l'acheteur reste dans Tiroir, jamais dans l'e-mail ; l'adresse de l'acheteur non plus.
    expect(toSeller.text + toSeller.html).not.toContain('samedi')
    expect(toSeller.text + toSeller.html).not.toContain(BUYER_EMAIL)
    expect(toSeller.text).toContain('main propre')

    const [copy] = to(BUYER_EMAIL)
    expect(copy.subject).toMatch(AMOUNT)
    expect(copy.text).toContain('Clement')
    expect(copy.text + copy.html).not.toContain(SELLER_EMAIL)
  })

  test('le vendeur voit l’offre dans le fil, avec le rappel de la fiche de vente', async () => {
    await contactSeller(db.admin, { ...base, buyer: { userId: BUYER }, text: 'Offre de 2 300 €' })
    const view = (await loadThreadView(db.admin, db.tables.threads[0].id as string, { userId: SELLER, guest: null }))!
    expect(view.offers).toMatchObject([{ amount: 2300, currency: 'EUR', status: 'open', mine: false, notified: true }])
    expect(view.listing).toMatchObject({ href: `/s/${SHARE}/${OBJECT}/vente`, title: 'Apple Vision Pro', price: 3000 })
    expect(view.messages.map(m => m.body)).toEqual(['Offre de 2 300 €'])
  })

  test('une nouvelle offre du même acheteur rouvre le fil et remplace l’ancienne', async () => {
    await contactSeller(db.admin, { ...base, buyer: { userId: BUYER }, text: 'Offre 1' })
    vi.advanceTimersByTime(60_000)
    await contactSeller(db.admin, { ...base, offer: { amount: 2450, currency: 'EUR' }, buyer: { userId: BUYER }, text: 'Offre 2' })
    expect(db.tables.threads).toHaveLength(1)
    expect(db.tables.sale_offers.map(o => [o.amount, o.status])).toEqual([[2300, 'closed'], [2450, 'open']])
  })

  test('sur son propre objet : refusé, rien n’est créé', async () => {
    const r = await contactSeller(db.admin, { ...base, buyer: { userId: SELLER }, text: 'Offre' })
    expect(r).toEqual({ ok: false, error: 'OWN_LISTING' })
    expect(db.tables.threads).toHaveLength(0)
    expect(sent).toHaveLength(0)
  })

  test('quota d’e-mails atteint : l’offre part quand même, l’échec est gardé et montré à l’acheteur', async () => {
    refused.add(SELLER_EMAIL)
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const r = await contactSeller(db.admin, { ...base, buyer: { userId: BUYER }, text: 'Offre' })
    expect(r).toMatchObject({ ok: true, notified: false })
    expect(db.tables.sale_offers[0].notified_at).toBeNull()
    expect(errors).toHaveBeenCalledWith(expect.stringContaining('offre non envoyée'), expect.stringContaining('quota'))
    const view = (await loadThreadView(db.admin, db.tables.threads[0].id as string, { userId: BUYER, guest: null }))!
    expect(view.offers[0]).toMatchObject({ mine: true, notified: false })
    errors.mockRestore()
  })
})

describe('offre d’un visiteur sans compte', () => {
  test('rien n’arrive au vendeur avant la confirmation ; ensuite, l’e-mail d’offre part', async () => {
    const r = await contactSeller(db.admin, { ...base, buyer: guest, text: 'Offre de 2 300 €' })
    expect(r).toMatchObject({ ok: true, pending: true })
    expect(to(SELLER_EMAIL)).toHaveLength(0)
    const [verify] = to(GUEST_EMAIL)
    expect(verify.subject).toBe('Confirme ton offre à Clement')
    expect(verify.text).toMatch(AMOUNT)
    expect(db.tables.sale_offers[0].delivered_at).toBeNull()
    // Le vendeur ne voit encore rien.
    const before = (await loadThreadView(db.admin, db.tables.threads[0].id as string, { userId: SELLER, guest: null }))!
    expect(before.offers).toEqual([])

    const [, threadId, key] = /\/messages\/([0-9a-f-]+)\?k=([^\s"<]+)/.exec(verify.text)!
    const pass = readGuestToken(threadId, decodeURIComponent(key))!
    const loaded = (await loadThread(db.admin, threadId))!
    const me = loaded.participants.find(p => p.id === pass.participantId)!
    await deliverPending(db.admin, ORIGIN, loaded.thread, loaded.participants, me)

    const [toSeller] = to(SELLER_EMAIL)
    expect(toSeller.subject).toMatch(/^voisin16 te propose 2\s?300\s?€ pour « Apple Vision Pro »$/u)
    expect(toSeller.text + toSeller.html).not.toContain(GUEST_EMAIL)
    expect(db.tables.sale_offers[0].delivered_at).not.toBeNull()
    expect(db.tables.sale_offers[0].notified_at).not.toBeNull()
  })

  test('l’e-mail de confirmation ne part pas (quota) : erreur propre, pas de faux succès', async () => {
    refused.add(GUEST_EMAIL)
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const r = await contactSeller(db.admin, { ...base, buyer: guest, text: 'Offre' })
    expect(r).toEqual({ ok: false, error: 'EMAIL_FAILED' })
    errors.mockRestore()
  })

  test('anti-abus : trois offres par adresse et par heure', async () => {
    for (let i = 0; i < 3; i++) expect((await contactSeller(db.admin, { ...base, buyer: guest, ip: `198.51.100.${i}`, text: `Offre ${i}` })).ok).toBe(true)
    expect(await contactSeller(db.admin, { ...base, buyer: guest, ip: '198.51.100.9', text: 'Offre 4' })).toEqual({ ok: false, error: 'RATE_LIMITED' })
  })
})

describe('ce sur quoi porte l’offre', () => {
  test('un objet du partage, en vente', async () => {
    const r = await loadOfferTarget(db.admin, SHARE, OBJECT)
    expect(r).toMatchObject({ ok: true, target: { sellerId: SELLER, title: 'Apple Vision Pro', currency: 'EUR', closed: false, auctionToken: null, passwordHash: null } })
  })
  test('déjà vendu : fermé', async () => {
    expect(await loadOfferTarget(db.admin, SHARE, OTHER_OBJECT)).toMatchObject({ ok: true, target: { closed: true } })
  })
  test('hors du partage, partage inconnu ou expiré', async () => {
    expect(await loadOfferTarget(db.admin, SHARE, '66666666-6666-4666-8666-666666666666')).toEqual({ ok: false, error: 'NOT_FOUND' })
    expect(await loadOfferTarget(db.admin, 'inconnu00', OBJECT)).toEqual({ ok: false, error: 'NOT_FOUND' })
    expect(await loadOfferTarget(db.admin, 'partageExpire', OBJECT)).toEqual({ ok: false, error: 'EXPIRED' })
  })
  test('aux enchères : le jeton de la vente ouverte', async () => {
    db.tables.auctions.push({
      id: 'a1', user_id: SELLER, token: 'enchere16e', object_ids: [OBJECT], cancelled_at: null, handed_over_at: null, ends_at: '2026-12-21T19:00:00Z',
    })
    expect(await loadOfferTarget(db.admin, SHARE, OBJECT)).toMatchObject({ ok: true, target: { auctionToken: 'enchere16e' } })
  })
  test('le mot facultatif : 1 500 caractères au plus', () => {
    expect(parseOfferNote(undefined)).toBe('')
    expect(parseOfferNote('  Bonjour\r\n')).toBe('Bonjour')
    expect(parseOfferNote('x'.repeat(OFFER_NOTE_MAX + 1))).toBeNull()
    expect(offerMessage('Offre de 10 €', '')).toBe('Offre de 10 €')
  })
})

/** Appelle la route comme Next le ferait, et rend le statut et le JSON. */
async function post(body: Record<string, unknown>) {
  const { default: handler } = await import('../pages/api/offers/index')
  let status = 0
  let json: Record<string, unknown> = {}
  const res = {
    status(code: number) { status = code; return res },
    json(data: Record<string, unknown>) { json = data; return res },
    setHeader() { return res },
  }
  const req = { method: 'POST', body, headers: { host: 'www.tiroir.app', cookie: '' }, socket: { remoteAddress: '203.0.113.7' } }
  await handler(req as unknown as NextApiRequest, res as unknown as NextApiResponse)
  return { status, json }
}

describe('la route /api/offers', () => {
  const offerBody = { token: SHARE, objectId: OBJECT, amount: '2300', body: '', locale: 'fr' }

  test('un membre : le fil est créé, le message dit le montant et l’objet', async () => {
    user = { id: BUYER }
    const r = await post(offerBody)
    expect(r.status).toBe(201)
    expect(r.json).toMatchObject({ ok: true, pending: false, notified: true })
    const view = (await loadThreadView(db.admin, r.json.threadId as string, { userId: SELLER, guest: null }))!
    expect(view.messages[0].body).toMatch(/^Offre de 2\s?300\s?€ pour « Apple Vision Pro »\.$/u)
  })

  test('le vendeur sur son propre objet : refusé', async () => {
    user = { id: SELLER }
    expect(await post(offerBody)).toEqual({ status: 403, json: { error: 'OWN_LISTING' } })
  })

  test('objet vendu : refusé', async () => {
    user = { id: BUYER }
    expect((await post({ ...offerBody, objectId: OTHER_OBJECT })).json).toEqual({ error: 'CLOSED' })
  })

  test('montant invalide : refusé', async () => {
    user = { id: BUYER }
    expect(await post({ ...offerBody, amount: 'beaucoup' })).toEqual({ status: 400, json: { error: 'INVALID_AMOUNT' } })
  })

  describe('objet aux enchères', () => {
    beforeEach(() => {
      db.tables.auctions.push({
        id: 'a1', user_id: SELLER, token: 'enchere16e', object_ids: [OBJECT], cancelled_at: null, handed_over_at: null, ends_at: '2026-12-21T19:00:00Z',
      })
    })

    test('un invité est renvoyé vers la vente', async () => {
      expect(await post({ ...offerBody, name: 'voisin16', email: GUEST_EMAIL })).toEqual({ status: 409, json: { error: 'IN_AUCTION', auction: 'enchere16e' } })
    })

    describe('vendeur professionnel : vente entre professionnels', () => {
      beforeEach(() => { PRO_SELLERS.add(SELLER) })
      afterEach(() => { PRO_SELLERS.clear(); PROS.clear() })

      test('un invité est refusé, avec le lien de la vente', async () => {
        expect(await post({ ...offerBody, name: 'voisin16', email: GUEST_EMAIL })).toEqual({ status: 401, json: { error: 'PRO_REQUIRED', auction: 'enchere16e' } })
      })

      test('un membre sans fiche entreprise est refusé ; avec, il enchérit', async () => {
        user = { id: BUYER }
        expect(await post(offerBody)).toEqual({ status: 403, json: { error: 'PRO_REQUIRED', auction: 'enchere16e' } })
        PROS.add(BUYER)
        ;(db.admin as unknown as { rpc: unknown }).rpc = async () => ({ error: null })
        expect((await post({ ...offerBody, amount: '2600' })).status).toBe(201)
      })
    })

    test('un membre enchérit ; trop bas, c’est refusé', async () => {
      user = { id: BUYER }
      const calls: unknown[] = []
      ;(db.admin as unknown as { rpc: unknown }).rpc = async (fn: string, args: { p_amount: number }) => {
        calls.push([fn, args])
        return args.p_amount < 2500 ? { error: { message: 'BID_TOO_LOW' } } : { error: null }
      }
      expect(await post(offerBody)).toEqual({ status: 409, json: { error: 'BID_TOO_LOW', auction: 'enchere16e' } })
      expect(await post({ ...offerBody, amount: '2600' })).toEqual({ status: 201, json: { ok: true, bid: true, auction: 'enchere16e' } })
      expect(calls[1]).toEqual(['place_auction_bid', { p_token: 'enchere16e', p_bidder: BUYER, p_amount: 2600 }])
      // Une enchère ne crée pas de conversation.
      expect(db.tables.threads).toHaveLength(0)
    })
  })
})

describe('étape 2 : le vendeur répond à l’offre', () => {
  const THIRD = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
  const THIRD_EMAIL = 'troisieme.voisine@example.org'
  const answer = (viewer: string, offerId: string, a: 'accept' | 'decline' | 'counter' | 'sold' | 'release', amount?: number) =>
    answerOffer(db.admin, { threadId: db.tables.sale_offers.find(o => o.id === offerId)!.thread_id as string, viewer: { userId: viewer, guest: null }, offerId, answer: a, amount, locale: 'fr', ip: '203.0.113.9', origin: ORIGIN })
  const openOffer = (threadId: string) => db.tables.sale_offers.find(o => o.thread_id === threadId && o.status === 'open')!

  beforeEach(() => {
    db.tables.profiles.push({ id: THIRD, display_name: 'Inès Voisine', avatar_path: null, pseudo: 'ines16', pseudo_key: 'ines16' })
  })

  test('parcours du brief : 2 300 €, contre-proposition à 2 600 €, l’acheteur accepte, l’objet est réservé', async () => {
    await contactSeller(db.admin, { ...base, buyer: { userId: BUYER }, text: 'Offre de 2 300 €' })
    const threadId = db.tables.threads[0].id as string
    sent = []

    // Le vendeur contre-propose.
    expect(await answer(SELLER, openOffer(threadId).id as string, 'counter', 2600)).toEqual({ ok: true, notified: true })
    expect(db.tables.sale_offers.map(o => [o.author_role, o.amount, o.status])).toEqual([['buyer', 2300, 'countered'], ['seller', 2600, 'open']])
    const [counterMail] = to(BUYER_EMAIL)
    expect(counterMail.subject).toMatch(/^Clement te fait une contre-proposition : 2\s?600\s?€ pour « Apple Vision Pro »$/u)

    // Le vendeur ne peut pas accepter sa propre contre-proposition.
    expect(await answer(SELLER, openOffer(threadId).id as string, 'accept')).toEqual({ ok: false, error: 'NOT_OPEN' })

    // L'acheteur accepte : réservé, le vendeur est prévenu.
    sent = []
    expect(await answer(BUYER, openOffer(threadId).id as string, 'accept')).toEqual({ ok: true, notified: true })
    expect(await reservationOf(db.admin, OBJECT)).toMatchObject({ amount: 2600 })
    expect(to(SELLER_EMAIL)[0].subject).toMatch(/^nora75 a accepté ton offre de 2\s?600\s?€ pour « Apple Vision Pro »$/u)
    const view = (await loadThreadView(db.admin, threadId, { userId: SELLER, guest: null }))!
    expect(view.messages.map(m => m.body)).toEqual(['Offre de 2 300 €', expect.stringMatching(/^Contre-proposition : 2\s?600\s?€\.$/u), expect.stringMatching(/^J’accepte ton offre de 2\s?600\s?€\.$/u)])
    expect(view.role).toBe('seller')

    // La fiche n'accepte plus d'offre nouvelle.
    expect(await loadOfferTarget(db.admin, SHARE, OBJECT)).toMatchObject({ ok: true, target: { reserved: true } })

    // Le vendeur marque l'objet vendu au prix convenu.
    expect(await answer(SELLER, db.tables.sale_offers.find(o => o.status === 'accepted')!.id as string, 'sold')).toEqual({ ok: true, notified: true })
    expect(db.tables.objects.find(o => o.id === OBJECT)).toMatchObject({ status: 'sold', sold_price: 2600 })
  })

  test('accepter : les autres offres ouvertes sont closes, avec un message poli', async () => {
    await contactSeller(db.admin, { ...base, buyer: { userId: BUYER }, text: 'Offre Nora' })
    db.tables.profiles.find(p => p.id === THIRD)
    const emails = { [SELLER]: SELLER_EMAIL, [BUYER]: BUYER_EMAIL, [THIRD]: THIRD_EMAIL }
    ;(db.admin.auth.admin as unknown as { getUserById: unknown }).getUserById = async (id: string) => ({ data: { user: emails[id] ? { email: emails[id], user_metadata: {} } : null } })
    await contactSeller(db.admin, { ...base, offer: { amount: 2000, currency: 'EUR' }, buyer: { userId: THIRD }, ip: '198.51.100.3', text: 'Offre Inès' })
    const [noraThread, inesThread] = db.tables.threads.map(t => t.id as string)
    sent = []
    expect(await answer(SELLER, openOffer(noraThread).id as string, 'accept')).toMatchObject({ ok: true })
    expect(db.tables.sale_offers.find(o => o.thread_id === inesThread)!.status).toBe('closed')
    const inesView = (await loadThreadView(db.admin, inesThread, { userId: THIRD, guest: null }))!
    expect(inesView.messages.at(-1)!.body).toBe('Message automatique : « Apple Vision Pro » vient d’être réservé par une autre personne. Merci pour ton offre ; si la vente ne se fait pas, je reviendrai vers toi ici.')
    expect(to(THIRD_EMAIL)).toHaveLength(1)
    // Une seule réservation par objet.
    expect(await answer(SELLER, db.tables.sale_offers.find(o => o.thread_id === inesThread)!.id as string, 'accept')).toEqual({ ok: false, error: 'NOT_OPEN' })
  })

  test('refuser : l’acheteur est prévenu ; un tiers ne peut pas répondre', async () => {
    await contactSeller(db.admin, { ...base, buyer: { userId: BUYER }, text: 'Offre' })
    const offerId = openOffer(db.tables.threads[0].id as string).id as string
    expect(await answer(THIRD, offerId, 'decline')).toEqual({ ok: false, error: 'NOT_FOUND' })
    sent = []
    expect(await answer(SELLER, offerId, 'decline')).toEqual({ ok: true, notified: true })
    expect(to(BUYER_EMAIL)[0].subject).toMatch(/^Clement a refusé l’offre de 2\s?300\s?€/u)
    expect(await answer(SELLER, offerId, 'accept')).toEqual({ ok: false, error: 'NOT_OPEN' })
  })

  test('contre-proposition sans montant valable : refusée', async () => {
    await contactSeller(db.admin, { ...base, buyer: { userId: BUYER }, text: 'Offre' })
    const offerId = openOffer(db.tables.threads[0].id as string).id as string
    expect(await answer(SELLER, offerId, 'counter', 0)).toEqual({ ok: false, error: 'INVALID_AMOUNT' })
    expect(db.tables.sale_offers[0].status).toBe('open')
  })

  test('quota atteint : la réponse est enregistrée, l’échec est signalé', async () => {
    await contactSeller(db.admin, { ...base, buyer: { userId: BUYER }, text: 'Offre' })
    refused.add(BUYER_EMAIL)
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await answer(SELLER, openOffer(db.tables.threads[0].id as string).id as string, 'decline')).toEqual({ ok: true, notified: false })
    errors.mockRestore()
  })

  test('audit : le vendeur annule une réservation ; l’objet reçoit de nouveau des offres', async () => {
    await contactSeller(db.admin, { ...base, buyer: { userId: BUYER }, text: 'Offre' })
    const offerId = openOffer(db.tables.threads[0].id as string).id as string
    await answer(SELLER, offerId, 'accept')
    sent = []
    // L'acheteur ne peut pas annuler la réservation à la place du vendeur.
    expect(await answer(BUYER, offerId, 'release')).toEqual({ ok: false, error: 'NOT_FOUND' })
    expect(await answer(SELLER, offerId, 'release')).toEqual({ ok: true, notified: true })
    expect(await reservationOf(db.admin, OBJECT)).toBeNull()
    expect(to(BUYER_EMAIL)[0].subject).toBe('Réservation annulée pour « Apple Vision Pro »')
    // Deuxième clic : plus rien à annuler.
    expect(await answer(SELLER, offerId, 'release')).toEqual({ ok: false, error: 'NOT_OPEN' })
    user = { id: THIRD }
    expect((await post({ token: SHARE, objectId: OBJECT, amount: '2900', locale: 'fr' })).status).toBe(201)
  })

  test('audit : une enchère gagnée, pas encore remise, ferme la fiche aux offres', async () => {
    db.tables.auctions.push({
      id: 'a2', user_id: SELLER, token: 'enchere16e', object_ids: [OBJECT], start_price: 2000, reserve_price: null,
      cancelled_at: null, handed_over_at: null, ends_at: '2026-12-15T19:00:00Z',
    })
    db.tables.auction_bids.push({ id: 'b1', auction_id: 'a2', bidder_id: THIRD, amount: 2500, created_at: '2026-12-14T10:00:00Z' })
    user = { id: BUYER }
    expect(await post({ token: SHARE, objectId: OBJECT, amount: '2900', locale: 'fr' })).toEqual({ status: 409, json: { error: 'RESERVED' } })
    // Sans enchère (vente finie sans acheteur) : la fiche reste ouverte.
    db.tables.auction_bids.length = 0
    expect((await post({ token: SHARE, objectId: OBJECT, amount: '2900', locale: 'fr' })).status).toBe(201)
  })

  test('la route refuse une offre nouvelle sur un objet réservé', async () => {
    await contactSeller(db.admin, { ...base, buyer: { userId: BUYER }, text: 'Offre' })
    await answer(SELLER, openOffer(db.tables.threads[0].id as string).id as string, 'accept')
    user = { id: THIRD }
    expect(await post({ token: SHARE, objectId: OBJECT, amount: '2900', locale: 'fr' })).toEqual({ status: 409, json: { error: 'RESERVED' } })
  })
})
