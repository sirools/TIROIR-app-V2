// Back-office bac à sable (atelier Gobelins) : impossible à allumer hors de
// la pré-prod, jamais d'écriture dans app_settings, jamais d'e-mail, et
// aucune garde existante élargie.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { mergeSandboxSettings, sandboxBackofficeEnabled, sandboxSettingsPatch, SANDBOX_SETTINGS } from '../lib/sandboxBackoffice'
import { SANDBOX_EMAIL_TEMPLATES, sandboxTemplate } from '../lib/sandboxEmails'
import { normalizeAppSettings } from '../lib/adminSimulation'
import { adminNavFor } from '../lib/adminNav'

const PREPROD = 'https://qjcwunmfhgkflebguoxo.supabase.co'
const PROD = 'https://jsduaelevpwflvwhhhvx.supabase.co'
const envOf = (vars: Record<string, string>) => (name: string) => vars[name]
const web = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8')

describe('trois verrous : pré-prod seulement', () => {
  test('base de prod : refusé, toutes variables posées', () => {
    expect(sandboxBackofficeEnabled(envOf({ BACKOFFICE_SANDBOX: 'true', EMAIL_SANDBOX: 'true', NEXT_PUBLIC_SUPABASE_URL: PROD }))).toBe(false)
  })
  test('base inconnue ou adresse trompeuse : refusé', () => {
    for (const url of ['', 'https://exemple.supabase.co', `${PREPROD}.pirate.com`, `https://pirate.com/?${PREPROD}`]) {
      expect(sandboxBackofficeEnabled(envOf({ BACKOFFICE_SANDBOX: 'true', EMAIL_SANDBOX: 'true', NEXT_PUBLIC_SUPABASE_URL: url }))).toBe(false)
    }
  })
  test('pré-prod sans BACKOFFICE_SANDBOX : refusé', () => {
    expect(sandboxBackofficeEnabled(envOf({ NEXT_PUBLIC_SUPABASE_URL: PREPROD }))).toBe(false)
    expect(sandboxBackofficeEnabled(envOf({ BACKOFFICE_SANDBOX: 'false', NEXT_PUBLIC_SUPABASE_URL: PREPROD }))).toBe(false)
  })
  test('pré-prod + BACKOFFICE_SANDBOX : accepté (le bac à sable des e-mails y est toujours actif)', () => {
    expect(sandboxBackofficeEnabled(envOf({ BACKOFFICE_SANDBOX: 'true', NEXT_PUBLIC_SUPABASE_URL: PREPROD }))).toBe(true)
  })
})

describe('réglages : la copie de l’étudiant', () => {
  test('seulement les quotas et coûts permis', () => {
    for (const key of ['student_space_enabled', 'supabase_plan_monthly_usd', 'monthly_ai_spend_alert_usd', 'is_admin', '__proto__', 'toString', 'constructor']) {
      expect(sandboxSettingsPatch(JSON.parse(`{"${key}": 1}`)).ok).toBe(false)
    }
    expect(sandboxSettingsPatch({ free_ai_quota_monthly: 12 })).toEqual({ ok: true, settings: { free_ai_quota_monthly: 12 } })
  })
  test('bornes, entiers, nombres', () => {
    expect(sandboxSettingsPatch({ free_ai_quota_monthly: -1 }).ok).toBe(false)
    expect(sandboxSettingsPatch({ free_ai_quota_monthly: 1001 }).ok).toBe(false)
    expect(sandboxSettingsPatch({ free_ai_quota_monthly: 2.5 }).ok).toBe(false)
    expect(sandboxSettingsPatch({ free_ai_quota_monthly: '12' }).ok).toBe(false)
    expect(sandboxSettingsPatch({ estimated_cost_per_ai_analysis_usd: 0.004 }).ok).toBe(true)
    expect(sandboxSettingsPatch([1]).ok).toBe(false)
    expect(sandboxSettingsPatch(null).ok).toBe(false)
  })
  test('fusion : la copie recouvre la pré-prod ; une copie invalide est ignorée', () => {
    const base = normalizeAppSettings({})
    expect(mergeSandboxSettings(base, { free_ai_quota_monthly: 3 }).free_ai_quota_monthly).toBe(3)
    expect(mergeSandboxSettings(base, { free_ai_quota_monthly: 3, supabase_plan_monthly_usd: 0 })).toEqual(base)
  })
  test('chaque réglage permis existe dans app_settings', () => {
    const base = normalizeAppSettings({})
    for (const key of Object.keys(SANDBOX_SETTINGS)) expect(key in base).toBe(true)
  })
})

