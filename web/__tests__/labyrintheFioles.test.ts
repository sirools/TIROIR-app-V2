import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { LABYRINTHE_COOKIE, labyrintheCookieValue } from '../lib/labyrintheCle'
import { pistesDe, PISTE } from '../lib/labyrintheSon'
import { bornesBoucle, pisteAJouer, pisteDuMonde } from '../components/labyrinthe/bandeSon'
import { CAMPAGNE_TEXTS } from '../locales/campagne.generated'

// Supabase Storage simulé : aucune piste réelle n'est lue.
const signees: string[] = []
vi.mock('../lib/supabase', () => ({
  adminSupabase: () => ({
    storage: {
      from: (bucket: string) => ({
        createSignedUrl: async (chemin: string, duree: number) => {
          signees.push(`${bucket}/${chemin}:${duree}`)
          return chemin.endsWith('absente.m4a') ? { data: null, error: { message: 'x' } } : { data: { signedUrl: `https://stockage.test/${chemin}?token=t` }, error: null }
        },
      }),
    },
  }),
}))

import son from '../pages/api/labyrinthe/son/[piste]'

const WEB = path.join(__dirname, '..')
const read = (rel: string) => readFileSync(path.join(WEB, rel), 'utf8')
const CLE = 'cle-des-tests-labyrinthe-2026'

