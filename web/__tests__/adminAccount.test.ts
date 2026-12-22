import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadAdminAccount } from '../lib/adminAccount'

const src = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8')
const ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const db = (user: unknown, profile: unknown) => ({
  auth: { admin: { getUserById: async () => ({ data: { user } }) } },
  from: (t: string) => { const q: any = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: profile }), then: (ok: (v: unknown) => void) => ok({ count: t === 'objects' ? 7 : 1 }) }; return q },
}) as never

describe('détail d’un compte au back-office', () => {
  it('l’identité, le forfait et des nombres, rien du contenu', async () => {
    const a = await loadAdminAccount(db({ email: 'g@example.org', email_confirmed_at: 'x', app_metadata: { providers: ['google'] } }, { display_name: 'Gabin', pseudo: null, plan: 'free', created_at: '2026-12-01' }), ID)
    expect(a).toMatchObject({ id: ID, email: 'g@example.org', pseudo: null, plan: 'free', providers: ['google'], counts: { objects: 7, collections: 1, shares: 1 } })
  })
  it('identifiant invalide ou compte inconnu : rien', async () => {
    expect(await loadAdminAccount(db(null, null), 'pas-un-id')).toBeNull()
    expect(await loadAdminAccount(db(null, null), ID)).toBeNull()
  })
  it('la page passe par la garde admin avant de lire quoi que ce soit', () => {
    const page = src('pages/admin/compte.tsx')
    expect(page.indexOf('requireAdminPage(ctx)')).toBeGreaterThan(0)
    expect(page.indexOf('requireAdminPage(ctx)')).toBeLessThan(page.indexOf('loadAdminAccount(adminSupabase()'))
    expect(src('pages/admin.tsx')).toContain('href={`/admin/compte?id=${a.id}`}')
  })
})