describe('gabarits d’e-mails', () => {
  test('les vrais gabarits, remplis : sujet, HTML, texte', () => {
    expect(SANDBOX_EMAIL_TEMPLATES.length).toBeGreaterThanOrEqual(4)
    for (const t of SANDBOX_EMAIL_TEMPLATES) {
      const e = t.render('https://tiroir-preprod.vercel.app')
      expect(e.subject.length).toBeGreaterThan(3)
      expect(e.html).toContain('<')
      expect(e.text.length).toBeGreaterThan(10)
      expect(e.subject).not.toMatch(/\{\w+\}/)
    }
  })
  test('gabarit inconnu : null', () => {
    expect(sandboxTemplate('inconnu')).toBeNull()
    expect(sandboxTemplate({})).toBeNull()
  })
})

describe('navigation', () => {
  const student = { email: 'etudiant01@atelier.tiroir.invalid', email_confirmed_at: '2026-12-19T00:00:00Z' }
  const saved = { ...process.env }
  afterEach(() => { process.env = { ...saved } })

  test('un compte du bac à sable ne voit que le bac à sable', () => {
    process.env.TORIX_OWNER_EMAIL = student.email   // même s'il portait l'adresse du propriétaire
    expect(adminNavFor(student, false, { isSandbox: true }).sections.map(s => s.key)).toEqual(['bac-a-sable'])
  })
  test('un admin hors pré-prod ne voit pas le bac à sable', () => {
    process.env.BACKOFFICE_SANDBOX = 'true'
    process.env.NEXT_PUBLIC_SUPABASE_URL = PROD
    expect(adminNavFor(student, true).sections.map(s => s.key)).not.toContain('bac-a-sable')
  })
  test('un admin de la pré-prod, bac à sable allumé, le voit', () => {
    process.env.BACKOFFICE_SANDBOX = 'true'
    process.env.NEXT_PUBLIC_SUPABASE_URL = PREPROD
    expect(adminNavFor(student, true).sections.map(s => s.key)).toContain('bac-a-sable')
  })
})