describe('labyrinthe : le chemin de fioles', () => {
  test('la combinaison existe dans la matrice des portails et finit au monde du canon', async () => {
    const { COMBINAISON } = await import('../labyrinthe/jeu/chemin.js')
    const matrice = read('labyrinthe/jeu/portalManager.js')
    const portails: Record<number, number[]> = {}
    for (const m of matrice.matchAll(/^\s*(\d): \[([\d, ]+)\]/gm)) portails[Number(m[1])] = m[2].split(',').map(Number)
    expect(Object.keys(portails)).toHaveLength(6)
    expect(COMBINAISON.length).toBeGreaterThanOrEqual(2)
    expect(COMBINAISON.at(-1)).toBe(5)
    for (let i = 1; i < COMBINAISON.length; i++) expect(portails[COMBINAISON[i - 1]]).toContain(COMBINAISON[i])
  })

  test('seules les dernières fioles traversées comptent', async () => {
    const { COMBINAISON, cheminTrouve } = await import('../labyrinthe/jeu/chemin.js')
    expect(cheminTrouve([...COMBINAISON])).toBe(true)
    expect(cheminTrouve([0, 1, ...COMBINAISON])).toBe(true)
    expect(cheminTrouve([...COMBINAISON, 4])).toBe(false)
    expect(cheminTrouve(COMBINAISON.slice(1))).toBe(false)
    expect(cheminTrouve([])).toBe(false)
  })

  test('la porte s’ouvre toujours ; le bon chemin n’est qu’un bonus, et les raccourcis restent hors production', () => {
    const main = read('labyrinthe/jeu/main.js')
    // Décision de Clément (15/12/2026) : la porte ne dépend jamais de la combinaison.
    const ouvrir = /const ouvrirPorte = function \(\) \{([\s\S]*?)\n\};/.exec(main)![1]
    expect(ouvrir).toMatch(/^\s*sauver\(\);\s*addPorteSortie\(scene, interactiveAssets, sortie\);/)
    expect(ouvrir).toContain('config.onPorte(cheminTrouve())')
    expect(ouvrir).not.toMatch(/if \(cheminTrouve/)
    expect(main).toContain("config.raccourcis ? new URLSearchParams(window.location.search).get('jeu') : null")
    const page = read('pages/labyrinthe.tsx')
    expect(page).toContain("raccourcis: process.env.VERCEL_ENV !== 'production'")
    // L'énigme du bonus et son message caché disent quelque chose.
    expect(CAMPAGNE_TEXTS.labyrinthe.doorRiddle.length).toBeGreaterThan(20)
    expect(CAMPAGNE_TEXTS.labyrinthe.doorSecret.length).toBeGreaterThan(20)
  })
})

describe('labyrinthe : les fioles restent visibles', () => {
  test('dessinées après les panoramas transparents, quel que soit l’angle de vue', () => {
    const fioles = read('labyrinthe/jeu/fioles.js')
    // Les panoramas : sphères transparentes au centre, renderOrder 0.
    expect(read('labyrinthe/jeu/sphereManager.js')).toContain('transparent: true')
    for (const partie of ['halo', 'panse', 'col', 'coeur', 'bouchon', 'etincelles']) {
      expect(fioles).toMatch(new RegExp(`${partie}\\.renderOrder = ORDRE`))
    }
    expect(Number(/const ORDRE = (\d+)/.exec(fioles)?.[1])).toBeGreaterThan(0)
    expect(read('labyrinthe/jeu/porteSortie.js')).toContain('objet.renderOrder = 90 + i')
  })
})

describe('labyrinthe : la bande son', () => {
  test('pistes reconnues : six mondes et la fin, m4a d’abord', () => {
    expect(pistesDe(['monde-1.mp3', 'monde-1.m4a', 'fin.mp3', 'monde-7.m4a', 'notes.txt', '.emptyFolderPlaceholder']))
      .toEqual({ 'monde-1': 'monde-1.m4a', fin: 'fin.mp3' })
    for (const bad of ['monde-0.m4a', '../fin.m4a', 'fin.wav', 'monde-1.m4a.exe']) expect(PISTE.test(bad)).toBe(false)
  })

  test('« La Clé » : une seule piste de fond, pour tous les mondes', () => {
    expect(pistesDe(['la-cle.mp3', 'LA_CLE.mp3', 'la-cle.wav'])).toEqual({ 'la-cle': 'la-cle.mp3' })
    const pistes = { 'la-cle': 'la-cle.mp3', 'monde-2': 'monde-2.m4a' }
    for (let i = 0; i < 6; i++) expect(pisteAJouer(pistes, pisteDuMonde(i))).toBe('la-cle')
    // La sortie garde sa piste si elle est déposée ; sinon, « La Clé » continue.
    expect(pisteAJouer(pistes, 'fin')).toBe('la-cle')
    expect(pisteAJouer({ ...pistes, fin: 'fin.m4a' }, 'fin')).toBe('fin')
    // Sans « La Clé » : une piste par monde, comme avant.
    expect(pisteAJouer({ 'monde-2': 'monde-2.m4a' }, 'monde-2')).toBe('monde-2')
  })

  test('la boucle est taillée au plus près du son : ni blanc au début, ni blanc à la fin', () => {
    const f = 1000
    const canal = new Float32Array(10 * f)        // 10 s
    canal.fill(0.5, 50, 10 * f - 30)              // 50 ms de blanc devant, 30 ms derrière
    expect(bornesBoucle([canal], f)).toEqual({ debut: 0.05, fin: 9.97 })
    // Un vrai silence musical (plus long qu'un blanc d'encodage) n'est pas rogné.
    const lent = new Float32Array(10 * f)
    lent.fill(0.5, 2 * f, 7 * f)
    expect(bornesBoucle([lent], f)).toEqual({ debut: 0, fin: 10 })
  })

  let avant: string | undefined
  beforeEach(() => { avant = process.env.LABYRINTHE_CLE; process.env.LABYRINTHE_CLE = CLE; signees.length = 0 })
  afterEach(() => { if (avant === undefined) delete process.env.LABYRINTHE_CLE; else process.env.LABYRINTHE_CLE = avant })

  async function ecouter(piste: string, cookie: string | null) {
    const res = {
      statut: 0, entetes: {} as Record<string, string>,
      setHeader(k: string, v: string) { res.entetes[k.toLowerCase()] = v; return res },
      status(s: number) { res.statut = s; return res },
      end() { return res },
    }
    await son({ method: 'GET', query: { piste }, cookies: cookie ? { [LABYRINTHE_COOKIE]: cookie } : {} } as never, res as never)
    return res
  }

  test('sans le cookie de la clé : introuvable, rien n’est signé', async () => {
    expect((await ecouter('monde-1.m4a', null)).statut).toBe(404)
    expect((await ecouter('monde-1.m4a', 'faux')).statut).toBe(404)
    expect(signees).toEqual([])
  })

  test('avec le cookie : une adresse signée de 10 minutes, par redirection', async () => {
    const res = await ecouter('monde-3.m4a', labyrintheCookieValue(CLE))
    expect(res.statut).toBe(302)
    expect(res.entetes.location).toBe('https://stockage.test/bande-son/monde-3.m4a?token=t')
    expect(res.entetes['cache-control']).toContain('no-store')
    expect(signees).toEqual(['labyrinthe/bande-son/monde-3.m4a:600'])
    expect((await ecouter('../secret.m4a', labyrintheCookieValue(CLE))).statut).toBe(404)
  })

  test('le bucket est privé', () => {
    const dossier = path.join(WEB, '..', 'supabase', 'migrations')
    const sql = readdirSync(dossier).filter(f => f.endsWith('_labyrinthe_bande_son.sql')).map(f => readFileSync(path.join(dossier, f), 'utf8'))
    expect(sql).toHaveLength(1)
    expect(sql[0]).toMatch(/'labyrinthe',\s*'labyrinthe',\s*false/)
  })
})

describe('labyrinthe : le droit d’auteur', () => {
  test('œuvre de Clément Ougier, hors licence MIT', () => {
    expect(read('labyrinthe/LICENCE.md')).toContain('Clément Ougier')
    expect(read('../NOTICE.md')).toContain('web/labyrinthe/')
    const jeu = path.join(WEB, 'labyrinthe', 'jeu')
    for (const f of readdirSync(jeu).filter(n => /\.(js|css)$/.test(n))) {
      expect(readFileSync(path.join(jeu, f), 'utf8').split('\n')[0], f).toContain('© 2025–2026 Clément Ougier')
    }
    expect(CAMPAGNE_TEXTS.labyrinthe.copyright).toContain('Clément Ougier')
  })
})
