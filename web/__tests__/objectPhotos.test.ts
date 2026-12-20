// « Modifier les photos » : règles (chemins, limite, ordre) et API — seul le
// propriétaire, limite de l'offre gratuite, verrou des enchères misées,
// couverture = première photo. Base simulée (support/fakeDb).
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { fitWithin, isOwnNewPath, isSameSet, newPhotoPath, roomLeft, zoomPathOf } from '../lib/objectPhotos'
import { fakeDb } from './support/fakeDb'

const ME = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const OTHER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const OBJ = '44444444-4444-4444-8444-444444444444'
let db: ReturnType<typeof fakeDb>
let user: { id: string } | null
let removed: string[]

vi.mock('../lib/supabase', () => ({ adminSupabase: () => db.admin }))
vi.mock('@supabase/auth-helpers-nextjs', () => ({
  createPagesServerClient: () => ({ auth: { getUser: async () => ({ data: { user } }) } }),
}))
import handler from '../pages/api/objects/photos'

const img = (id: string, position: number, over: Record<string, unknown> = {}) => ({
  id, object_id: OBJ, user_id: ME, storage_path: `${ME}/${OBJ}/${id}.jpg`, zoom_path: null, position, is_cover: position === 0, is_illustration: false, ...over,
})
function setup(plan: string | null, images = [img('p1', 0), img('p2', 1)], extra: Record<string, Record<string, unknown>[]> = {}) {
  db = fakeDb({
    objects: [{ id: OBJ, user_id: ME }],
    profiles: [{ id: ME, plan, pro_expires_at: null }],
    app_settings: [{ id: 1, free_photos_per_object: 3 }],
    object_images: images,
    auctions: [], auction_bids: [], ...extra,
  }, {})
  removed = []
  ;(db.admin as unknown as { storage: unknown }).storage = {
    from: () => ({
      createSignedUrls: async (paths: string[]) => ({ data: paths.map(path => ({ path, signedUrl: `https://signe/${path}` })) }),
      remove: async (paths: string[]) => { removed.push(...paths); return { error: null } },
    }),
  }
}
async function call(method: 'GET' | 'POST', body: Record<string, unknown> = {}) {
  const res = { statusCode: 0, body: null as unknown, setHeader: vi.fn(), status(c: number) { this.statusCode = c; return this }, json(b: unknown) { this.body = b; return this } }
  await handler({ method, body, query: method === 'GET' ? { objectId: OBJ } : {}, headers: {} } as never, res as never)
  return res as typeof res & { body: { photos: { id: string }[]; room: number; locked: boolean; error?: string } }
}
const order = () => db.tables.object_images.slice().sort((a, b) => (a.position as number) - (b.position as number)).map(r => `${r.id}${r.is_cover ? '*' : ''}`)

describe('règles des photos', () => {
  test('chemins : dossier de l’objet, copie HD', () => {
    const p = newPhotoPath(ME, OBJ, 1765900000000, 0)
    expect(isOwnNewPath(p, ME, OBJ)).toBe(true)
    expect(isOwnNewPath(p.replace(ME, OTHER), ME, OBJ)).toBe(false)
    expect(isOwnNewPath(`${ME}/${OBJ}/../x.jpg`, ME, OBJ)).toBe(false)
    expect(zoomPathOf(p)).toMatch(/_hd\.jpg$/)
  })
  test('limite, ordre, taille', () => {
    expect(roomLeft(2, 3)).toBe(1)
    expect(roomLeft(5, 3)).toBe(0)
    expect(roomLeft(40, null)).toBe(10)
    expect(isSameSet(['a', 'b'], ['b', 'a'])).toBe(true)
    expect(isSameSet(['a', 'b'], ['a', 'a'])).toBe(false)
    expect(fitWithin(4000, 3000, 1200)).toEqual({ width: 1200, height: 900 })
    expect(fitWithin(800, 600, 1200)).toEqual({ width: 800, height: 600 })
  })
})

