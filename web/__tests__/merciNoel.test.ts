import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { campaignEnded, cleanPrenom, simulatedNow, trackedPath } from '../lib/merciNoel'
import { labyrintheKeyOk } from '../lib/labyrintheCle'
import { allumages, CADRES, flocons, TEMPS, trajet } from '../components/noel/sceneGeometry'
import { CAMPAGNE_TEXTS } from '../locales/campagne.generated'

const WEB = path.join(__dirname, '..')
const read = (rel: string) => readFileSync(path.join(WEB, rel), 'utf8')

describe('merci-noel : le prénom du lien', () => {
  test('un prénom simple, accents, tirets et apostrophes', () => {
    expect(cleanPrenom('Raphaël')).toBe('Raphaël')
    expect(cleanPrenom('Jean-Éric')).toBe('Jean-Éric')
    expect(cleanPrenom("Marie d'Arc")).toBe("Marie d'Arc")
    expect(cleanPrenom('  Anne   Sophie ')).toBe('Anne Sophie')
  })

  test('du HTML, un script ou des signes : ignoré en entier', () => {
    expect(cleanPrenom('<script>alert(1)</script>')).toBeNull()
    expect(cleanPrenom('<b>Léa</b>')).toBeNull()
    expect(cleanPrenom('Léa"onmouseover=x')).toBeNull()
    expect(cleanPrenom('Léa2')).toBeNull()
    expect(cleanPrenom('---')).toBeNull()
    expect(cleanPrenom('')).toBeNull()
    expect(cleanPrenom(undefined)).toBeNull()
  })

  test('40 caractères au plus', () => {
    expect(cleanPrenom('a'.repeat(60))).toHaveLength(40)
  })

  test('jamais envoyé à la mesure, ni la clé, ni la date simulée', () => {
    expect(trackedPath('/merci-noel?prenom=Rapha%C3%ABl&cle=abc&simuler=2026-12-22')).toBe('/merci-noel')
    expect(trackedPath('/merci-noel?utm_source=mail&prenom=Léa')).toBe('/merci-noel?utm_source=mail')
    expect(trackedPath('/pricing?utm_source=x')).toBe('/pricing?utm_source=x')
    expect(trackedPath('/labyrinthe?cle=secret')).toBe('/labyrinthe')
  })
})

describe('merci-noel : fin de campagne', () => {
  test('bascule le 22 décembre 2026, sans déploiement', () => {
    expect(campaignEnded(Date.parse('2026-12-21T12:00:00+01:00'))).toBe(false)
    expect(campaignEnded(Date.parse('2026-12-22T00:00:00+01:00'))).toBe(true)
  })

  test('date simulée : hors production seulement', () => {
    expect(simulatedNow('2026-12-22', true)).toBe(Date.parse('2026-12-22T12:00:00+01:00'))
    expect(simulatedNow('2026-12-22', false)).toBeNull()
    expect(simulatedNow('demain', true)).toBeNull()
  })
})

describe('labyrinthe : la clé', () => {
  const secret = 'une-cle-assez-longue-123'
  test('la bonne clé ouvre, toute autre non', () => {
    expect(labyrintheKeyOk(secret, secret)).toBe(true)
    expect(labyrintheKeyOk('mauvaise', secret)).toBe(false)
    expect(labyrintheKeyOk(undefined, secret)).toBe(false)
    expect(labyrintheKeyOk([secret], secret)).toBe(true)
  })
  test('sans variable configurée (ou trop courte), personne n’entre', () => {
    expect(labyrintheKeyOk('x', undefined)).toBe(false)
    expect(labyrintheKeyOk('court', 'court')).toBe(false)
  })
  test('la clé n’est écrite nulle part dans le code', () => {
    expect(read('lib/labyrintheCle.ts')).toContain('process.env.LABYRINTHE_CLE')
  })
})

describe('merci-noel : la scène', () => {
  test('la traînée allume chaque sapin, du plus proche au plus lointain', () => {
    for (const c of Object.values(CADRES)) {
      const { parts } = trajet(c)
      expect(parts).toHaveLength(c.sapins.length)
      for (let i = 1; i < parts.length; i++) expect(parts[i]).toBeGreaterThan(parts[i - 1])
      expect(parts.at(-1)).toBeCloseTo(1)
      const h = allumages(parts)
      expect(h[0]).toBeGreaterThan(TEMPS.depart)
      expect(h.at(-1)).toBeLessThanOrEqual(TEMPS.merci)
      // Le plus proche est le plus grand.
      expect(c.sapins[0].h).toBe(Math.max(...c.sapins.map(s => s.h)))
    }
  })

  test('30 flocons au plus', () => {
    expect(flocons(100).length).toBeLessThanOrEqual(30)
  })

  test('animations : transform, opacity et stroke-dashoffset seulement', () => {
    const css = read('components/noel/sceneNoel.module.css')
    const frames = [...css.matchAll(/@keyframes\s+\w+\s*\{([\s\S]*?)\n\}/g)].map(m => m[1])
    expect(frames.length).toBeGreaterThan(4)
    for (const body of frames) {
      const props = [...body.matchAll(/([a-z-]+)\s*:/g)].map(m => m[1])
      for (const p of props) expect(['transform', 'opacity', 'stroke-dashoffset']).toContain(p)
    }
    expect(css).toContain('prefers-reduced-motion: reduce')
    expect(css).not.toMatch(/filter|backdrop|blur/)
  })

  test('les couleurs viennent des jetons', () => {
    for (const f of ['components/noel/sceneNoel.module.css', 'components/noel/merciNoel.module.css', 'components/noel/SceneNoel.tsx', 'pages/merci-noel.tsx']) {
      expect(read(f), f).not.toMatch(/#[0-9a-fA-F]{6}\b|rgba?\(/)
    }
  })
})

describe('merci-noel : hors référencement', () => {
  test('noindex, absente du sitemap, labyrinthe exclu de robots.txt', () => {
    expect(read('pages/merci-noel.tsx')).toContain('content="noindex, nofollow"')
    expect(read('public/sitemap.xml')).not.toMatch(/merci-noel|labyrinthe/)
    expect(read('public/robots.txt')).toMatch(/^Disallow: \/labyrinthe$/m)
  })

  test('les textes du brief, au tutoiement', () => {
    const t = CAMPAGNE_TEXTS.merciNoel
    expect(t.titleWithName.replace('{prenom}', 'Raphaël')).toBe('Merci, Raphaël.')
    expect(t.title).toBe('Merci.')
    expect(t.copyButton).toBe('Copier le lien de la cagnotte')
    expect(t.copied).toBe('Lien copié')
    expect(t.message).toContain('Merci de me faire confiance.')
    expect(JSON.stringify(t)).not.toMatch(/\bIA\b|intelligence artificielle|\bvous\b/i)
  })
})
