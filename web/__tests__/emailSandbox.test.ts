// Bac à sable des e-mails (pré-prod) : EMAIL_SANDBOX=true ne laisse partir
// que les adresses autorisées. Ces tests prouvent la règle, son câblage dans
// le seul point d'envoi du site (sendEmail), et qu'aucun envoi vers Resend
// n'y échappe, dans le site comme dans les Edge Functions.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { isAllowed, maskAddress, sandboxActive, sandboxDecision, SANDBOX_PREFIX } from '../lib/emailSandbox'
import { sendEmail } from '../lib/ululeServer'
import { PREPROD_REF } from '../lib/preprod'

const envOf = (vars: Record<string, string>) => (name: string) => vars[name]
const sandbox = (extra: Record<string, string> = {}) =>
  envOf({ EMAIL_SANDBOX: 'true', EMAIL_SANDBOX_ALLOW: 'fondateur@exemple.fr, @equipe.exemple', ...extra })

describe('règle du bac à sable', () => {
  test('absente ou fausse : rien ne change (la prod)', () => {
    expect(sandboxActive(envOf({}))).toBe(false)
    expect(sandboxActive(envOf({ EMAIL_SANDBOX: 'false' }))).toBe(false)
    expect(sandboxActive(envOf({ EMAIL_SANDBOX: '' }))).toBe(false)
    expect(sandboxDecision('client@gmail.com', envOf({}))).toEqual({ action: 'send', to: 'client@gmail.com', subjectPrefix: '' })
  })

  test('base de pré-prod : toujours actif, même variable oubliée ou à false', () => {
    const preprod = 'https://qjcwunmfhgkflebguoxo.supabase.co'
    expect(sandboxActive(envOf({ NEXT_PUBLIC_SUPABASE_URL: preprod }))).toBe(true)
    expect(sandboxActive(envOf({ SUPABASE_URL: preprod, EMAIL_SANDBOX: 'false' }))).toBe(true)
    // Liste vide : rien ne part, pas même au fondateur.
    expect(sandboxDecision('client@gmail.com', envOf({ SUPABASE_URL: preprod })).action).toBe('drop')
  })

  test('base de prod ou adresse trompeuse : rien ne change', () => {
    expect(sandboxActive(envOf({ NEXT_PUBLIC_SUPABASE_URL: 'https://jsduaelevpwflvwhhhvx.supabase.co' }))).toBe(false)
    expect(sandboxActive(envOf({ SUPABASE_URL: 'https://qjcwunmfhgkflebguoxo.supabase.co.pirate.com' }))).toBe(false)
    expect(sandboxActive(envOf({ SUPABASE_URL: 'pas une url' }))).toBe(false)
  })

  test('activée : true, 1, oui, on', () => {
    for (const v of ['true', 'TRUE', '1', 'oui', 'on', ' yes ']) expect(sandboxActive(envOf({ EMAIL_SANDBOX: v }))).toBe(true)
  })

  test('adresse autorisée : envoyée, sujet préfixé', () => {
    expect(sandboxDecision('Fondateur@Exemple.fr', sandbox())).toEqual({ action: 'send', to: 'fondateur@exemple.fr', subjectPrefix: SANDBOX_PREFIX })
    expect(sandboxDecision('qui@equipe.exemple', sandbox()).action).toBe('send')
  })

  test('toute autre adresse : rien ne part', () => {
    expect(sandboxDecision('client@gmail.com', sandbox())).toEqual({ action: 'drop', originalTo: 'client@gmail.com', reason: 'not_allowed' })
    // Un domaine autorisé ne couvre pas ses sous-domaines ni un suffixe.
    expect(sandboxDecision('x@sous.equipe.exemple', sandbox()).action).toBe('drop')
    expect(sandboxDecision('x@pasequipe.exemple', sandbox()).action).toBe('drop')
    expect(sandboxDecision('fondateur@exemple.fr.pirate.com', sandbox()).action).toBe('drop')
  })

  test('liste vide : rien ne part, pas même au fondateur', () => {
    expect(sandboxDecision('fondateur@exemple.fr', envOf({ EMAIL_SANDBOX: 'true' })).action).toBe('drop')
  })

  test('adresse mal formée ou à plusieurs destinataires : refusée', () => {
    for (const to of ['', 'pas-une-adresse', 'a@b.fr, fondateur@exemple.fr', 'Nom <fondateur@exemple.fr>']) {
      expect(sandboxDecision(to, sandbox()).action).toBe('drop')
    }
    expect(isAllowed('fondateur@exemple.fr;x@y.fr', ['fondateur@exemple.fr'])).toBe(false)
  })

  test('redirection : vers une adresse autorisée seulement, destinataire masqué', () => {
    const d = sandboxDecision('etudiant@gmail.com', sandbox({ EMAIL_SANDBOX_REDIRECT: 'fondateur@exemple.fr' }))
    expect(d).toEqual({
      action: 'redirect', to: 'fondateur@exemple.fr', originalTo: 'etudiant@gmail.com',
      subjectPrefix: `${SANDBOX_PREFIX}(pour e***@gmail.com) `,
    })
    // Une redirection vers une adresse non autorisée ne sert à rien : rien ne part.
    expect(sandboxDecision('etudiant@gmail.com', sandbox({ EMAIL_SANDBOX_REDIRECT: 'autre@gmail.com' })).action).toBe('drop')
  })

  test('journaux : jamais l’adresse en clair', () => {
    expect(maskAddress('Clement@Exemple.fr')).toBe('c***@exemple.fr')
    expect(maskAddress('nimportequoi')).toBe('***')
  })
})

