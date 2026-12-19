// Atelier Gobelins, comptes créés d'avance : pré-prod seulement, aucune
// adresse joignable, remise à zéro limitée au lot, cartes hors du dépôt.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import {
  ACCOUNT_DOMAIN, BATCH, accountEmail, accountMetadata, assertOutsideRepo, assertPreprod,
  cardsHtml, generatePassword, isBatchAccount, loginUrl,
} from '../lib/atelierAccounts'
import { sandboxDecision } from '../lib/emailSandbox'

describe('pré-prod seulement', () => {
  test('la prod est refusée', () => {
    expect(() => assertPreprod('https://jsduaelevpwflvwhhhvx.supabase.co')).toThrow(/PROD/)
  })
  test('toute autre base est refusée, y compris par ruse', () => {
    for (const url of ['', 'pas une url', 'https://exemple.supabase.co',
      'https://qjcwunmfhgkflebguoxo.supabase.co.pirate.com', 'https://pirate.com/qjcwunmfhgkflebguoxo.supabase.co']) {
      expect(() => assertPreprod(url)).toThrow()
    }
  })
  test('la pré-prod passe', () => {
    expect(() => assertPreprod('https://qjcwunmfhgkflebguoxo.supabase.co')).not.toThrow()
  })
  test('le script vérifie la base avant toute autre chose', () => {
    const src = readFileSync(join(__dirname, '..', 'scripts', 'preprod-atelier-comptes.ts'), 'utf8')
    expect(src.indexOf('assertPreprod(URL)')).toBeGreaterThan(-1)
    expect(src.indexOf('assertPreprod(URL)')).toBeLessThan(src.indexOf('createClient(URL'))
    expect(src).toContain('delete process.env.RESEND_API_KEY')
  })
})

describe('adresses et mots de passe', () => {
  test('adresses en .invalid, numérotées', () => {
    expect(accountEmail(1)).toBe(`etudiant01@${ACCOUNT_DOMAIN}`)
    expect(accountEmail(30)).toBe(`etudiant30@${ACCOUNT_DOMAIN}`)
    expect(ACCOUNT_DOMAIN.endsWith('.invalid')).toBe(true)
    expect(() => accountEmail(0)).toThrow()
    expect(() => accountEmail(41)).toThrow()
  })
  test('aucun e-mail ne peut leur parvenir, même avec le bac à sable', () => {
    const env = (n: string) => ({ EMAIL_SANDBOX: 'true', EMAIL_SANDBOX_ALLOW: 'fondateur@exemple.fr' } as Record<string, string>)[n]
    expect(sandboxDecision(accountEmail(7), env).action).toBe('drop')
  })
  test('mot de passe : 3 groupes de 4, sans caractère ambigu', () => {
    let i = 0
    const pw = generatePassword(max => (i++ * 7) % max)
    expect(pw).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/)
    expect(pw).not.toMatch(/[01ilo]/)
  })
  test('métadonnées : code normalisé, étiquette du lot', () => {
    expect(accountMetadata(' gobelins-atelier ')).toEqual({ student_cohort_code: 'GOBELINS-ATELIER', locale: 'fr', seed_batch: BATCH })
    expect(() => accountMetadata('x')).toThrow()
    expect(() => accountMetadata('GOBELINS ATELIER')).toThrow()
  })
})

describe('remise à zéro : le lot, rien que le lot', () => {
  const tag = { seed_batch: BATCH }
  test('étiquette ET adresse du lot', () => {
    expect(isBatchAccount({ email: accountEmail(3), user_metadata: tag })).toBe(true)
  })
  test('jamais un autre compte', () => {
    expect(isBatchAccount({ email: accountEmail(3), user_metadata: {} })).toBe(false)
    expect(isBatchAccount({ email: 'fondateur@exemple.fr', user_metadata: tag })).toBe(false)
    expect(isBatchAccount({ email: `prof@${ACCOUNT_DOMAIN}`, user_metadata: tag })).toBe(false)
    expect(isBatchAccount({ email: `etudiant03@${ACCOUNT_DOMAIN}.pirate.com`, user_metadata: tag })).toBe(false)
    expect(isBatchAccount({ email: null, user_metadata: null })).toBe(false)
  })
})

describe('cartes', () => {
  test('jamais dans le dépôt', () => {
    expect(() => assertOutsideRepo('/depot/web/cartes.html', '/depot')).toThrow()
    expect(() => assertOutsideRepo('/depot', '/depot/')).toThrow()
    expect(() => assertOutsideRepo('cartes.html', '/depot')).toThrow()
    expect(() => assertOutsideRepo('/Users/x/Desktop/cartes.html', '/depot')).not.toThrow()
    expect(() => assertOutsideRepo('/depot-bis/cartes.html', '/depot')).not.toThrow()
  })
  test('connexion qui ramène à l’atelier', () => {
    expect(loginUrl('https://preprod.exemple/')).toBe('https://preprod.exemple/login?next=%2Fetudiants%2Fatelier')
  })
  test('une carte par compte, texte échappé', () => {
    const html = cardsHtml('https://preprod.exemple', [
      { email: accountEmail(1), password: 'abcd-efgh-jkmn' },
      { email: '<b>x</b>', password: 'p' },
    ])
    expect(html.match(/class="carte"/g)).toHaveLength(2)
    expect(html).toContain('abcd-efgh-jkmn')
    expect(html).not.toContain('<b>x</b>')
  })
})
