import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { LABYRINTHE_COOKIE, labyrintheCookieValue } from '../lib/labyrintheCle'
import { invitationsDe, jetonDe, JOUEUR_COOKIE, joueurDuJeton } from '../lib/labyrintheJoueur'
import { CROWDFUNDING } from '../lib/crowdfunding'
import { invitationLabyrinthe } from '../lib/labyrintheInvitation'
import { LABYRINTHE_FERMETURE } from '../lib/labyrintheFermeture'

// La page importe la mesure du site (client Supabase) : inutile ici.
vi.mock('../components/SiteVisitTracker', () => ({ trackClick: () => {} }))

// Base simulée : la table des parcours et la situation d'abonné.
const base = {
  parcours: new Map<string, Record<string, unknown>>(),
  gate: 'OK' as string,
  panne: false,
  contributeur: false,
}
vi.mock('../lib/supabase', () => ({
  adminSupabase: () => {
    if (base.panne) throw new Error('pas de base')
    return {
      storage: { from: () => ({ list: async () => ({ data: [], error: null }) }) },
      rpc: async () => ({ data: base.gate, error: null }),
      auth: { admin: { getUserById: async () => ({ data: { user: { email: 'Marie@Exemple.fr' } }, error: null }) } },
      from: (table: string) => table === 'contributions' ? {
        select: () => ({ eq: () => ({ eq: async (_: string, email: string) => ({ count: base.contributeur && email === 'marie@exemple.fr' ? 1 : 0, error: null }) }) }),
      } : ({
        select: () => ({ eq: (_: string, sujet: string) => ({ maybeSingle: async () => ({ data: base.parcours.get(sujet) ?? null, error: null }) }) }),
        upsert: async (ligne: { sujet: string }) => { if (!base.parcours.has(ligne.sujet)) base.parcours.set(ligne.sujet, { ...ligne }); return { error: null } },
        update: (valeurs: Record<string, unknown>) => ({
          eq: (_: string, sujet: string) => ({
            is: async (colonne: string) => {
              const l = base.parcours.get(sujet)
              if (l && l[colonne] == null) Object.assign(l, valeurs)
              return { error: null }
            },
          }),
        }),
      }) as never,
    }
  },
}))

import { getServerSideProps } from '../pages/labyrinthe'
import parcours from '../pages/api/labyrinthe/parcours'

const CLE = 'cle-des-tests-labyrinthe-2026'
const COMPTE = '3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b'
const OUVERTE = Date.parse('2026-12-10T12:00:00+01:00')
const FERMEE = Date.parse('2026-12-23T12:00:00+01:00')

function entrer(query: Record<string, string>) {
  const entetes: Record<string, string | string[]> = {}
  const res = { setHeader(k: string, v: string | string[]) { entetes[k.toLowerCase()] = v; return res } }
  return getServerSideProps({ query, res } as never).then(r => ({ r: r as { notFound?: true; props?: Record<string, never> }, entetes }))
}

let avant: string | undefined
beforeEach(() => {
  avant = process.env.LABYRINTHE_CLE; process.env.LABYRINTHE_CLE = CLE
  base.parcours.clear(); base.gate = 'OK'; base.panne = false; base.contributeur = false
  vi.useFakeTimers({ now: OUVERTE, toFake: ['Date'] })
})
afterEach(() => {
  if (avant === undefined) delete process.env.LABYRINTHE_CLE; else process.env.LABYRINTHE_CLE = avant
  vi.useRealTimers()
})

describe('labyrinthe : le jeton d’un joueur', () => {
  test('signé par la clé, sans la contenir ; infalsifiable', () => {
    const jeton = jetonDe(`u:${COMPTE}`, CLE)!
    expect(jeton).not.toContain(CLE)
    expect(joueurDuJeton(jeton, CLE)).toEqual({ sujet: `u:${COMPTE}`, genre: 'inscrit', compte: COMPTE })
    expect(joueurDuJeton(jeton, 'une-autre-cle-assez-longue')).toBeNull()
    // Un autre compte avec la même signature : refusé.
    const autre = Buffer.from('u:00000000-0000-4000-8000-000000000000').toString('base64url')
    expect(joueurDuJeton(`${autre}.${jeton.split('.')[1]}`, CLE)).toBeNull()
    for (const faux of [undefined, '', 'x', 'a.b.c', `${jeton}x`, jeton.split('.')[0]]) expect(joueurDuJeton(faux, CLE)).toBeNull()
    expect(jetonDe(`u:${COMPTE}`, 'court')).toBeNull()
    expect(jetonDe('u:pas-un-compte', CLE)).toBeNull()
  })

  test('trois invitations par inscrit, pas une de plus', () => {
    const liens = invitationsDe(COMPTE, CLE)
    expect(liens).toHaveLength(3)
    expect(new Set(liens).size).toBe(3)
    expect(joueurDuJeton(liens[2].split('j=')[1], CLE)).toEqual({ sujet: `i:${COMPTE}:3`, genre: 'invite', compte: COMPTE })
    expect(jetonDe(`i:${COMPTE}:4`, CLE)).toBeNull()
  })

  test('le script des liens calcule le même jeton', async () => {
    const { jetonInscrit, lienDe, lignes } = await import('../../scripts/liens-labyrinthe.mjs')
    expect(jetonInscrit(COMPTE, CLE)).toBe(jetonDe(`u:${COMPTE}`, CLE))
    expect(lienDe(COMPTE, CLE)).toBe(`https://tiroir.app/labyrinthe?j=${jetonDe(`u:${COMPTE}`, CLE)}`)
    const rows = lignes([
      { id: COMPTE, email: 'A@B.fr', email_confirmed_at: '2026-01-01' },
      { id: COMPTE, email: 'a@b.fr', email_confirmed_at: '2026-01-01' },
      { id: COMPTE, email: 'non@confirme.fr', email_confirmed_at: null },
      { id: COMPTE, email: 'x@privaterelay.appleid.com', email_confirmed_at: '2026-01-01' },
    ], CLE)
    expect(rows.map((r: { email: string; relais: boolean }) => [r.email, r.relais])).toEqual([['a@b.fr', false], ['x@privaterelay.appleid.com', true]])
    // La clé n'est écrite dans aucun lien.
    expect(JSON.stringify(rows)).not.toContain(CLE)
  })
})

