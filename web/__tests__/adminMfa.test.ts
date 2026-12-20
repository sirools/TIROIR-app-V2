import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { aalFromToken, adminMfaRequired, hasSecondFactor, mfaRedirect, safeAdminNext } from '../lib/adminMfa'

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
const jwt = (payload: object) => `${b64({ alg: 'HS256' })}.${b64(payload)}.signature`
const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8')

describe('Second facteur du back-office', () => {
  afterEach(() => { delete process.env.ADMIN_MFA })

  it('lit le niveau du jeton, seulement s’il appartient au compte', () => {
    expect(aalFromToken(jwt({ sub: 'u1', aal: 'aal2' }), 'u1')).toBe('aal2')
    expect(aalFromToken(jwt({ sub: 'u1', aal: 'aal1' }), 'u1')).toBe('aal1')
    expect(aalFromToken(jwt({ sub: 'autre', aal: 'aal2' }), 'u1')).toBeNull()
    expect(aalFromToken('pas-un-jeton', 'u1')).toBeNull()
    expect(aalFromToken(null, 'u1')).toBeNull()
  })

  it('exigé par défaut, coupé seulement par ADMIN_MFA=off', () => {
    expect(adminMfaRequired(undefined)).toBe(true)
    expect(adminMfaRequired('')).toBe(true)
    expect(adminMfaRequired('on')).toBe(true)
    expect(adminMfaRequired(' OFF ')).toBe(false)
  })

  it('hasSecondFactor : aal2 entre, aal1 non', async () => {
    const client = (token: string) => ({ auth: { getSession: async () => ({ data: { session: { access_token: token } } }) } })
    expect(await hasSecondFactor(client(jwt({ sub: 'u1', aal: 'aal2' })), 'u1')).toBe(true)
    expect(await hasSecondFactor(client(jwt({ sub: 'u1', aal: 'aal1' })), 'u1')).toBe(false)
    process.env.ADMIN_MFA = 'off'
    expect(await hasSecondFactor(client(jwt({ sub: 'u1', aal: 'aal1' })), 'u1')).toBe(true)
  })

  it('retour sûr : jamais un autre domaine, jamais la page du code elle-même', () => {
    expect(safeAdminNext('/admin/market')).toBe('/admin/market')
    expect(safeAdminNext('//evil.example')).toBe('/admin')
    expect(safeAdminNext('/\\evil.example')).toBe('/admin')
    expect(safeAdminNext('https://evil.example')).toBe('/admin')
    expect(safeAdminNext('/admin/2fa?next=/admin')).toBe('/admin')
    expect(safeAdminNext(undefined)).toBe('/admin')
    expect(mfaRedirect('/admin/market').redirect.destination).toBe('/admin/2fa?next=%2Fadmin%2Fmarket')
  })

  it('chaque garde admin exige le second facteur', () => {
    const auth = read('lib/adminAuth.ts')
    expect(auth.match(/hasSecondFactor\(/g)?.length).toBe(4) // page, API, API Torix, page Marketing
    expect(read('lib/studentsAccessServer.ts').match(/hasSecondFactor\(/g)?.length).toBe(2)
    expect(read('pages/admin.tsx')).toContain('hasSecondFactor(supabase, session.user.id)')
    for (const api of ['settings', 'pro-accounts', 'vat-export', 'business', 'pro-subscription']) {
      expect(read(`pages/api/admin/${api}.ts`), api).toContain('hasSecondFactor(supabase,')
    }
    // Seule exception : la page de saisie du code.
    expect(read('pages/admin/2fa.tsx')).toContain('requireAdminPage(ctx, { secondFactor: false })')
  })
})