describe('sendEmail (tous les envois du site)', () => {
  const fetchMock = vi.fn()
  const email = { subject: 'Votre vente', html: '<p>x</p>', text: 'x' }
  const saved = { ...process.env }

  beforeEach(() => {
    fetchMock.mockReset()
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ id: 're_1' }) })
    vi.stubGlobal('fetch', fetchMock)
    vi.spyOn(console, 'info').mockImplementation(() => {})
    process.env.RESEND_API_KEY = 're_test'
    delete process.env.EMAIL_SANDBOX
    delete process.env.EMAIL_SANDBOX_ALLOW
    delete process.env.EMAIL_SANDBOX_REDIRECT
    delete process.env.NEXT_PUBLIC_SUPABASE_URL
    delete process.env.SUPABASE_URL
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    process.env = { ...saved }
  })

  const sentBody = () => JSON.parse(fetchMock.mock.calls[0][1].body)

  test('sans bac à sable : envoi inchangé', async () => {
    expect(await sendEmail({ to: 'client@gmail.com', email })).toEqual({ ok: true, id: 're_1' })
    expect(sentBody().to).toEqual(['client@gmail.com'])
    expect(sentBody().subject).toBe('Votre vente')
  })

  test('bac à sable : une adresse non autorisée n’atteint jamais Resend', async () => {
    process.env.EMAIL_SANDBOX = 'true'
    process.env.EMAIL_SANDBOX_ALLOW = 'fondateur@exemple.fr'
    const r = await sendEmail({ to: 'client@gmail.com', email })
    expect(r).toEqual({ ok: true, id: 'sandbox-dropped' })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(String((console.info as unknown as { mock: { calls: unknown[][] } }).mock.calls[0][0])).not.toContain('client@gmail.com')
  })

  test('bac à sable : refuse même sans clé Resend, sans erreur', async () => {
    process.env.EMAIL_SANDBOX = 'true'
    delete process.env.RESEND_API_KEY
    expect(await sendEmail({ to: 'client@gmail.com', email })).toEqual({ ok: true, id: 'sandbox-dropped' })
  })

  test('bac à sable : adresse autorisée envoyée, sujet préfixé', async () => {
    process.env.EMAIL_SANDBOX = 'true'
    process.env.EMAIL_SANDBOX_ALLOW = 'fondateur@exemple.fr'
    await sendEmail({ to: 'fondateur@exemple.fr', email })
    expect(sentBody().to).toEqual(['fondateur@exemple.fr'])
    expect(sentBody().subject).toBe(`${SANDBOX_PREFIX}Votre vente`)
  })

  test('bac à sable : redirection vers le fondateur', async () => {
    process.env.EMAIL_SANDBOX = 'true'
    process.env.EMAIL_SANDBOX_ALLOW = 'fondateur@exemple.fr'
    process.env.EMAIL_SANDBOX_REDIRECT = 'fondateur@exemple.fr'
    await sendEmail({ to: 'etudiant@gmail.com', email })
    expect(sentBody().to).toEqual(['fondateur@exemple.fr'])
    expect(sentBody().subject).toContain('(pour e***@gmail.com)')
  })
})

describe('aucun envoi n’échappe au bac à sable', () => {
  const root = join(__dirname, '..', '..')
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap(name => {
      if (['node_modules', '.next', '__tests__'].includes(name)) return []
      const path = join(dir, name)
      return statSync(path).isDirectory() ? files(path) : /\.(ts|tsx)$/.test(name) ? [path] : []
    })

  test('tout fichier qui écrit à Resend passe par sandboxDecision', () => {
    const writers = [...files(join(root, 'web')), ...files(join(root, 'supabase', 'functions'))]
      .filter(f => /api\.resend\.com|RESEND_API_URL/.test(readFileSync(f, 'utf8')))
      .map(f => relative(root, f))
    expect(writers.sort()).toEqual([
      'supabase/functions/create-share-link/index.ts',
      'supabase/functions/send-lifecycle-emails/index.ts',
      'web/lib/ululeServer.ts',
    ])
    for (const f of writers) expect(readFileSync(join(root, f), 'utf8')).toContain('sandboxDecision(')
  })

  test('la réf. de la pré-prod est la même partout', () => {
    expect(readFileSync(join(root, 'web/lib/emailSandbox.ts'), 'utf8')).toContain(`'${PREPROD_REF}.supabase.co'`)
  })

  test('la règle est la même pour le site et pour les Edge Functions', () => {
    expect(readFileSync(join(root, 'web/lib/emailSandbox.ts'), 'utf8'))
      .toBe(readFileSync(join(root, 'supabase/functions/_shared/emailSandbox.ts'), 'utf8'))
  })
})
