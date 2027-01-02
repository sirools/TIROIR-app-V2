import { describe, expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { LOCALES, isLegalPage, isRecipientPage, legalPageLocale, isTranslated, localeUrl, recipientLocale, retiredLocaleRedirect, untranslatedRedirect } from '../lib/localeRouting'

describe('langues du site', () => {
  test('next.config déclare les mêmes langues que lib/localeRouting', () => {
    const cfg = readFileSync(path.join(__dirname, '../next.config.js'), 'utf8')
    expect(cfg).toContain(`locales: [${LOCALES.map(l => `'${l}'`).join(', ')}]`)
  })


  test('/concept redirige vers la homepage, dans toutes les langues', () => {
    const cfg = readFileSync(path.join(__dirname, '../next.config.js'), 'utf8')
    expect(cfg).toMatch(/source: '\/concept', destination: '\/', permanent: true/)
    // Pas de `locale: false` : Next applique la règle à chaque langue.
    expect(cfg).not.toMatch(/locale: false/)
  })

  test('langues de Tiroir : fr, en, de, es, pt, pas de danois', () => {
    expect([...LOCALES].sort()).toEqual(['de', 'en', 'es', 'fr', 'pt'])
  })

  test('portugais : la homepage seulement, le reste en anglais', () => {
    expect(untranslatedRedirect('pt', '/')).toBeNull()
    expect(untranslatedRedirect('pt', '/pricing')).toBe('/en/pricing')
    expect(untranslatedRedirect('pt', '/about')).toBe('/en/about')
    expect(untranslatedRedirect('pt', '/s/abc123')).toBe('/en/s/abc123')
    expect(untranslatedRedirect('pt', '/logo-tiroir.svg')).toBeNull()
    expect(isTranslated('pt', '/')).toBe(true)
    expect(isTranslated('pt', '/pricing')).toBe(false)
  })

  test('anciennes adresses danoises : vers l’anglais', () => {
    expect(retiredLocaleRedirect('/da')).toBe('/en')
    expect(retiredLocaleRedirect('/da/pricing')).toBe('/en/pricing')
    expect(retiredLocaleRedirect('/da/s/abc123')).toBe('/en/s/abc123')
    expect(retiredLocaleRedirect('/dashboard')).toBeNull()
    expect(retiredLocaleRedirect('/pricing')).toBeNull()
  })

  test('allemand, espagnol : pages traduites servies, le reste en anglais', () => {
    for (const l of ['de', 'es']) {
      expect(untranslatedRedirect(l, '/')).toBeNull()
      expect(untranslatedRedirect(l, '/pricing')).toBeNull()
      expect(untranslatedRedirect(l, '/about')).toBeNull()
      expect(untranslatedRedirect(l, '/s/abc123')).toBeNull()
      expect(untranslatedRedirect(l, '/login')).toBeNull()
      expect(untranslatedRedirect(l, '/cgu')).toBeNull()
      expect(untranslatedRedirect(l, '/admin')).toBe('/en/admin')
      expect(untranslatedRedirect(l, '/logo-tiroir.svg')).toBeNull()
      expect(untranslatedRedirect(l, '/api/health')).toBeNull()
    }
  })

  test('français et anglais : rien ne bouge', () => {
    for (const l of ['fr', 'en', undefined]) expect(untranslatedRedirect(l, '/pricing')).toBeNull()
  })

  test('pages traduites et adresses publiques', () => {
    expect(isTranslated('de', '/pricing')).toBe(true)
    expect(isTranslated('de', '/admin')).toBe(false)
    expect(isTranslated('en', '/about')).toBe(true)
    expect(localeUrl('https://tiroir.app', 'fr', '/')).toBe('https://tiroir.app/')
    expect(localeUrl('https://tiroir.app', 'de', '/')).toBe('https://tiroir.app/de')
    expect(localeUrl('https://tiroir.app', 'fr', '/pricing')).toBe('https://tiroir.app/pricing')
    expect(localeUrl('https://tiroir.app', 'es', '/pricing')).toBe('https://tiroir.app/es/pricing')
  })

  test('destinataire d’un partage : langue du navigateur', () => {
    expect(recipientLocale('de-DE,de;q=0.9,en;q=0.8')).toBe('de')
    expect(recipientLocale('en-GB')).toBe('en')
    expect(recipientLocale('fr-FR,fr;q=0.9,en;q=0.8')).toBeNull()
    expect(recipientLocale('it-IT,it;q=0.9,es;q=0.5')).toBe('es')
    expect(recipientLocale('ja')).toBeNull()
    expect(recipientLocale('en;q=0.4,da;q=0.9')).toBe('en')
    // Partages non traduits en portugais : la langue suivante du navigateur.
    expect(recipientLocale('pt-BR,pt;q=0.9,en;q=0.8')).toBe('en')
    expect(recipientLocale('pt-BR')).toBeNull()
    expect(recipientLocale(null)).toBeNull()
    expect(isRecipientPage('/s/abc/123')).toBe(true)
    expect(isRecipientPage('/pricing')).toBe(false)
  })

  test('pages légales : langue du navigateur, l’anglais pour une langue absente du site', () => {
    expect(isLegalPage('/cgu')).toBe(true)
    expect(isLegalPage('/privacy/')).toBe(true)
    expect(isLegalPage('/conditions-ventes')).toBe(true)
    expect(isLegalPage('/pricing')).toBe(false)
    expect(legalPageLocale('en-US,en;q=0.9')).toBe('en')
    expect(legalPageLocale('de-DE')).toBe('de')
    expect(legalPageLocale('pt-BR,pt;q=0.9')).toBe('en')
    expect(legalPageLocale('fr-FR,fr;q=0.9,en;q=0.8')).toBeNull()
    expect(legalPageLocale('*')).toBeNull()
    expect(legalPageLocale(null)).toBeNull()
  })
})