describe('API des photos', () => {
  beforeEach(() => { user = { id: ME }; setup(null) })

  test('seul le propriétaire, et connecté', async () => {
    user = null
    expect((await call('GET')).statusCode).toBe(401)
    user = { id: OTHER }
    expect((await call('GET')).statusCode).toBe(404)
  })

  test('liste signée, place restante de l’offre gratuite', async () => {
    const res = await call('GET')
    expect(res.body.photos.map(p => p.id)).toEqual(['p1', 'p2'])
    expect(res.body.room).toBe(1)
  })

  test('ajout : dans la limite, chemins du compte seulement', async () => {
    const ok = newPhotoPath(ME, OBJ, 1765900000000, 0)
    expect((await call('POST', { objectId: OBJ, action: 'add', paths: [{ path: `${OTHER}/${OBJ}/web_1765900000000_0.jpg` }] })).statusCode).toBe(400)
    expect((await call('POST', { objectId: OBJ, action: 'add', paths: [{ path: ok }, { path: newPhotoPath(ME, OBJ, 1765900000000, 1) }] })).body.error).toBe('LIMIT')
    const res = await call('POST', { objectId: OBJ, action: 'add', paths: [{ path: ok, zoom: true }] })
    expect(res.statusCode).toBe(200)
    const added = db.tables.object_images.find(r => r.storage_path === ok)
    expect(added).toMatchObject({ position: 2, zoom_path: null, user_id: ME })
  })

  test('abonné : illimité, copie HD enregistrée', async () => {
    setup('premium')
    const path = newPhotoPath(ME, OBJ, 1765900000000, 0)
    await call('POST', { objectId: OBJ, action: 'add', paths: [{ path, zoom: true }] })
    expect(db.tables.object_images.find(r => r.storage_path === path)?.zoom_path).toBe(zoomPathOf(path))
  })

  test('nouvelle couverture : jamais deux à la fois (index unique en base)', async () => {
    const real = db.admin.from.bind(db.admin)
    ;(db.admin as unknown as { from: unknown }).from = (table: string) => {
      const q = real(table) as unknown as { then: (r: (v: unknown) => unknown) => Promise<unknown> }
      const then = q.then.bind(q)
      q.then = (resolve) => then((v: unknown) => {
        const covers = db.tables.object_images.filter(r => r.is_cover).length
        return resolve(covers > 1 ? { data: null, error: { message: 'duplicate key value violates unique constraint "object_images_one_cover_idx"' } } : v)
      })
      return q
    }
    const res = await call('POST', { objectId: OBJ, action: 'order', ids: ['p2', 'p1'] })
    expect(res.statusCode).toBe(200)
    expect(order()).toEqual(['p2*', 'p1'])
  })

  test('ordre : la première photo devient la couverture', async () => {
    await call('POST', { objectId: OBJ, action: 'order', ids: ['p2', 'p1'] })
    expect(order()).toEqual(['p2*', 'p1'])
    expect((await call('POST', { objectId: OBJ, action: 'order', ids: ['p2'] })).statusCode).toBe(400)
  })

  test('retrait : fichier supprimé, ordre recalé ; jamais la dernière photo', async () => {
    await call('POST', { objectId: OBJ, action: 'remove', id: 'p1' })
    expect(order()).toEqual(['p2*'])
    expect(removed).toEqual([`${ME}/${OBJ}/p1.jpg`])
    expect((await call('POST', { objectId: OBJ, action: 'remove', id: 'p2' })).body.error).toBe('LAST')
  })

  test('enchère déjà misée : ajouter oui, retirer non', async () => {
    setup(null, [img('p1', 0), img('p2', 1)], {
      auctions: [{ id: 'au1', object_ids: [OBJ], cancelled_at: null }],
      auction_bids: [{ id: 'b1', auction_id: 'au1' }],
    })
    expect((await call('GET')).body.locked).toBe(true)
    expect((await call('POST', { objectId: OBJ, action: 'remove', id: 'p1' })).body.error).toBe('LOCKED')
    expect((await call('POST', { objectId: OBJ, action: 'add', paths: [{ path: newPhotoPath(ME, OBJ, 1765900000000, 0) }] })).statusCode).toBe(200)
  })
})
