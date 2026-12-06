import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { CAMPAGNE_TEXTS } from '../locales/campagne.generated'

const WEB = path.join(__dirname, '..')
const read = (rel: string) => readFileSync(path.join(WEB, rel), 'utf8')

/** Un localStorage de poche. */
function stockage(refuse = false) {
  const donnees = new Map<string, string>()
  return {
    donnees,
    getItem: (k: string) => donnees.get(k) ?? null,
    setItem: (k: string, v: string) => { if (refuse) throw new Error('quota'); donnees.set(k, v) },
    removeItem: (k: string) => { donnees.delete(k) },
  }
}

describe('labyrinthe : la progression gardée', () => {
  test('ce qui est enregistré est retrouvé tel quel', async () => {
    const { charger, cleDe, enregistrer } = await import('../labyrinthe/jeu/progression.js')
    const s = stockage()
    const etat = { monde: 4, passages: [1, 2, 3, 4], grippeSou: { bourse: 5 }, canon: false }
    expect(enregistrer(s, cleDe(null), etat)).toBe(true)
    expect(charger(s, cleDe(null))).toEqual({ v: 1, ...etat })
  })

  test('rien de gardé, ou une valeur abîmée : pas de reprise', async () => {
    const { charger, cleDe, valider } = await import('../labyrinthe/jeu/progression.js')
    const s = stockage()
    const cle = cleDe(null)
    expect(charger(s, cle)).toBeNull()
    s.donnees.set(cle, '{pas du json')
    expect(charger(s, cle)).toBeNull()
    expect(valider({ v: 1, monde: 6, passages: [] })).toBeNull()
    expect(valider({ v: 1, monde: 2, passages: [2, 9] })).toBeNull()
    expect(valider({ v: 2, monde: 2, passages: [] })).toBeNull()
    expect(valider({ v: 1, monde: 2, passages: [], grippeSou: { bourse: -3 }, canon: 'oui' }))
      .toEqual({ v: 1, monde: 2, passages: [], grippeSou: null, canon: false })
  })

  test('un navigateur qui refuse le stockage ne casse pas le jeu', async () => {
    const { charger, effacer, enregistrer } = await import('../labyrinthe/jeu/progression.js')
    const s = stockage(true)
    expect(enregistrer(s, 'x', { monde: 1, passages: [1], grippeSou: null, canon: false })).toBe(false)
    expect(charger({ getItem: () => { throw new Error('interdit') } }, 'x')).toBeNull()
    expect(() => effacer({ removeItem: () => { throw new Error('interdit') } }, 'x')).not.toThrow()
  })

  test('chaque lien personnel a sa clé, qui ne contient pas le lien', async () => {
    const { cleDe } = await import('../labyrinthe/jeu/progression.js')
    const a = cleDe('jeton-de-alice'), b = cleDe('jeton-de-bruno')
    expect(a).not.toBe(b)
    expect(a).not.toContain('alice')
    expect(cleDe('jeton-de-alice')).toBe(a)
    expect(cleDe(null)).toBe('labyrinthe-progression')
  })

  test('les fioles déjà traversées comptent encore pour la combinaison au retour', async () => {
    const { COMBINAISON, cheminTrouve, noterPassage, passagesNotes, reprendrePassages } = await import('../labyrinthe/jeu/chemin.js')
    reprendrePassages(COMBINAISON.slice(0, -1))
    expect(cheminTrouve()).toBe(false)
    noterPassage(COMBINAISON.at(-1))
    expect(cheminTrouve()).toBe(true)
    expect(passagesNotes()).toEqual(COMBINAISON)
    reprendrePassages([])
    expect(passagesNotes()).toEqual([])
  })

  test('le jeu reprend au monde gardé et confie sa progression à la page', () => {
    const main = read('labyrinthe/jeu/main.js')
    expect(main).toContain('const depart = reprise ? reprise.monde : 0')
    expect(main).toContain("window.addEventListener('pagehide', sauver)")
    const page = read('pages/labyrinthe.tsx')
    expect(page).toContain('charger(window.localStorage, cle)')
    expect(page).toContain('enregistrer(window.localStorage, cle, etat)')
  })

  test('le repère du monde et le retour au site ont leur texte', () => {
    const t = CAMPAGNE_TEXTS.labyrinthe
    expect(t.worldOf).toContain('{n}')
    expect(t.worldOf).toContain('{total}')
    expect(t.backToSite).toBeTruthy()
    expect(t.endBackToSite).toBeTruthy()
  })
})
