// Données fictives de l'atelier Gobelins (lib/atelierSeed.ts,
// scripts/preprod-atelier-remplir.ts) : jamais un étudiant, jamais une
// vraie adresse, toujours la même base, et un script verrouillé sur la
// pré-prod.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { inflateSync } from 'node:zlib'
import { describe, expect, test } from 'vitest'
import { isBatchAccount } from '../lib/atelierAccounts'
import {
  CATALOGUE, DEMO_MAX, DEMO_METADATA, demoAccount, demoAccounts, demoEmail, demoSubscriptionId,
  isDemoAccount, placeholderPng, planFor, settingsToRestore,
} from '../lib/atelierSeed'

describe('comptes de démonstration', () => {
  test('adresses en .invalid, numérotées, bornées', () => {
    expect(demoEmail(1)).toBe('demo01@atelier.tiroir.invalid')
    expect(demoEmail(DEMO_MAX)).toBe(`demo${DEMO_MAX}@atelier.tiroir.invalid`)
    expect(() => demoEmail(0)).toThrow()
    expect(() => demoEmail(DEMO_MAX + 1)).toThrow()
    expect(() => demoAccounts(0)).toThrow()
  })

  test('jamais rattachés à une promotion (pas de code dans les métadonnées)', () => {
    expect(DEMO_METADATA).not.toHaveProperty('student_cohort_code')
    expect(Object.isFrozen(DEMO_METADATA)).toBe(true)
  })

  test('démonstration et étudiants ne se confondent pas', () => {
    const demo = { email: demoEmail(3), user_metadata: { ...DEMO_METADATA } }
    const student = { email: 'etudiant03@atelier.tiroir.invalid', user_metadata: { seed_batch: 'atelier-gobelins' } }
    expect(isDemoAccount(demo)).toBe(true)
    expect(isBatchAccount(demo)).toBe(false)
    expect(isDemoAccount(student)).toBe(false)
  })

  test('la remise à zéro ne touche jamais un vrai compte', () => {
    expect(isDemoAccount({ email: 'demo01@gmail.com', user_metadata: { ...DEMO_METADATA } })).toBe(false)
    expect(isDemoAccount({ email: demoEmail(1), user_metadata: {} })).toBe(false)
    expect(isDemoAccount({ email: demoEmail(1), user_metadata: { seed_batch: 'atelier-gobelins' } })).toBe(false)
    expect(isDemoAccount({ email: `x${demoEmail(1)}`, user_metadata: { ...DEMO_METADATA } })).toBe(false)
  })
})

describe('contenu inventé', () => {
  test('déterministe : deux remplissages donnent la même base', () => {
    expect(demoAccounts(40)).toEqual(demoAccounts(40))
  })

  test('répartition des plans sur 40 comptes', () => {
    const plans = demoAccounts(40).map(a => a.plan)
    expect(plans.filter(p => p === 'pro')).toHaveLength(3)
    expect(plans.filter(p => p === 'premium')).toHaveLength(9)
    expect(plans.filter(p => p === 'free')).toHaveLength(28)
    expect(planFor(1, 5)).toBe('premium')
  })

  test('chaque compte respecte les limites de son plan et les contraintes de la base', () => {
    for (const a of demoAccounts(DEMO_MAX)) {
      expect(a.collections.length).toBeGreaterThan(0)
      expect(a.collections.length).toBeLessThanOrEqual(4)
      expect(new Set(a.collections.map(c => c.name)).size).toBe(a.collections.length)
      const objects = a.collections.flatMap(c => c.objects)
      if (a.plan === 'free') expect(objects.length).toBeLessThanOrEqual(30)
      for (const o of objects) {
        expect(['owned', 'stored', 'loaned', 'sold']).toContain(o.status)
        for (const v of Object.values(o.attributes)) expect(['string', 'number']).toContain(typeof v)
      }
      expect(a.period === null).toBe(a.plan === 'free')
      for (const c of a.aiCalls) {
        expect(c.cost_usd).toBeGreaterThan(0)
        expect(c.cost_usd).toBeLessThan(0.2)
        expect(c.daysAgo).toBeGreaterThanOrEqual(0)
      }
      if (a.plan === 'free') expect(a.aiCalls.some(c => c.feature === 'photo_enhance')).toBe(false)
    }
  })

  test('coût IA inventé plausible pour 40 comptes (quelques dollars)', () => {
    const cost = demoAccounts(40).flatMap(a => a.aiCalls).reduce((s, c) => s + c.cost_usd, 0)
    expect(cost).toBeGreaterThan(0.5)
    expect(cost).toBeLessThan(15)
  })

  test('noms inventés, abonnements reconnaissables', () => {
    expect(demoAccount(1, 40).displayName).toMatch(/^\p{Lu}\p{Ll}+ [A-Z]\.$/u)
    expect(demoSubscriptionId(7)).toBe('sub_demo_atelier-gobelins_07')
    expect(CATALOGUE.length).toBeGreaterThanOrEqual(4)
  })
})

describe('photo de démonstration', () => {
  test('un vrai PNG, de la bonne taille et de la bonne couleur', () => {
    const png = placeholderPng([242, 105, 0], 16)
    expect(png.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    expect(png.readUInt32BE(16)).toBe(16)
    expect(png.readUInt32BE(20)).toBe(16)
    const idatLen = png.readUInt32BE(33)
    const raw = inflateSync(png.subarray(41, 41 + idatLen))
    expect(raw.length).toBe(16 * (16 * 3 + 1))
    expect([...raw.subarray(1, 4)]).toEqual([242, 105, 0])
    expect(placeholderPng([1, 2, 3]).length).toBeLessThan(50_000)
  })
})

describe('restauration des réglages', () => {
  test('la ligne id = 1, sans id ni dates', () => {
    expect(settingsToRestore({ id: 1, free_ai_quota_monthly: 30, updated_at: 'x' })).toEqual({ free_ai_quota_monthly: 30 })
    expect(() => settingsToRestore({ id: 2 })).toThrow()
    expect(() => settingsToRestore([])).toThrow()
    expect(() => settingsToRestore(null)).toThrow()
  })
})

describe('script', () => {
  const src = readFileSync(join(__dirname, '..', 'scripts', 'preprod-atelier-remplir.ts'), 'utf8')

  test('le verrou pré-prod passe avant tout le reste', () => {
    const lock = src.indexOf('assertPreprod(URL)')
    expect(lock).toBeGreaterThan(0)
    expect(lock).toBeLessThan(src.indexOf('createClient(URL'))
    expect(src).toContain('delete process.env.RESEND_API_KEY')
  })

  test('aucun envoi d’e-mail, aucun mot de passe, sauvegarde hors du dépôt', () => {
    expect(src).not.toMatch(/sendEmail|resend\.com|inviteUserByEmail|generateLink|password/i)
    expect(src).toContain('assertOutsideRepo(backup, REPO)')
  })

  test('lancé contre la prod : refusé, sans rien faire', () => {
    let out = ''
    try {
      execFileSync('npx', ['vite-node', 'scripts/preprod-atelier-remplir.ts', 'remplir'], {
        cwd: join(__dirname, '..'),
        env: { ...process.env, PREPROD_URL: 'https://jsduaelevpwflvwhhhvx.supabase.co', PREPROD_SERVICE_KEY: 'x' },
        stdio: 'pipe',
      })
    } catch (e) {
      out = String((e as { stderr?: Buffer }).stderr ?? '') + String((e as { stdout?: Buffer }).stdout ?? '')
    }
    expect(out).toContain('Base de PROD : refusé.')
  }, 60_000)
})
