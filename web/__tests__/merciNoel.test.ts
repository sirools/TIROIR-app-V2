// Page de remerciement de Noël (/merci-noel) : prénom du lien, bascule de
// fin de campagne, mesure sans données personnelles, hors référencement,
// emplacement du Lottie.
import { existsSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { CROWDFUNDING } from '../lib/crowdfunding'
import {
  campaignEnded, cleanPrenom, MERCI_NOEL_LOTTIE, MERCI_NOEL_LOTTIE_MAX_BYTES, MERCI_NOEL_PATH, PRENOM_MAX, simulatedNow,
} from '../lib/merciNoel'
import { clickPath, isClickPath, trackedPath } from '../lib/siteEvents'
import { frenchOnlyRedirect } from '../lib/localeRouting'
import { LANDSCAPE, numberSize, PORTRAIT, trail } from '../components/noel/geometry'
import noel from '../locales/noel/fr'

const WEB = path.resolve(__dirname, '..')
const read = (p: string) => readFileSync(path.join(WEB, p), 'utf8')

describe('prénom du lien (?prenom=)', () => {
  test('un prénom simple s’affiche, avec sa majuscule', () => {
    expect(cleanPrenom('Raphael')).toBe('Raphael')
    expect(cleanPrenom('Raphaël')).toBe('Raphaël')
    expect(cleanPrenom('raphaël')).toBe('Raphaël')
    expect(cleanPrenom('Jean-Marc')).toBe('Jean-Marc')
    expect(cleanPrenom("  Anne   d'Arc ")).toBe("Anne d'Arc")
    expect(cleanPrenom('Zoë Ørsted')).toBe('Zoë Ørsted')
  })

  test('du HTML, un script ou tout autre caractère : le paramètre est ignoré', () => {
    for (const bad of ['<script>alert(1)</script>', '<b>Raphaël</b>', 'Raph"onmouseover=x', 'Raphaël1', 'a&b', 'https://x.y', '😀', '{prenom}', '$&']) {
      expect(cleanPrenom(bad), bad).toBeNull()
    }
  })

  test('absent, vide, ou autre chose que du texte : pas de prénom', () => {
    expect(cleanPrenom(undefined)).toBeNull()
    expect(cleanPrenom('')).toBeNull()
    expect(cleanPrenom('   ')).toBeNull()
    expect(cleanPrenom("-'-")).toBeNull()
    expect(cleanPrenom(['Léa', 'Paul'])).toBe('Léa')
    expect(cleanPrenom(42)).toBeNull()
  })

  test('40 caractères au plus', () => {
    const long = 'Marie'.repeat(20)
    expect(Array.from(cleanPrenom(long)!).length).toBe(PRENOM_MAX)
  })

  test('le titre : avec et sans prénom', () => {
    expect(noel.titleNamed.replace('{prenom}', 'Raphaël')).toBe('Merci, Raphaël.')
    expect(noel.title).toBe('Merci.')
  })
})

describe('fin de campagne : bascule sur la date, sans déploiement', () => {
  test('ouverte jusqu’au 21 décembre, terminée à partir du 22', () => {
    expect(campaignEnded(Date.parse('2026-12-06T12:00:00+01:00'))).toBe(false)
    expect(campaignEnded(Date.parse('2026-12-21T23:00:00+01:00'))).toBe(false)
    expect(campaignEnded(Date.parse('2026-12-22T00:00:00+01:00'))).toBe(true)
    expect(campaignEnded(simulatedNow('2026-12-22')!)).toBe(true)
    expect(campaignEnded(simulatedNow('2026-12-21')!)).toBe(false)
  })

  test('la date simulée (?date=) ne lit qu’une date bien formée', () => {
    expect(simulatedNow('2026-12-22')).toBe(Date.parse('2026-12-22T12:00:00+01:00'))
    expect(simulatedNow('22/12/2026')).toBeNull()
    expect(simulatedNow('2026-13-45')).toBeNull()
    expect(simulatedNow(undefined)).toBeNull()
  })

  test('les textes de fin, ceux du brief', () => {
    expect(noel.eyebrowLive).toBe('Campagne Ulule · jusqu’au 21 décembre')
    expect(noel.eyebrowEnded).toBe('Campagne Ulule · décembre 2026')
    expect(noel.ended).toBe('La campagne est terminée. Merci à toutes celles et ceux qui l’ont portée.')
  })

  test('les deux boutons mènent à la cagnotte', () => {
    expect(CROWDFUNDING.url).toBe('https://fr.ulule.com/tiroir-app/')
    const page = read('pages/merci-noel.tsx')
    expect(page).toContain('copyText(CROWDFUNDING.url)')
    expect(page).toContain("crowdfundingLink('merci-noel')")
    expect(page).toContain('target="_blank"')
  })
})

describe('mesure : pages vues et clics, sans le prénom', () => {
  test('le prénom ne part jamais à la mesure', () => {
    expect(trackedPath('/merci-noel?prenom=Rapha%C3%ABl')).toBe('/merci-noel')
    expect(trackedPath('/merci-noel?prenom=Léa&utm_source=mail')).toBe('/merci-noel?utm_source=mail')
    expect(trackedPath('/merci-noel?utm_source=mail&prenom=L')).toBe('/merci-noel?utm_source=mail')
    expect(trackedPath('/pricing')).toBe('/pricing')
    expect(read('components/SiteVisitTracker.tsx')).toContain('const path = trackedPath(rawPath)')
  })

  test('un clic est une ligne à part, écartée des visites du back-office', () => {
    expect(clickPath(MERCI_NOEL_PATH, 'copier-lien')).toBe('/merci-noel?clic=copier-lien')
    expect(isClickPath('/merci-noel?clic=copier-lien')).toBe(true)
    expect(isClickPath('/merci-noel')).toBe(false)
    expect(isClickPath('/merci-noel?utm_source=x')).toBe(false)
    expect(read('pages/admin/marketing.tsx')).toContain(".not('path', 'like', CLICK_PATH_LIKE)")
    expect(read('pages/admin.tsx').match(/from\('site_pageviews'\)[^\n]*CLICK_PATH_LIKE/g)?.length).toBe(4)
  })

  test('la page envoie ses deux clics et rien de personnel', () => {
    const page = read('pages/merci-noel.tsx')
    expect(page).toContain("trackClick(MERCI_NOEL_PATH, 'copier-lien')")
    expect(page).toContain("trackClick(MERCI_NOEL_PATH, 'voir-cagnotte')")
    expect(page).not.toMatch(/trackClick\([^)]*prenom/)
  })
})

describe('hors référencement, aperçu de partage', () => {
  test('français seulement : /en, /de, /es/merci-noel renvoient vers la page française', () => {
    for (const l of ['en', 'de', 'es']) expect(frenchOnlyRedirect(l, MERCI_NOEL_PATH)).toBe(true)
    expect(frenchOnlyRedirect('fr', MERCI_NOEL_PATH)).toBe(false)
    expect(frenchOnlyRedirect('en', '/pricing')).toBe(false)
  })

  test('noindex, et absente du sitemap', () => {
    expect(read('pages/merci-noel.tsx')).toContain('<meta name="robots" content="noindex, nofollow" />')
    expect(read('public/sitemap.xml')).not.toContain('merci-noel')
  })

  test('titre, description et image Open Graph dédiés', () => {
    const page = read('pages/merci-noel.tsx')
    for (const p of ['og:title', 'og:description', 'og:image', 'twitter:card']) expect(page).toContain(`"${p}"`)
    expect(noel.meta.title).toBe('Merci, de la part de Tiroir')
    expect(noel.meta.description).toBe('Cette année, chaque sapin compte. Chaque soutien aussi.')
    expect(existsSync(path.join(WEB, 'public/og/merci-noel.jpg'))).toBe(true)
  })

  test('ni le mot « IA » ni l’intelligence artificielle dans la page', () => {
    const all = JSON.stringify(noel)
    expect(all).not.toMatch(/\bIA\b|intelligence artificielle/i)
  })
})

describe('scène', () => {
  test('la traînée passe par chaque sapin, du plus proche au plus lointain', () => {
    for (const layout of [PORTRAIT, LANDSCAPE]) {
      const { at } = trail(layout)
      expect(at.length).toBe(layout.trees.length)
      for (let i = 1; i < at.length; i++) expect(at[i]).toBeGreaterThan(at[i - 1])
      expect(at[at.length - 1]).toBeCloseTo(1, 6)
      // Du plus proche (bas du cadre) au plus lointain (vers l'horizon).
      const bases = layout.trees.map(t => t.base)
      expect(bases[0]).toBe(Math.max(...bases))
      expect(bases[bases.length - 1]).toBeLessThan(bases[0])
    }
  })

  test('le téléphone reste entier dans les deux cadrages', () => {
    for (const { w, h, phone } of [PORTRAIT, LANDSCAPE]) {
      const a = Math.abs(phone.tilt * Math.PI / 180)
      const halfW = (phone.w * Math.cos(a) + phone.h * Math.sin(a)) / 2
      const halfH = (phone.w * Math.sin(a) + phone.h * Math.cos(a)) / 2
      expect(phone.x - halfW).toBeGreaterThan(0)
      expect(phone.x + halfW).toBeLessThan(w)
      expect(phone.y + halfH).toBeLessThan(h)
    }
  })

  test('animation : seulement transform, opacity et stroke-dashoffset', () => {
    const css = read('components/noel/noel.module.css')
    const frames = css.match(/@keyframes[^{]+\{(?:[^{}]*\{[^}]*\})+\s*\}/g) ?? []
    expect(frames.length).toBeGreaterThan(5)
    for (const f of frames) {
      const props = [...f.matchAll(/([a-z-]+)\s*:/g)].map(m => m[1])
      for (const p of props) expect(['transform', 'opacity', 'stroke-dashoffset'], f).toContain(p)
    }
    expect(css).toContain('prefers-reduced-motion: reduce')
  })

  test('aucune couleur écrite en dur : seulement les jetons', () => {
    for (const f of ['components/noel/noel.module.css', 'components/noel/SceneCss.tsx', 'pages/merci-noel.tsx']) {
      expect(read(f), f).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/)
    }
  })
})

