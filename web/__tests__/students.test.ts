// Espace étudiant : règles du site (lib/students.ts), accord avec le SQL
// (supabase/drafts/espace_etudiant.sql, testé à part par
// supabase/drafts/tests/run.sh) et garde-fous sur les pages.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import {
  STUDENT_DEFAULTS, aiRefusalOf, canSendLink, cohortRow, functionErrorCode, normalizeCode,
  normalizeEmail, parseCohortInput, remaining, shouldCreateUser, suggestCode, validateFeedback,
} from '../lib/students'
import { cronAuthorized } from '../lib/studentsServer'
import { TOPICS } from '../components/torix/knowledge'

const repo = (p: string) => readFileSync(path.resolve(__dirname, '../..', p), 'utf8')
const sql = repo('supabase/drafts/espace_etudiant.sql')

describe('code de promotion', () => {
  test('normalisé : majuscules, sans espace', () => {
    expect(normalizeCode(' dijon-7kq2 ')).toBe('DIJON-7KQ2')
    expect(normalizeCode('DIJON 7KQ2')).toBe('DIJON7KQ2')
  })
  test('refusé s’il est mal formé', () => {
    for (const bad of ['', 'abc', 'DIJON_2026', 'é-2026', 'X'.repeat(33), null, 42]) expect(normalizeCode(bad)).toBeNull()
  })
  test('même format que la contrainte SQL', () => {
    expect(sql).toContain("CHECK (code ~ '^[A-Z0-9-]{4,32}$')")
  })
  test('le code proposé est valable', () => {
    const code = suggestCode('Dijon', () => 0.5)
    expect(normalizeCode(code)).toBe(code)
    expect(code.startsWith('DIJON-')).toBe(true)
  })
})

describe('inscription', () => {
  test('adresse e-mail', () => {
    expect(normalizeEmail('  Prenom.Nom@Etu.FR ')).toBe('prenom.nom@etu.fr')
    expect(normalizeEmail('pas-une-adresse')).toBeNull()
  })
  test('le lien ne part que pour un code valable', () => {
    expect(canSendLink('ok')).toBe(true)
    expect(canSendLink('deja')).toBe(true)
    for (const s of ['code', 'ferme', 'complet', 'compte'] as const) expect(canSendLink(s)).toBe(false)
  })
  test('une reconnexion ne crée pas de compte', () => {
    expect(shouldCreateUser('ok')).toBe(true)
    expect(shouldCreateUser('deja')).toBe(false)
  })
  test('le code est revérifié par la base à la création du compte', () => {
    expect(sql).toContain('CREATE TRIGGER on_auth_user_created_student')
    expect(sql).toContain("RAISE EXCEPTION 'STUDENT_CODE_REFUSED'")
  })
})

describe('quota', () => {
  test('valeurs par défaut identiques au SQL', () => {
    // Quotas : valeur par défaut posée en dernier par espace_etudiant_quotas_reduits.sql.
    const reduced = repo('supabase/drafts/espace_etudiant_quotas_reduits.sql')
    expect(reduced).toContain(`ALTER COLUMN analyses_per_student SET DEFAULT ${STUDENT_DEFAULTS.analysesPerStudent};`)
    expect(reduced).toContain(`ALTER COLUMN estimates_per_student SET DEFAULT ${STUDENT_DEFAULTS.estimatesPerStudent};`)
    expect(sql).toContain(`budget_cents          INTEGER     NOT NULL DEFAULT ${STUDENT_DEFAULTS.budgetCents}`)
    expect(sql).toContain(`max_students          INTEGER     NOT NULL DEFAULT ${STUDENT_DEFAULTS.maxStudents}`)
  })
  test('un compte étudiant ne touche jamais aux crédits ni au quota du plan', () => {
    const spend = sql.slice(sql.indexOf('CREATE OR REPLACE FUNCTION public.spend_ai(p_feature'))
    const student = spend.indexOf('public.spend_ai_student(')
    expect(student).toBeGreaterThan(0)
    expect(student).toBeLessThan(spend.indexOf('public.consume_ai_quota('))
    expect(student).toBeLessThan(spend.indexOf('public.consume_ai_credits('))
    const start = sql.indexOf('AS $$', sql.indexOf('FUNCTION public.spend_ai_student('))
    const body = sql.slice(start, sql.indexOf('$$;', start + 5))
    expect(body).toContain("INSERT INTO public.ai_spends")
    expect(body).not.toMatch(/credit|consume_ai_quota|check_and_increment/)
  })
  test('refus de l’IA : un message, jamais une offre', () => {
    expect(aiRefusalOf(429, 'STUDENT_QUOTA_EXCEEDED')).toBe('quota')
    expect(aiRefusalOf(429, 'QUOTA_EXCEEDED')).toBe('quota')
    expect(aiRefusalOf(403, 'STUDENT_SPACE_CLOSED')).toBe('closed')
    expect(aiRefusalOf(500, 'INTERNAL_ERROR')).toBe('error')
  })
  test('code d’erreur des deux formes de réponse', () => {
    expect(functionErrorCode({ ok: false, code: 'STUDENT_QUOTA_EXCEEDED' })).toBe('STUDENT_QUOTA_EXCEEDED')
    expect(functionErrorCode({ error: { code: 'STUDENT_SPACE_CLOSED', message: '…' } })).toBe('STUDENT_SPACE_CLOSED')
    expect(functionErrorCode('texte')).toBeNull()
  })
  test('ce qu’il reste : jamais négatif, rien si le plafond est atteint', () => {
    const base = { analyses_used: 31, analyses_quota: 30, estimates_used: 2, estimates_quota: 12 }
    expect(remaining({ ...base, budget_left: true })).toEqual({ analyses: 0, estimates: 10 })
    expect(remaining({ ...base, budget_left: false })).toEqual({ analyses: 0, estimates: 0 })
  })
  test('le refus côté fonctions IA ne propose ni crédits ni abonnement', () => {
    const aiSpend = repo('supabase/functions/_shared/aiSpend.ts')
    const block = aiSpend.slice(aiSpend.indexOf("spend?.reason === 'STUDENT_QUOTA'"), aiSpend.indexOf("spend?.reason === 'NOT_PREMIUM'"))
    expect(block).toContain('Rien n’est facturé')
    expect(block).not.toMatch(/pack|crédit|Premium/i)
  })
})

