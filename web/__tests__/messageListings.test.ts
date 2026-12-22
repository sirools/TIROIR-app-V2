// Annonces jointes à un message, sur la base simulée de la messagerie.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { attachListings, listAttachable, listingRefs } from '../lib/messageListings'
import { openDirect } from '../lib/contacts'
import { listThreads, loadThreadView, reply } from '../lib/messagingServer'

const ME = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const GABIN = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const PANT = '11111111-1111-4111-8111-111111111111'
const VASE = '22222222-2222-4222-8222-222222222222'
const SOLD = '33333333-3333-4333-8333-333333333333'
const HIS = '44444444-4444-4444-8444-444444444444'
const ORIGIN = 'https://www.tiroir.app'
const obj = (id: string, o = {}) => ({ id, user_id: ME, title: 'Pantalon', status: 'for_sale', listing_platform: null, quantity: 1, sale_price: 400, sale_price_lot: null, value_currency: '€', listed_at: '2026-12-22', ...o })
const noPhotos = async () => new Map<string, string>()
let db: ReturnType<typeof fakeDb>
let threadId: string

beforeEach(async () => {
  process.env.MESSAGES_KEY = 'cle-de-test'; process.env.RESEND_API_KEY = 'test'
  vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ({ id: 'email' }) }))
  db = fakeDb({
    share_links: [], message_favorites: [],
    objects: [obj(PANT), obj(VASE, { title: 'Vase de Sèvres', sale_price: 1000 }), obj(SOLD, { status: 'sold' }), obj(HIS, { user_id: GABIN })],
    profiles: [{ id: ME, display_name: 'Clément', pseudo: 'Clement', pseudo_key: 'clement' }, { id: GABIN, display_name: 'Gabin', pseudo: 'Gabin', pseudo_key: 'gabin' }],
  }, { [ME]: 'c@example.org', [GABIN]: 'g@example.org' })
  threadId = (await openDirect(db.admin, ME, { pseudo: 'Gabin' }, 'fr') as { threadId: string }).threadId
})
afterEach(() => vi.unstubAllGlobals())
const say = (text: string) => reply(db.admin, { threadId, viewer: { userId: ME, guest: null }, text, ip: null, origin: ORIGIN })
const seenByGabin = async () => (await loadThreadView(db.admin, threadId, { userId: GABIN, guest: null }))!.messages

describe('joindre des annonces', () => {
  test('deux pièces : Gabin voit le texte et deux cartes, sans adresse dans le texte', async () => {
    const r = await attachListings(db.admin, ME, ORIGIN, 'Ça t’intéresse ?', [PANT, VASE])
    expect(r.ok).toBe(true)
    await say((r as { text: string }).text)
    const [m] = await seenByGabin()
    expect(m.body).toBe('Ça t’intéresse ?')
    expect(m.cards.map(c => [c.title, c.price, c.currency, c.available])).toEqual([['Pantalon', 400, 'EUR', true], ['Vase de Sèvres', 1000, 'EUR', true]])
    expect((await listThreads(db.admin, GABIN)).items[0].excerpt).toBe('Ça t’intéresse ? 📦📦')
    // En base, le texte et les liens restent chiffrés.
    expect(JSON.stringify(db.tables.thread_messages)).not.toContain('/vente')
  })
  test('sans texte aussi ; et le même lien de vente resservira', async () => {
    const a = await attachListings(db.admin, ME, ORIGIN, '', [PANT])
    expect(await attachListings(db.admin, ME, ORIGIN, '', [PANT])).toEqual(a)
    expect(db.tables.share_links).toHaveLength(1)
  })
  test('vendue depuis : la carte le dit', async () => {
    await say((await attachListings(db.admin, ME, ORIGIN, '', [PANT]) as { text: string }).text)
    db.tables.objects.find(o => o.id === PANT)!.status = 'sold'
    expect((await seenByGabin())[0].cards[0].available).toBe(false)
  })
  test('ni la pièce d’un autre, ni une pièce vendue, ni plus de cinq ; aucune page n’est créée', async () => {
    for (const ids of [[HIS], [SOLD], [PANT, SOLD], [], Array(6).fill(0).map((_, i) => `${i}${PANT.slice(1)}`), 'x']) {
      expect(await attachListings(db.admin, ME, ORIGIN, 'a', ids)).toEqual({ ok: false, error: 'INVALID_LISTING' })
    }
    expect(db.tables.share_links).toHaveLength(0)
    expect((await listAttachable(db.admin, ME, noPhotos)).map(o => o.id).sort()).toEqual([PANT, VASE])
  })
  test('l’adresse d’un partage ordinaire ou protégé reste du texte, sans rien révéler', async () => {
    db.tables.share_links.push({ token: 'prive123', user_id: ME, object_ids: [PANT], options: { password_protected: true }, expires_at: null, is_archived: false })
    const url = `${ORIGIN}/s/prive123/${PANT}/vente`
    await say(`Regarde ${url}`)
    const [m] = await seenByGabin()
    expect(m).toMatchObject({ body: `Regarde ${url}`, cards: [] })
    expect(listingRefs(`https://tiroir.app.pirate.net/s/prive123/${PANT}/vente`)).toEqual([])
  })
})