describe('emplacement Lottie (public/lottie/merci-noel.json)', () => {
  const file = path.join(WEB, 'public', MERCI_NOEL_LOTTIE)

  test('la page le détecte au build, sans autre changement', () => {
    const page = read('pages/merci-noel.tsx')
    expect(page).toContain('existsSync(path.join(process.cwd(), \'public\', MERCI_NOEL_LOTTIE))')
    expect(read('components/noel/LottieLayer.tsx')).toContain("import('lottie-web/build/player/lottie_light')")
  })

  test.runIf(existsSync(file))('l’export respecte le cadre (1080 × 1350, 30 i/s, 6 s, < 300 Ko, sans images ni expressions)', () => {
    expect(statSync(file).size).toBeLessThan(MERCI_NOEL_LOTTIE_MAX_BYTES)
    const raw = readFileSync(file, 'utf8')
    const json = JSON.parse(raw)
    expect(json.w).toBe(1080)
    expect(json.h).toBe(1350)
    expect(json.fr).toBe(30)
    expect((json.op - json.ip) / json.fr).toBeLessThanOrEqual(6)
    expect((json.assets ?? []).filter((a: { p?: string }) => typeof a.p === 'string' && /^data:|\.(png|jpe?g|webp)$/i.test(a.p))).toEqual([])
    expect(raw).not.toMatch(/"x"\s*:\s*"/) // expressions Bodymovin
  })
})

describe('scène lisible', () => {
  test('aucun chiffre ne chevauche un autre sapin ni un autre chiffre', () => {
    for (const layout of [PORTRAIT, LANDSCAPE]) {
      const boxes = layout.trees.flatMap((t, i) => {
        const w = t.h * 0.62
        const top = t.base - t.h
        const f = numberSize(t)
        const half = f * 0.33 * String(i + 1).length + 4
        const y = top - t.h * 0.1
        return [
          { kind: 'sapin', i, x0: t.x - w / 2, x1: t.x + w / 2, y0: top, y1: t.base },
          { kind: 'chiffre', i, x0: t.x - half, x1: t.x + half, y0: y - f * 0.75, y1: y + 4 },
        ]
      })
      for (const a of boxes.filter(b => b.kind === 'chiffre')) {
        for (const b of boxes) {
          if (b.i === a.i) continue
          const hit = a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1
          expect(hit, `${layout.w}×${layout.h} : chiffre ${a.i + 1} sur ${b.kind} ${b.i + 1}`).toBe(false)
        }
      }
    }
  })
})
