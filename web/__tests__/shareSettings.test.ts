import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, test } from 'vitest'
import { cleanWelcome, WELCOME_MAX, hashSharePassword, mergeShareOptions, publicShareOptions, sharePasswordMatches } from '../lib/shareSettings'

const OLD_HASH = hashSharePassword('ancien-mdp')
const privateLink = {
  password_protected: true,
  password_hash: OLD_HASH,
  allow_download: true,
  fields: { values: false },
  contact_name: 'Léa',
  contact_email: 'lea@example.com',
  contact_phone: '0600000000',
}

describe('options envoyées à « Mes partages »', () => {
  test('ni empreinte ni champ inutile à l’affichage', () => {
    const out = publicShareOptions(privateLink)
    expect(out).toEqual({ password_protected: true, contact_name: 'Léa', contact_email: 'lea@example.com', welcome_message: null, sale_mode: false })
    expect(JSON.stringify(out)).not.toContain(OLD_HASH)
    expect(out).not.toHaveProperty('password_hash')
  })

  test('options absentes ou vides', () => {
    expect(publicShareOptions(null)).toEqual({ password_protected: false, contact_name: null, contact_email: null, welcome_message: null, sale_mode: false })
    expect(publicShareOptions({ contact_name: '  ' }).contact_name).toBeNull()
  })

  test('la page passe par publicShareOptions, jamais les options brutes', () => {
    const src = readFileSync(join(__dirname, '../pages/mes-partages.tsx'), 'utf8')
    expect(src).toContain('options: publicShareOptions(l.options)')
    expect(src).not.toMatch(/options:\s*l\.options/)
    expect(src).not.toContain('password_hash')
  })
})

describe('enregistrement des réglages', () => {
  test('sans nouveau mot de passe, l’empreinte existante est gardée', () => {
    for (const password of [undefined, null, '', '   ', 'abc']) {
      const r = mergeShareOptions(privateLink, { isPrivate: true, password })
      expect(r.ok).toBe(true)
      if (r.ok) expect(r.options).toEqual(privateLink)
    }
  })

  test('les autres options en base sont conservées', () => {
    const r = mergeShareOptions(privateLink, { isPrivate: false })
    expect(r).toEqual({ ok: true, options: { ...privateLink, password_protected: false } })
  })

  test('un nouveau mot de passe remplace l’empreinte (même calcul que la vérification)', () => {
    const r = mergeShareOptions(privateLink, { isPrivate: true, password: '  nouveau ' })
    expect(r.ok && r.options.password_hash).toBe(hashSharePassword('nouveau'))
    expect(hashSharePassword('nouveau')).toMatch(/^[0-9a-f]{64}$/)
  })

  test('rendre privé demande un mot de passe s’il n’y en a pas', () => {
    expect(mergeShareOptions({ password_protected: false }, { isPrivate: true, password: '' }))
      .toEqual({ ok: false, error: 'PASSWORD_REQUIRED' })
    expect(mergeShareOptions({ password_protected: true }, { isPrivate: true }))
      .toEqual({ ok: false, error: 'PASSWORD_REQUIRED' })
    expect(mergeShareOptions(null, { isPrivate: true, password: 'abcd' }).ok).toBe(true)
  })
})

describe('vérification du mot de passe', () => {
  test('espaces de bord retirés, comme à l’enregistrement', () => {
    const r = mergeShareOptions(null, { isPrivate: true, password: '  secret ' })
    const hash = r.ok ? String(r.options.password_hash) : ''
    expect(sharePasswordMatches('secret', hash)).toBe(true)
    expect(sharePasswordMatches(' secret  ', hash)).toBe(true)
    expect(sharePasswordMatches('secrets', hash)).toBe(false)
  })

  test('une empreinte faite sans retirer les espaces reste reconnue', () => {
    expect(sharePasswordMatches(' abcd ', hashSharePassword(' abcd '))).toBe(true)
  })

  test('vide ou sans empreinte : refusé', () => {
    expect(sharePasswordMatches('   ', hashSharePassword('   '))).toBe(false)
    expect(sharePasswordMatches('abcd', null)).toBe(false)
    expect(sharePasswordMatches('abcd', '')).toBe(false)
  })
})

describe('mot d’accueil du partage protégé', () => {
  test('nettoyé : bords, lignes vides, longueur, vide → rien', () => {
    expect(cleanWelcome('  Bienvenue chez moi.\r\n\r\n\r\n\nSi tu as la clé, entre.  ')).toBe('Bienvenue chez moi.\n\nSi tu as la clé, entre.')
    expect(cleanWelcome('x'.repeat(WELCOME_MAX + 50))).toHaveLength(WELCOME_MAX)
    for (const v of ['', '   ', null, undefined, 42]) expect(cleanWelcome(v)).toBeNull()
  })

  test('enregistré, remplacé, effacé ; absent de la requête, gardé', () => {
    const set = mergeShareOptions(privateLink, { isPrivate: true, welcome: ' Bienvenue chez moi ' })
    expect(set.ok && set.options.welcome_message).toBe('Bienvenue chez moi')
    expect(set.ok && set.options.password_hash).toBe(OLD_HASH)
    const withWelcome = { ...privateLink, welcome_message: 'Bienvenue' }
    const kept = mergeShareOptions(withWelcome, { isPrivate: true })
    expect(kept.ok && kept.options.welcome_message).toBe('Bienvenue')
    const cleared = mergeShareOptions(withWelcome, { isPrivate: true, welcome: '  ' })
    expect(cleared.ok && 'welcome_message' in cleared.options).toBe(false)
    expect(publicShareOptions(withWelcome).welcome_message).toBe('Bienvenue')
  })

  test('la page protégée ne reçoit que le mot d’accueil, jamais les options', () => {
    const src = readFileSync(join(__dirname, '../pages/s/[token].tsx'), 'utf8')
    expect(src).toContain('gated: true, welcome: cleanWelcome(link.options?.welcome_message)')
    expect(src).not.toMatch(/from '\.\.\/\.\.\/lib\/shareSettings'/)
  })
})
