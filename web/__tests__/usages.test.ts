import { describe, expect, test } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { USAGES, USAGE_PERSONA, USAGES_INDEXED, usagePath } from '../lib/usages'
import { isPersona } from '../lib/personas'
import { isRecipientPage, LOCALE_PATHS, LOCALES, localeUrl, untranslatedRedirect } from '../lib/localeRouting'
import { USAGES_COPY } from '../locales/usages'

const web = (...p: string[]) => path.join(__dirname, '..', ...p)

/** Langues où ces pages sont servies (pas celles limitées par LOCALE_PATHS, comme pt). */
const SERVED = LOCALES.filter(l => !LOCALE_PATHS[l])

/** Tous les textes d'un objet, à plat. */
const texts = (v: unknown): string[] =>
  typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(texts) : []

describe('pages d’entrée par cible (/pour/<cible>)', () => {
  test('chaque langue du site a les textes de chaque cible, et rien de plus', () => {
    for (const l of SERVED) {
      expect(Object.keys(USAGES_COPY[l].cibles)).toEqual([...USAGES])
      for (const u of USAGES) {
        const c = USAGES_COPY[l].cibles[u]
        expect(c.pictos).toHaveLength(3)
        for (const s of texts(c)) expect(s.trim()).not.toBe('')
      }
    }
  })

  test('règles du fondateur : jamais l’IA ni Torix, pas de cagnotte dans les textes', () => {
    const banned = /\b(IA|AI|KI|Torix|Ulule)\b|intelligen|cagnotte|crowdfunding|Crowdfunding/
    for (const l of LOCALES) {
      for (const s of texts(USAGES_COPY[l])) expect(s, `${l} : ${s}`).not.toMatch(banned)
    }
  })

  test('chaque cible a son image (celle du flyer)', () => {
    for (const u of USAGES) expect(existsSync(web('public/usages', `${u}.jpg`)), u).toBe(true)
  })

  test('la page n’annonce la collecte que par le bandeau, sans les blocs des autres publics', () => {
    const src = readFileSync(web('components/usages/UsagePage.tsx'), 'utf8')
    expect(src).toContain('<UluleBandeau medium={`bandeau-${cible}`} />')
    for (const block of ['UluleInvite', 'ForPros', 'ForEveryone', 'Family', 'Value']) {
      expect(src).not.toMatch(new RegExp(`import .*\\b${block}\\b`))
    }
  })

  test('servies dans les quatre langues, sans renvoi vers l’anglais', () => {
    for (const l of ['de', 'es']) {
      expect(untranslatedRedirect(l, '/pour')).toBeNull()
      for (const u of USAGES) expect(untranslatedRedirect(l, usagePath(u))).toBeNull()
      // Une cible inconnue : 404 dans la langue demandée.
      expect(untranslatedRedirect(l, '/pour/inconnue')).toBeNull()
    }
    expect(untranslatedRedirect('pt', '/pour')).toBe('/en/pour')
    expect(isRecipientPage('/pour/mecano')).toBe(false)
  })

  test('le profil proposé à l’inscription existe', () => {
    for (const p of Object.values(USAGE_PERSONA)) expect(isPersona(p), p).toBe(true)
  })

  test('plan du site : les pages y sont si, et seulement si, elles sont indexées', () => {
    const sitemap = readFileSync(web('public/sitemap.xml'), 'utf8')
    for (const p of ['/pour', ...USAGES.map(usagePath)]) {
      for (const l of SERVED) {
        expect(sitemap.includes(`<loc>${localeUrl('https://www.tiroir.app', l, p)}</loc>`), `${l} ${p}`).toBe(USAGES_INDEXED)
      }
    }
  })
})