describe('labyrinthe : entrer avec son lien', () => {
  const jeton = () => jetonDe(`u:${COMPTE}`, CLE)!

  test('lien personnel : la page, les deux cookies, l’entrée notée', async () => {
    const { r, entetes } = await entrer({ j: jeton() })
    expect(r.props).toBeTruthy()
    const cookies = entetes['set-cookie'] as string[]
    expect(cookies[0]).toContain(`${LABYRINTHE_COOKIE}=${labyrintheCookieValue(CLE)}`)
    expect(cookies[1]).toContain(`${JOUEUR_COOKIE}=${jeton()}`)
    for (const c of cookies) { expect(c).toContain('HttpOnly'); expect(c).toContain('Path=/api/labyrinthe') }
    expect(base.parcours.get(`u:${COMPTE}`)).toMatchObject({ compte: COMPTE })
  })

  test('faux jeton, ou lien coupé : introuvable', async () => {
    expect((await entrer({ j: 'faux.jeton' })).r).toEqual({ notFound: true })
    base.parcours.set(`u:${COMPTE}`, { revoque_at: '2026-12-08' })
    expect((await entrer({ j: jeton() })).r).toEqual({ notFound: true })
  })

  test('sans base : le joueur entre quand même', async () => {
    base.panne = true
    expect((await entrer({ j: jeton() })).r.props).toBeTruthy()
  })

  test('contributeur (clé partagée) : pas de porte vers Ulule, cookie du joueur effacé', async () => {
    const { r, entetes } = await entrer({ cle: CLE })
    expect(r.props).toMatchObject({ collecte: null, invitations: [] })
    expect((entetes['set-cookie'] as string[])[1]).toMatch(new RegExp(`^${JOUEUR_COOKIE}=; .*Max-Age=0`))
  })
})

describe('labyrinthe : la récompense et les portes vers Ulule', () => {
  const jeton = () => jetonDe(`u:${COMPTE}`, CLE)!

  test('inscrit non abonné : le code de Noël ; collecte ouverte : les portes', async () => {
    const { r } = await entrer({ j: jeton() })
    expect((r.props as unknown as { offre: { texte: string } }).offre.texte).toContain('NOEL24')
    expect(r.props).toMatchObject({ invitations: [], collecte: { fin: '21 décembre' } })
  })

  test('inscrit déjà abonné : trois entrées à offrir, pas de code', async () => {
    for (const gate of ['WEB', 'OTHER']) {
      base.gate = gate
      const p = (await entrer({ j: jeton() })).r.props as unknown as { offre: null; invitations: string[] }
      expect(p.offre).toBeNull()
      expect(p.invitations).toHaveLength(3)
      expect(p.invitations[0]).toMatch(/^https:\/\/tiroir\.app\/labyrinthe\?j=/)
    }
  })

  test('invité d’un abonné : il reçoit le code, pas d’invitations', async () => {
    base.gate = 'WEB'
    const p = (await entrer({ j: jetonDe(`i:${COMPTE}:1`, CLE)! })).r.props as unknown as { offre: unknown; invitations: string[] }
    expect(p.offre).toBeTruthy()
    expect(p.invitations).toEqual([])
  })

  test('inscrit qui a déjà soutenu la collecte : pas de porte vers Ulule, mais son cadeau', async () => {
    base.contributeur = true
    const p = (await entrer({ j: jeton() })).r.props as unknown as { offre: unknown; collecte: null }
    expect(p.collecte).toBeNull()
    expect(p.offre).toBeTruthy()
    // Un invité n'est pas le contributeur : il garde les portes.
    expect((await entrer({ j: jetonDe(`i:${COMPTE}:1`, CLE)! })).r.props).toMatchObject({ collecte: { fin: '21 décembre' } })
  })

  test('collecte fermée : le labyrinthe s’est refermé, donc plus aucune porte vers Ulule', async () => {
    expect(FERMEE).toBeGreaterThan(Date.parse(CROWDFUNDING.endDate))
    vi.setSystemTime(FERMEE)
    expect((await entrer({ j: jeton() })).r.props).toEqual({ ferme: true })
  })

  test('la page : trois portes, un clic mesuré par porte, jamais le jeton dans le lien Ulule', () => {
    const page = readFileSync(path.join(__dirname, '..', 'pages', 'labyrinthe.tsx'), 'utf8')
    // La porte « close » n'existe plus : la porte dorée s'ouvre toujours (15/12/2026).
    for (const porte of ['`monde-${monde + 1}`', "'abandon'", "'sortie'"]) expect(page).toContain(`cagnotte(${porte})`)
    expect(page).not.toContain("'porte-close'")
    expect(page).toContain('crowdfundingLink(`labyrinthe-${porte}`)')
    expect(page.match(/rel="noopener noreferrer"/g)).toHaveLength(3)
    // Chaque porte n'existe que si la collecte est ouverte pour ce joueur.
    expect(page.match(/collecte && /g)!.length).toBeGreaterThanOrEqual(4)
  })
})

