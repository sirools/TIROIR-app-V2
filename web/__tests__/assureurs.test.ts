import { describe, expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import {
  DEMO_FIELDS, INSURED_RANGES, INSURERS_PATH, SAMPLE_MACHINES, parseDemoRequest, renderDemoEmail, sampleTotal,
} from '../lib/insurers'
import { LOCALES, isTranslated, localeUrl, untranslatedRedirect } from '../lib/localeRouting'
import { ASSUREURS_COPY } from '../locales/assureurs'
import { COPIES } from '../locales'

const web = (...p: string[]) => path.join(__dirname, '..', ...p)

/** Tous les textes d'un objet, à plat. */
const texts = (v: unknown): string[] =>
  typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(texts) : []

const valid = {
  nom: 'Camille Martin',
  societe: 'Assurances Exemple',
  fonction: 'Responsable sinistres',
  email: 'camille@exemple.fr',
  assures: 'de10kA100k',
  message: '',
}

describe('page Tiroir pour les assureurs (/assureurs)', () => {
  test('chaque langue du site a tous les textes, sans trou', () => {
    for (const l of LOCALES) {
      const t = ASSUREURS_COPY[l]
      expect(Object.keys(t.rapport.machines).sort()).toEqual(SAMPLE_MACHINES.map(m => m.key).sort())
      expect(Object.keys(t.demo.tranches)).toEqual([...INSURED_RANGES])
      expect(Object.keys(t.demo.champs).sort()).toEqual(Object.keys(DEMO_FIELDS).sort())
      for (const s of texts(t)) expect(s.trim(), l).not.toBe('')
      expect(COPIES[l].layout.insurers.trim()).not.toBe('')
    }
  })

  test('règles du brief : l’API est « bientôt disponible », l’exemple est fictif, aucun chiffre de gain de temps', () => {
    const fr = ASSUREURS_COPY.fr
    expect(fr.hero.titre).toBe('Quand tout a brûlé, il reste le tiroir.')
    expect(fr.api.badge).toBe('Bientôt disponible')
    expect(fr.rapport.avertissement).toMatch(/fictives/)
    expect(fr.rapport.mention).toMatch(/ordre de grandeur, pas une expertise/)
    for (const l of LOCALES) {
      for (const s of texts(ASSUREURS_COPY[l])) {
        // Ni pourcentage ni durée chiffrée (« 30 % », « 2 semaines », « 10 jours »…).
        expect(s, `${l} : ${s}`).not.toMatch(/\d\s*%|\d+\s*(jours?|semaines?|mois|heures?|days?|weeks?|months?|hours?|días|semanas|meses|horas|Tage|Wochen|Monate|Stunden)\b/i)
        // Aucun prix affiché.
        expect(s, `${l} : ${s}`).not.toMatch(/€|\bEUR\b/)
      }
    }
  })

  test('la page est traduite dans les quatre langues et dans le sitemap', () => {
    const sitemap = readFileSync(web('public/sitemap.xml'), 'utf8')
    for (const l of LOCALES) {
      expect(isTranslated(l, INSURERS_PATH)).toBe(true)
      expect(untranslatedRedirect(l, INSURERS_PATH)).toBeNull()
      expect(sitemap).toContain(`<loc>${localeUrl('https://www.tiroir.app', l, INSURERS_PATH)}</loc>`)
    }
  })

  test('les machines de l’exemple datent d’avant l’incendie de 2017', () => {
    for (const m of SAMPLE_MACHINES) expect(m.recordedOn < '2017-01-01').toBe(true)
    expect(sampleTotal()).toBe(SAMPLE_MACHINES.reduce((s, m) => s + m.value, 0))
  })
})

describe('formulaire « Demander une démo »', () => {
  test('une demande complète passe ; le message est facultatif', () => {
    const r = parseDemoRequest(valid)
    expect(r.ok).toBe(true)
  })

  test('les champs obligatoires et l’e-mail sont vérifiés', () => {
    const r = parseDemoRequest({ ...valid, nom: '  ', email: 'pas-un-email', assures: 'beaucoup' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.errors).toEqual({ nom: 'requis', email: 'emailInvalide', assures: 'requis' })
    expect(parseDemoRequest(null).ok).toBe(false)
  })

  test('ne garde que les champs listés, coupés à leur longueur', () => {
    const r = parseDemoRequest({ ...valid, telephone: '0600000000', message: 'x'.repeat(10_000) })
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(Object.keys(r.data).sort()).toEqual(Object.keys(DEMO_FIELDS).sort())
      expect(r.data.message).toHaveLength(DEMO_FIELDS.message)
    }
  })

  test('l’e-mail échappe le HTML et garde un objet sur une ligne', () => {
    const r = parseDemoRequest({ ...valid, societe: 'ACME\n<script>', message: '<b>bonjour</b>' })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const mail = renderDemoEmail(r.data, 'fr')
    expect(mail.subject).not.toMatch(/\n/)
    expect(mail.html).not.toContain('<script>')
    expect(mail.html).toContain('&lt;b&gt;bonjour&lt;/b&gt;')
    expect(mail.text).toContain('10 000 à 100 000')
  })
})