describe('gardes', () => {
  test('les gardes existantes ne connaissent pas le bac à sable', () => {
    for (const f of ['lib/adminAuth.ts', 'lib/studentsAccessServer.ts', 'lib/torixOwner.ts']) expect(web(f)).not.toMatch(/sandbox/i)
  })
  test('la page vérifie la pré-prod avant de lire la session', () => {
    const src = web('lib/sandboxAccessServer.ts')
    const page = src.slice(src.indexOf('export async function requireSandboxPage'))
    expect(page.indexOf('sandboxEnabledHere()')).toBeLessThan(page.indexOf('auth.getUser()'))
    expect(web('pages/admin/bac-a-sable.tsx')).toMatch(/const guard = await requireSandboxPage\(ctx\)\n\s+if \(!guard\.ok\) return guard\.result/)
  })
  test('chaque route /api/sandbox commence par requireSandboxApi', () => {
    const dir = join(__dirname, '..', 'pages', 'api', 'sandbox')
    const files = readdirSync(dir)
    expect(files.length).toBeGreaterThan(0)
    for (const f of files) {
      const src = readFileSync(join(dir, f), 'utf8')
      const body = src.slice(src.indexOf('export default async function handler'))
      expect(body).toMatch(/^export default async function handler\(req: NextApiRequest, res: NextApiResponse\) \{\n\s+const user = await requireSandboxApi\(req, res\)\n\s+if \(!user\) return/)
    }
  })
  test('le bac à sable n’écrit jamais app_settings', () => {
    for (const f of ['pages/api/sandbox/settings.ts', 'pages/api/sandbox/emails.ts', 'pages/admin/bac-a-sable.tsx']) {
      expect(web(f)).not.toMatch(/from\('app_settings'\)\.(update|upsert|insert|delete)/)
    }
  })
})

// ── Les routes, avec une base et une session simulées ─────────────────

const db = vi.hoisted(() => ({ inserted: [] as unknown[], upserted: [] as unknown[], count: 0 }))
const userRef = vi.hoisted(() => ({ current: null as null | { id: string; email: string } }))

vi.mock('../lib/sandboxAccessServer', () => ({
  requireSandboxApi: async (_req: unknown, res: { status: (n: number) => { end: () => void } }) => {
    if (!userRef.current) { res.status(404).end(); return null }
    return userRef.current
  },
}))
vi.mock('../lib/supabase', () => ({
  adminSupabase: () => ({
    from: (table: string) => {
      const chain = {
        select: () => chain, eq: () => chain, single: async () => ({ data: db.inserted.at(-1), error: null }),
        insert: (row: unknown) => { db.inserted.push({ table, ...(row as object), id: 1, created_at: 'x' }); return chain },
        upsert: async (row: unknown) => { db.upserted.push({ table, row }); return { error: null } },
        delete: () => chain,
        then: (resolve: (v: unknown) => void) => resolve({ count: db.count, error: null }),
      }
      return chain
    },
  }),
}))

type Res = { statusCode: number; body: unknown; status: (c: number) => Res; json: (b: unknown) => Res; end: () => Res; setHeader: () => void }
const call = async (path: string, method: string, body?: unknown, query: Record<string, string> = {}) => {
  const handler = (await import(path)).default
  const res: Res = {
    statusCode: 0, body: null, setHeader: () => {},
    status(c) { this.statusCode = c; return this }, json(b) { this.body = b; return this }, end() { return this },
  }
  await handler({ method, body, query, headers: {} }, res)
  return res
}

describe('routes du bac à sable', () => {
  const fetchMock = vi.fn()
  beforeEach(() => {
    db.inserted = []; db.upserted = []; db.count = 0
    userRef.current = { id: 'u1', email: 'etudiant01@atelier.tiroir.invalid' }
    fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock)
    vi.spyOn(console, 'info').mockImplementation(() => {})
    process.env.NEXT_PUBLIC_SUPABASE_URL = PREPROD
    process.env.RESEND_API_KEY = 're_test'
  })
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); delete process.env.RESEND_API_KEY })

  test('sans accès : 404', async () => {
    userRef.current = null
    expect((await call('../pages/api/sandbox/emails', 'POST', { template: 'enchere-depassee' })).statusCode).toBe(404)
    expect((await call('../pages/api/sandbox/settings', 'POST', { settings: {} })).statusCode).toBe(404)
  })

  test('« envoyer » : rien ne part, la décision est journalisée, adresse masquée', async () => {
    const res = await call('../pages/api/sandbox/emails', 'POST', { template: 'enchere-depassee' })
    expect(res.statusCode).toBe(200)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(db.inserted).toHaveLength(1)
    expect(db.inserted[0]).toMatchObject({ table: 'sandbox_email_log', user_id: 'u1', decision: 'drop', recipient_masked: 'e***@atelier.tiroir.invalid' })
    expect(JSON.stringify(db.inserted[0])).not.toContain('etudiant01@')
  })

  test('même une adresse autorisée ne part pas d’ici', async () => {
    userRef.current = { id: 'u2', email: 'fondateur@exemple.fr' }
    process.env.EMAIL_SANDBOX_ALLOW = 'fondateur@exemple.fr'
    const res = await call('../pages/api/sandbox/emails', 'POST', { template: 'merci-campagne' })
    delete process.env.EMAIL_SANDBOX_ALLOW
    expect(res.statusCode).toBe(200)
    expect(db.inserted[0]).toMatchObject({ decision: 'send' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test('journal plein : 429', async () => {
    db.count = 200
    expect((await call('../pages/api/sandbox/emails', 'POST', { template: 'enchere-depassee' })).statusCode).toBe(429)
  })

  test('aperçu : le rendu, sans journal', async () => {
    const res = await call('../pages/api/sandbox/emails', 'GET', undefined, { template: 'nouveau-message' })
    expect(res.statusCode).toBe(200)
    expect((res.body as { email: { subject: string } }).email.subject.length).toBeGreaterThan(3)
    expect(db.inserted).toHaveLength(0)
  })

  test('réglages : sa ligne seulement, réglages permis seulement', async () => {
    expect((await call('../pages/api/sandbox/settings', 'POST', { settings: { student_space_enabled: 1 } })).statusCode).toBe(400)
    const ok = await call('../pages/api/sandbox/settings', 'POST', { settings: { free_ai_quota_monthly: 5 } })
    expect(ok.statusCode).toBe(200)
    expect(db.upserted).toEqual([{ table: 'sandbox_settings', row: expect.objectContaining({ user_id: 'u1', settings: { free_ai_quota_monthly: 5 } }) }])
  })
})
