import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { legalUrl } from '../../mobile/src/lib/legalLinks'

const mobile = join(__dirname, '..', '..', 'mobile')

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) return name === 'node_modules' ? [] : sources(p)
    return /\.(ts|tsx)$/.test(name) ? [p] : []
  })
}

describe('liens légaux de l’app', () => {
  test('dans la langue de l’app, l’anglais pour une langue absente du site', () => {
    expect(legalUrl('cgu', 'fr')).toBe('https://www.tiroir.app/cgu')
    expect(legalUrl('privacy', 'en')).toBe('https://www.tiroir.app/en/privacy')
    expect(legalUrl('privacy', 'de')).toBe('https://www.tiroir.app/de/privacy')
    expect(legalUrl('cgu', 'es')).toBe('https://www.tiroir.app/es/cgu')
    expect(legalUrl('cgu', 'pt-BR')).toBe('https://www.tiroir.app/en/cgu')
    expect(legalUrl('conditions-ventes', undefined)).toBe('https://www.tiroir.app/en/conditions-ventes')
  })

  test('aucune adresse légale écrite en dur dans l’app (ni /terms, qui n’existe pas)', () => {
    const files = [...sources(join(mobile, 'app')), ...sources(join(mobile, 'src'))]
      .filter(f => !f.endsWith('legalLinks.ts'))
    const hard = files.filter(f => /tiroir\.app\/(cgu|privacy|terms|conditions-ventes)\b/.test(readFileSync(f, 'utf8')))
    expect(hard).toEqual([])
  })

  test('l’écran de confidentialité ne recopie plus la politique', () => {
    const src = readFileSync(join(mobile, 'app', 'privacy.tsx'), 'utf8')
    expect(src).toContain("legalUrl('privacy'")
    expect(src).not.toMatch(/RGPD|Données collectées/)
  })
})
