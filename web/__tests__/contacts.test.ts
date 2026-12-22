// Les contacts de la messagerie, sur la base simulée de messagingFlow.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { listContacts, openDirect, setFavorite } from '../lib/contacts'
import { contactSeller, listThreads, reply } from '../lib/messagingServer'

const CLEMENT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const GABIN = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const NORA = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const ORIGIN = 'https://www.tiroir.app'
const AUCTION = { id: '33333333-3333-4333-8333-333333333333', user_id: CLEMENT, title: 'Vase' }
let db: ReturnType<typeof fakeDb>
const contactsOf = async (id: string) => listContacts(db.admin, id, (await listThreads(db.admin, id)).items.map(i => i.id))

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-22T08:00:00Z'), toFake: ['Date'] })
  process.env.MESSAGES_KEY = 'cle-de-test'; process.env.RESEND_API_KEY = 'test'
  vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ({ id: 'email' }) }))
  db = fakeDb({
    auctions: [{ ...AUCTION, token: 'abcdef', object_ids: ['o1'], start_price: 10, currency: 'EUR' }],
    message_favorites: [],
    profiles: [
      { id: CLEMENT, display_name: 'Clément', avatar_path: null, pseudo: 'Clement', pseudo_key: 'clement' },
      { id: GABIN, display_name: 'Gabin', avatar_path: null, pseudo: 'Gabin', pseudo_key: 'gabin' },
      { id: NORA, display_name: 'Nora', avatar_path: null, pseudo: 'nora75', pseudo_key: 'nora75' },
    ],
  }, { [CLEMENT]: 'c@example.org', [GABIN]: 'g@example.org', [NORA]: 'n@example.org' })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })
const write = (userId: string, threadId: string, text: string) => { vi.advanceTimersByTime(60_000); return reply(db.admin, { threadId, viewer: { userId, guest: null }, text, ip: null, origin: ORIGIN }) }
const fromSale = (userId: string) => { vi.advanceTimersByTime(60_000); return contactSeller(db.admin, { auction: AUCTION, buyer: { userId }, text: 'Bonjour', locale: 'fr', ip: null, origin: ORIGIN }) }

describe('écrire à un membre', () => {
  test('par son pseudo exact, sans tenir compte de la casse ; un seul fil dans les deux sens', async () => {
    const a = await openDirect(db.admin, CLEMENT, { pseudo: 'gabin' }, 'fr')
    const b = await openDirect(db.admin, GABIN, { pseudo: 'Clement' }, 'fr')
    expect(a.ok).toBe(true)
    expect(b).toEqual(a)
  })
  test('rien n’apparaît chez l’autre tant que rien n’est écrit', async () => {
    const r = await openDirect(db.admin, CLEMENT, { pseudo: 'Gabin' }, 'fr')
    expect((await contactsOf(GABIN)).contacts).toEqual([])
    expect(await write(CLEMENT, (r as { threadId: string }).threadId, 'Le pantalon est pour toi')).toEqual({ ok: true })
    expect((await contactsOf(GABIN)).contacts.map(c => c.name)).toEqual(['Clement'])
    expect((await contactsOf(CLEMENT)).contacts.map(c => c.name)).toEqual(['Gabin'])
  })
  test('pseudo inconnu, incomplet ou le sien : refusé', async () => {
    for (const pseudo of ['Gab', 'gabin combes', 'inconnu', '']) expect(await openDirect(db.admin, CLEMENT, { pseudo }, 'fr')).toEqual({ ok: false, error: 'NOT_FOUND' })
    expect(await openDirect(db.admin, CLEMENT, { pseudo: 'Clement' }, 'fr')).toEqual({ ok: false, error: 'SELF' })
  })
  test('par l’identifiant du compte : un admin seulement', async () => {
    expect(await openDirect(db.admin, CLEMENT, { accountId: GABIN }, 'fr')).toEqual({ ok: false, error: 'NOT_FOUND' })
    db.tables.profiles.find(p => p.id === CLEMENT)!.is_admin = true
    expect((await openDirect(db.admin, CLEMENT, { accountId: GABIN }, 'fr')).ok).toBe(true)
    expect(await openDirect(db.admin, CLEMENT, { accountId: NORA.replace('c', 'd') }, 'fr')).toEqual({ ok: false, error: 'NOT_FOUND' })
  })
})

describe('contacts et favoris', () => {
  test('une personne qui a écrit pour une vente devient un contact ; favori en tête', async () => {
    await fromSale(GABIN); await fromSale(NORA)
    const before = (await contactsOf(CLEMENT)).contacts
    expect(before.map(c => c.name)).toEqual(['nora75', 'Gabin'])
    expect(await setFavorite(db.admin, CLEMENT, before[1].threadId, true)).toEqual({ ok: true })
    const after = (await contactsOf(CLEMENT)).contacts
    expect(after.map(c => [c.name, c.favorite])).toEqual([['Gabin', true], ['nora75', false]])
    // Ni identifiant de compte, ni adresse, vers le navigateur.
    expect(JSON.stringify(after)).not.toMatch(/bbbbbbbb|example\.org/)
    expect((await contactsOf(GABIN)).contacts[0].favorite).toBe(false)
    await setFavorite(db.admin, CLEMENT, before[1].threadId, false)
    expect((await contactsOf(CLEMENT)).contacts.every(c => !c.favorite)).toBe(true)
  })
  test('la conversation d’autrui n’ouvre rien', async () => {
    await fromSale(GABIN)
    const [{ threadId }] = (await contactsOf(CLEMENT)).contacts
    expect(await openDirect(db.admin, NORA, { threadId }, 'fr')).toEqual({ ok: false, error: 'NOT_FOUND' })
    expect(await setFavorite(db.admin, NORA, threadId, true)).toEqual({ ok: false, error: 'NOT_FOUND' })
  })
})