describe('isolement', () => {
  test('ni partage, ni vente, ni enchère, ni messagerie', () => {
    for (const table of ['share_links', 'auctions', 'thread_participants', 'objects']) {
      expect(sql).toMatch(new RegExp(`CREATE TRIGGER student_sandbox BEFORE INSERT[^;]*ON public\\.${table}`))
    }
  })
  test('les pages étudiantes n’ouvrent aucun paiement ni partage', () => {
    for (const p of ['web/pages/etudiants/index.tsx', 'web/pages/etudiants/atelier.tsx', 'web/pages/etudiants/connexion.tsx']) {
      const page = repo(p)
      expect(page).not.toMatch(/stripe|\/credits|\/pricing|\/abonnement|paywall|create-share-link|ShareDialog/i)
      expect(page).not.toMatch(/components\/torix/)
    }
  })
})

describe('retour de fin de parcours', () => {
  test('trois réponses obligatoires, champ libre facultatif', () => {
    expect(validateFeedback({ ease: 4, accuracy: 3, wouldUse: 'oui', comment: '  bien  ' })).toEqual({ ease: 4, accuracy: 3, wouldUse: 'oui', comment: 'bien' })
    expect(validateFeedback({ ease: 4, accuracy: 3, wouldUse: 'non' })?.comment).toBe('')
    expect(validateFeedback({ ease: 0, accuracy: 3, wouldUse: 'oui' })).toBeNull()
    expect(validateFeedback({ ease: 4, accuracy: 6, wouldUse: 'oui' })).toBeNull()
    expect(validateFeedback({ ease: 4, accuracy: 3 })).toBeNull()
  })
  test('mêmes réponses possibles que le SQL', () => {
    expect(sql).toContain("would_use IN ('oui', 'peut-etre', 'non')")
  })
})

describe('promotions (tableau de bord)', () => {
  const now = new Date('2026-12-01T10:00:00Z')
  const valid = {
    name: 'DUT Dijon', code: 'dijon-2026', endsAt: '2026-12-20T18:00:00Z', analysesPerStudent: '30',
    estimatesPerStudent: '12', budgetEuros: '200', maxStudents: '160', showUlule: false,
  }
  test('saisie valable', () => {
    const r = parseCohortInput(valid, now)
    expect(r.ok && cohortRow(r.value)).toEqual({
      name: 'DUT Dijon', code: 'DIJON-2026', ends_at: '2026-12-20T18:00:00.000Z',
      analyses_per_student: 30, estimates_per_student: 12, budget_cents: 20000, max_students: 160, show_ulule: false,
    })
  })
  test('budget en euros, virgule acceptée', () => {
    const r = parseCohortInput({ ...valid, budgetEuros: '150,50' }, now)
    expect(r.ok && r.value.budgetCents).toBe(15050)
  })
  test('date de fin passée, quotas absurdes : refusés', () => {
    const r = parseCohortInput({ ...valid, endsAt: '2026-11-30T00:00:00Z', analysesPerStudent: '0', maxStudents: 'beaucoup' }, now)
    expect(r.ok).toBe(false)
    expect(!r.ok && r.errors).toEqual(['endsAt', 'analysesPerStudent', 'maxStudents'])
  })
})

describe('fermeture et purge', () => {
  test('purge planifiée chaque nuit', () => {
    const vercel = JSON.parse(repo('web/vercel.json'))
    expect(vercel.crons).toContainEqual({ path: '/api/cron/etudiants', schedule: expect.any(String) })
  })
  test('la route de purge ne répond qu’avec le secret', () => {
    expect(cronAuthorized('Bearer s3cret', 's3cret')).toBe(true)
    expect(cronAuthorized('Bearer autre', 's3cret')).toBe(false)
    expect(cronAuthorized(undefined, 's3cret')).toBe(false)
    expect(cronAuthorized('Bearer ', undefined)).toBe(false)
    expect(cronAuthorized('Bearer undefined', undefined)).toBe(false)
  })
  test('l’accès se ferme à la date de fin, sans attendre la purge', () => {
    expect(sql).toContain('c.active AND c.ends_at > now() AND c.purged_at IS NULL')
  })
})

describe('Torix sait', () => {
  test('la fiche suit les valeurs par défaut', () => {
    const fiche = TOPICS.find(t => t.id === 'etudiants')!.answer
    expect(fiche).toContain(`${STUDENT_DEFAULTS.analysesPerStudent} analyses et ${STUDENT_DEFAULTS.estimatesPerStudent} estimations`)
    expect(fiche).toContain(`${STUDENT_DEFAULTS.budgetCents / 100} €`)
    expect(fiche).toContain(`${STUDENT_DEFAULTS.maxStudents} étudiants au plus`)
    expect(fiche).toContain('1 c par unité d’analyse, 10 c par estimation')
    expect(sql).toContain("WHEN 'analysis' THEN GREATEST(1, p_units) WHEN 'estimate' THEN 10")
  })
})