describe('labyrinthe : noter la sortie ou l’abandon', () => {
  async function noter(quoi: unknown, cookies: Record<string, string>, method = 'POST') {
    const res = { statut: 0, setHeader() { return res }, status(s: number) { res.statut = s; return res }, end() { return res } }
    await parcours({ method, body: { quoi }, cookies } as never, res as never)
    return res.statut
  }
  const cookies = () => ({ [LABYRINTHE_COOKIE]: labyrintheCookieValue(CLE)!, [JOUEUR_COOKIE]: jetonDe(`u:${COMPTE}`, CLE)! })

  test('le joueur vient du cookie signé ; chaque date n’est écrite qu’une fois', async () => {
    base.parcours.set(`u:${COMPTE}`, { sujet: `u:${COMPTE}` })
    expect(await noter('sortie', cookies())).toBe(204)
    const premiere = base.parcours.get(`u:${COMPTE}`)!.sorti_at
    expect(premiere).toBeTruthy()
    vi.setSystemTime(OUVERTE + 60_000)
    await noter('sortie', cookies())
    expect(base.parcours.get(`u:${COMPTE}`)!.sorti_at).toBe(premiere)
    await noter('abandon', cookies())
    expect(base.parcours.get(`u:${COMPTE}`)!.abandon_at).toBeTruthy()
  })

  test('sans cookie du labyrinthe, autre méthode ou autre mot : introuvable', async () => {
    expect(await noter('sortie', {})).toBe(404)
    expect(await noter('sortie', cookies(), 'GET')).toBe(404)
    expect(await noter('autre', cookies())).toBe(404)
  })

  test('contributeur : accepté, rien n’est noté', async () => {
    expect(await noter('sortie', { [LABYRINTHE_COOKIE]: labyrintheCookieValue(CLE)! })).toBe(204)
    expect(base.parcours.size).toBe(0)
  })
})

/** Un instant où le labyrinthe est ouvert (les tests ne dépendent pas du jour où ils tournent). */
const AVANT = Date.parse('2026-12-15T12:00:00+01:00')

describe('labyrinthe : l’invitation sur l’accueil', () => {
  test('le lien du compte connecté, jusqu’à la fermeture du labyrinthe (fin de la collecte Ulule)', () => {
    const lien = invitationLabyrinthe(COMPTE, AVANT)!
    expect(lien.startsWith('/labyrinthe?j=')).toBe(true)
    expect(joueurDuJeton(lien.split('j=')[1], CLE)).toMatchObject({ genre: 'inscrit', compte: COMPTE })
    expect(lien).not.toContain(CLE)
    expect(invitationLabyrinthe(COMPTE, Date.parse(LABYRINTHE_FERMETURE) - 1)).toBe(lien)
    expect(invitationLabyrinthe(COMPTE, Date.parse(LABYRINTHE_FERMETURE))).toBeNull()
  })

  test('sans clé du labyrinthe : pas d’invitation', () => {
    delete process.env.LABYRINTHE_CLE
    expect(invitationLabyrinthe(COMPTE, AVANT)).toBeNull()
  })

  test('l’accueil la calcule côté serveur et ne l’affiche que s’il y a un lien', () => {
    const page = readFileSync(path.join(__dirname, '..', 'pages', 'accueil.tsx'), 'utf8')
    expect(page).toContain('labyrinthe: invitationLabyrinthe(owner.userId)')
    expect(page).toContain('{labyrinthe && <InvitationLabyrinthe lien={labyrinthe} />}')
    // Le composant ne signe rien lui-même : il ne connaît pas la clé.
    const composant = readFileSync(path.join(__dirname, '..', 'components', 'labyrinthe', 'InvitationLabyrinthe.tsx'), 'utf8')
    expect(composant).not.toMatch(/labyrintheJoueur|LABYRINTHE_CLE/)
  })
})
