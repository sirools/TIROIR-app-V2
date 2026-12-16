import { describe, expect, test } from 'vitest'
import {
  assembler,
  assemblerAvecSilences,
  caracteres,
  couplets,
  erreurRequete,
  MAX_CARACTERES,
  MAX_OCTETS_PAR_APPEL,
  morceaux,
  nomComplet,
  nomCouplet,
  slug,
  VOIX,
} from '../lib/torixVoix'

const ok = { langue: 'fr', voix: VOIX.fr.voix[0].id, vitesse: 'normale', hauteur: 0 } as const
const octets = (s: string) => new TextEncoder().encode(s).length

describe('couplets', () => {
  test('une ligne vide sépare deux couplets, les sauts simples restent', () => {
    expect(couplets('a\nb\n\nc\r\n \r\nd\n\n\n\n')).toEqual(['a\nb', 'c', 'd'])
  })
  test('quatre couplets', () => {
    expect(couplets('un\n\ndeux\n\ntrois\n\nquatre')).toHaveLength(4)
  })
  test('texte vide ou blanc : aucun couplet', () => {
    expect(couplets('  \n\n \n')).toEqual([])
  })
  test('caractères comptés couplet par couplet', () => {
    expect(caracteres(couplets('abc\n\nde'))).toBe(5)
  })
})

describe('noms de fichiers', () => {
  test('accents, espaces et signes remplacés', () => {
    expect(slug('Été brûlant !')).toBe('ete-brulant')
    expect(slug('Cœur  d’Ange')).toBe('coeur-d-ange')
    expect(slug('   ')).toBe('sans-titre')
  })
  test('par couplet et complet', () => {
    expect(nomCouplet('Été brûlant', 3)).toBe('torix_ete-brulant_03.mp3')
    expect(nomComplet('Été brûlant')).toBe('torix_ete-brulant_complet.mp3')
  })
})

describe('limites', () => {
  test('texte vide : message clair', () => {
    expect(erreurRequete({ ...ok, texte: '  ' })).toMatch(/vide/)
  })
  test(`au-delà de ${MAX_CARACTERES} caractères : message clair`, () => {
    expect(erreurRequete({ ...ok, texte: 'a'.repeat(MAX_CARACTERES + 1) })).toMatch(/Trop long/)
    expect(erreurRequete({ ...ok, texte: 'a'.repeat(MAX_CARACTERES) })).toBeNull()
  })
  test('voix hors liste (voix premium comprises) refusée', () => {
    expect(erreurRequete({ ...ok, voix: 'fr-FR-Wavenet-A', texte: 'x' })).toMatch(/Voix/)
    expect(erreurRequete({ ...ok, langue: 'en', texte: 'x' })).toMatch(/Voix/)
  })
  test('hauteur bornée', () => {
    expect(erreurRequete({ ...ok, hauteur: 7, texte: 'x' })).toMatch(/Hauteur/)
    expect(erreurRequete({ ...ok, hauteur: Number.NaN, texte: 'x' })).toMatch(/Hauteur/)
  })
  test('le silence se passe de texte', () => {
    expect(erreurRequete({ ...ok, silence: true })).toBeNull()
  })
})

describe('morceaux (5 000 octets par appel Google)', () => {
  test('un couplet court reste entier', () => {
    expect(morceaux('Bonjour.')).toEqual(['Bonjour.'])
  })
  test('un long couplet accentué est coupé entre deux phrases, sans rien perdre', () => {
    const phrase = 'Là-bas, l’été brûlé chante à côté des étoiles. '
    const texte = phrase.repeat(110).trim() // ~5 000 caractères, plus d'octets
    expect(octets(texte)).toBeGreaterThan(MAX_OCTETS_PAR_APPEL)
    const m = morceaux(texte)
    expect(m.length).toBeGreaterThan(1)
    for (const p of m) {
      expect(octets(p)).toBeLessThanOrEqual(MAX_OCTETS_PAR_APPEL)
      expect(p.endsWith('.')).toBe(true)
    }
    expect(m.join(' ').replace(/\s+/g, ' ')).toBe(texte.replace(/\s+/g, ' '))
  })
  test('une phrase sans ponctuation trop longue est coupée entre deux mots', () => {
    const texte = 'mot '.repeat(1500).trim()
    const m = morceaux(texte)
    expect(m.length).toBeGreaterThan(1)
    for (const p of m) expect(octets(p)).toBeLessThanOrEqual(MAX_OCTETS_PAR_APPEL)
    expect(m.join(' ')).toBe(texte)
  })
})

describe('assemblage MP3', () => {
  const id3 = (corps: number[]) => new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, corps.length, ...corps])
  test('les étiquettes ID3 sont retirées, les trames enchaînées', () => {
    const a = new Uint8Array([...id3([1, 2, 3]), 0xff, 0xf3, 0xaa])
    const b = new Uint8Array([0xff, 0xf3, 0xbb])
    expect([...assembler([a, b])]).toEqual([0xff, 0xf3, 0xaa, 0xff, 0xf3, 0xbb])
  })
  test('un silence entre deux couplets, pas avant ni après', () => {
    const c = (n: number) => new Uint8Array([n])
    expect([...assemblerAvecSilences([c(1), c(2), c(3)], c(0))]).toEqual([1, 0, 2, 0, 3])
    expect([...assemblerAvecSilences([c(1)], c(0))]).toEqual([1])
  })
})
