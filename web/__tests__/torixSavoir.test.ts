import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { answerFromSavoir, parseSavoir } from '../lib/torixSavoir'

// savoir.md n'est plus dans ce dépôt public (dépôt privé torix-ai) : ces
// tests ne tournent que là où une copie locale non versionnée existe.
const file = path.resolve(__dirname, '../components/torix/savoir.md')
const md = existsSync(file) ? readFileSync(file, 'utf8') : ''
const entries = parseSavoir(md)

describe.skipIf(!md)('Torix puise dans savoir.md', () => {
  test('chaque puce devient une entrée avec son registre', () => {
    expect(entries.length).toBeGreaterThan(10)
    expect(new Set(entries.map(e => e.register))).toEqual(new Set(['fait', 'principe', 'decision']))
    expect(entries.every(e => e.section && e.text)).toBe(true)
  })

  test('les parties « À compléter » ne sont jamais citées', () => {
    expect(entries.some(e => /compléter/i.test(e.text))).toBe(false)
  })

  test('une puce sur plusieurs lignes est lue en entier', () => {
    const cle = entries.find(e => e.text.startsWith('Une clé ne se donne'))
    expect(cle?.text).toContain('personne ne l')
  })

  test('il répond sur la clé et le Tiroir partagé', () => {
    expect(answerFromSavoir('Qui a la clé des sauvegardes ?', entries)?.text).toContain('personne ne l')
    const t = answerFromSavoir('Qui teste le Tiroir partagé ?', entries)
    expect(t?.text).toContain('Stéphane')
    expect(t?.register).toBe('decision')
  })

  test('sans rapport : il ne répond rien plutôt que d’inventer', () => {
    expect(answerFromSavoir('météo à Tokyo demain', entries)).toBeNull()
  })
})
