import { describe, expect, it } from 'vitest'
import { joinShare, SHARE_OBJECTS_MAX, sharesToJoin } from '../lib/shareJoin'

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const NOW = Date.parse('2026-12-22T08:00:00Z')
type Row = Record<string, any>

/** Base factice : filtre par égalité, garde les mises à jour. */
function db(tables: Record<string, Row[]>) {
  const updates: Row[] = []
  const from = (name: string) => {
    const eqs: [string, unknown][] = []; let patch: Row | null = null
    const rows = () => (tables[name] ?? []).filter(r => eqs.every(([k, v]) => r[k] === v))
    const q: any = {
      select: () => q, order: () => q, limit: () => q,
      eq: (k: string, v: unknown) => { eqs.push([k, v]); return q },
      update: (p: Row) => { patch = p; return q },
      maybeSingle: async () => ({ data: rows()[0] ?? null }),
      then: (ok: (v: unknown) => void) => { if (patch) { rows().forEach(r => Object.assign(r, patch)); updates.push(patch) } ok({ data: rows(), error: null }) },
    }
    return q
  }
  return { admin: { from } as never, updates }
}
const link = (o: Row = {}) => ({ id: U(1), user_id: 'moi', token: 'vente1', title: 'Vente', object_ids: [U(10)], expires_at: null, is_archived: false, ...o })
const object = (o: Row = {}) => ({ id: U(20), user_id: 'moi', status: 'for_sale', ...o })

describe('ajouter une pièce à un partage', () => {
  it('l’ajoute à la fin, sans toucher aux autres ni aux réglages', async () => {
    const { admin, updates } = db({ share_links: [link()], objects: [object()] })
    expect(await joinShare(admin, 'moi', U(1), U(20), NOW)).toEqual({ ok: true, token: 'vente1' })
    expect(updates).toEqual([{ object_ids: [U(10), U(20)] }])
  })
  it('déjà dedans : aucun doublon', async () => {
    const { admin, updates } = db({ share_links: [link({ object_ids: [U(20)] })], objects: [object()] })
    expect((await joinShare(admin, 'moi', U(1), U(20), NOW)).ok).toBe(true)
    expect(updates).toEqual([])
  })
  it('refuse le partage ou l’objet d’un autre compte', async () => {
    for (const t of [{ share_links: [link({ user_id: 'autre' })], objects: [object()] }, { share_links: [link()], objects: [object({ user_id: 'autre' })] }]) {
      const { admin, updates } = db(t)
      expect(await joinShare(admin, 'moi', U(1), U(20), NOW)).toEqual({ ok: false, error: 'NOT_FOUND' })
      expect(updates).toEqual([])
    }
  })
  it('refuse un lien expiré ou archivé, une pièce vendue, un partage plein, une saisie invalide', async () => {
    const run = async (l: Row, o: Row) => { const r = await joinShare(db({ share_links: [link(l)], objects: [object(o)] }).admin, 'moi', U(1), U(20), NOW); return r.ok ? 'ok' : r.error }
    expect(await run({ is_archived: true }, {})).toBe('NOT_AVAILABLE')
    expect(await run({ expires_at: '2026-12-01T00:00:00Z' }, {})).toBe('NOT_AVAILABLE')
    expect(await run({}, { status: 'sold' })).toBe('NOT_AVAILABLE')
    expect(await run({ object_ids: Array.from({ length: SHARE_OBJECTS_MAX }, (_, i) => U(1000 + i)) }, {})).toBe('FULL')
    expect(await joinShare(db({}).admin, 'moi', 'x', U(20), NOW)).toEqual({ ok: false, error: 'INVALID_INPUT' })
  })
  it('ne propose que les partages actifs où la pièce n’est pas', async () => {
    const { admin } = db({ share_links: [link(), link({ id: U(2), object_ids: [U(20)] }), link({ id: U(3), is_archived: true }), link({ id: U(4), user_id: 'autre' })] })
    expect((await sharesToJoin(admin, 'moi', U(20), NOW)).map(s => s.id)).toEqual([U(1)])
  })
})
