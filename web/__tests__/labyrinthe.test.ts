import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { LABYRINTHE_COOKIE, labyrintheCookieOk, labyrintheCookieValue } from '../lib/labyrintheCle'
// La page importe la mesure du site (client Supabase) : inutile ici.
vi.mock('../components/SiteVisitTracker', () => ({ trackClick: () => {} }))
// La bande son (Supabase Storage) : aucune piste déposée.
vi.mock('../lib/supabase', () => ({ adminSupabase: () => ({ storage: { from: () => ({ list: async () => ({ data: [], error: null }) }) } }) }))

import handler from '../pages/api/labyrinthe/[fichier]'
import { getServerSideProps } from '../pages/labyrinthe'
import { CAMPAGNE_TEXTS } from '../locales/campagne.generated'
import { LABYRINTHE_FERMETURE, labyrintheOuvert } from '../lib/labyrintheFermeture'
import { CROWDFUNDING } from '../lib/crowdfunding'
import sonHandler from '../pages/api/labyrinthe/son/[piste]'

const WEB = path.join(__dirname, '..')
const read = (rel: string) => readFileSync(path.join(WEB, rel), 'utf8')
const CLE = 'cle-des-tests-labyrinthe-2026'

function fauxRes() {
  const res = {
    statut: 0,
    corps: undefined as unknown,
    entetes: {} as Record<string, string>,
    setHeader(k: string, v: string) { res.entetes[k.toLowerCase()] = v; return res },
    status(s: number) { res.statut = s; return res },
    send(b: unknown) { res.corps = b; return res },
    end() { return res },
  }
  return res
}

async function demander(fichier: string, cookie?: string | null, method = 'GET') {
  const res = fauxRes()
  const cookies: Record<string, string> = {}
  if (cookie) cookies[LABYRINTHE_COOKIE] = cookie
  await handler({ method, query: { fichier }, cookies } as never, res as never)
  return res
}

describe('labyrinthe : le cookie', () => {
  test('une empreinte de la clé, jamais la clé', () => {
    const v = labyrintheCookieValue(CLE)
    expect(v).toBeTruthy()
    expect(v).not.toContain(CLE)
    expect(labyrintheCookieOk(v!, CLE)).toBe(true)
    expect(labyrintheCookieOk('faux', CLE)).toBe(false)
    expect(labyrintheCookieOk(undefined, CLE)).toBe(false)
    expect(labyrintheCookieValue(undefined)).toBeNull()
    expect(labyrintheCookieValue('court')).toBeNull()
  })
})

/** Un instant où le labyrinthe est ouvert, et un autre où il s'est refermé (fin de la collecte Ulule). */
const OUVERT = Date.parse('2026-12-15T12:00:00+01:00')
const FERME = Date.parse(LABYRINTHE_FERMETURE)

const ctx = (cle?: string, extra: Record<string, string> = {}) => {
  const res = fauxRes()
  return { ctx: { query: { ...(cle ? { cle } : {}), ...extra }, res } as never, res }
}

describe('labyrinthe : la page et ses fichiers', () => {
  let avant: string | undefined
  // Un jour où le labyrinthe est ouvert : les tests ne dépendent pas du jour où ils tournent.
  beforeEach(() => {
    avant = process.env.LABYRINTHE_CLE; process.env.LABYRINTHE_CLE = CLE
    vi.useFakeTimers({ now: OUVERT, toFake: ['Date'] })
  })
  afterEach(() => {
    if (avant === undefined) delete process.env.LABYRINTHE_CLE; else process.env.LABYRINTHE_CLE = avant
    vi.useRealTimers()
  })

  test('sans clé, ou mauvaise clé : introuvable', async () => {
    for (const cle of [undefined, 'mauvaise-cle-mais-longue']) {
      const { ctx: c, res } = ctx(cle)
      expect(await getServerSideProps(c)).toEqual({ notFound: true })
      expect(res.entetes['x-robots-tag']).toContain('noindex')
      expect(res.entetes['set-cookie']).toBeUndefined()
    }
  })

  test('bonne clé : la page, et le cookie limité aux fichiers du jeu', async () => {
    const { ctx: c, res } = ctx(CLE)
    const r = await getServerSideProps(c) as { props: { offre: { texte: string; liens: { href: string; label: string }[] } | null } }
    // Jusqu'au 31/01/2027 : le cadeau de Noël, sinon rien.
    if (Date.now() < Date.parse('2027-02-01T00:00:00+01:00')) {
      expect(r.props.offre?.texte).toContain('NOEL24')
      expect(r.props.offre?.liens.map(l => l.href)).toEqual([
        '/abonnement?offre=premium&periode=annuel&code=NOEL24',
        '/abonnement?offre=premium&periode=mensuel&code=NOEL24',
      ])
    } else {
      expect(r.props.offre).toBeNull()
    }
    // Deux cookies : celui des fichiers du jeu, puis celui du joueur (effacé pour un contributeur).
    const cookie = (res.entetes['set-cookie'] as unknown as string[])[0]
    expect(cookie).toContain(`${LABYRINTHE_COOKIE}=${labyrintheCookieValue(CLE)}`)
    expect(cookie).toContain('Path=/api/labyrinthe')
    expect(cookie).toContain('HttpOnly')
    expect(cookie).not.toContain(CLE)
  })

  test('les fichiers : seulement avec le cookie', async () => {
    expect((await demander('artwork1-2048.webp')).statut).toBe(404)
    expect((await demander('artwork1-2048.webp', 'faux')).statut).toBe(404)
    const ok = await demander('artwork1-2048.webp', labyrintheCookieValue(CLE))
    expect(ok.statut).toBe(200)
    expect(ok.entetes['content-type']).toBe('image/webp')
    expect(ok.entetes['cache-control']).toContain('private')
    expect((await demander('main.css', labyrintheCookieValue(CLE))).entetes['content-type']).toContain('text/css')
  })

  test('aucun autre fichier du serveur', async () => {
    const bon = labyrintheCookieValue(CLE)
    for (const nom of ['../package.json', '..%2Fpackage.json', 'main.js', 'config.js', '.env', 'absent.webp']) {
      expect((await demander(nom, bon)).statut, nom).toBe(404)
    }
    expect((await demander('artwork1-2048.webp', bon, 'POST')).statut).toBe(404)
  })
})

describe('labyrinthe : caché', () => {
  test('les panoramas ne sont pas dans public/', () => {
    const tous = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? tous(path.join(dir, e.name)) : [e.name]))
    expect(tous(path.join(WEB, 'public')).filter(n => /artwork|texture\.png|grippe-sou/.test(n))).toEqual([])
    expect(existsSync(path.join(WEB, 'labyrinthe/fichiers/artwork1-4096.webp'))).toBe(true)
  })

  test('noindex, robots.txt, sitemap, aucun lien public', () => {
    expect(read('pages/labyrinthe.tsx')).toContain('content="noindex, nofollow"')
    expect(read('public/robots.txt')).toMatch(/^Disallow: \/labyrinthe$/m)
    expect(read('public/sitemap.xml')).not.toContain('labyrinthe')
  })

  test('l’écran final : la sortie, le cadeau Premium, puis une porte vers Ulule tant que la collecte est ouverte', () => {
    const t = CAMPAGNE_TEXTS.labyrinthe
    expect(t.endTitle).toBe('Tu as trouvé la sortie.')
    expect(t.endText).toBe('Merci d’avoir fait ce chemin avec Tiroir.')
    const page = read('pages/labyrinthe.tsx')
    const ecran = page.slice(page.indexOf('{sorti && ('), page.indexOf('</>', page.indexOf('{sorti && (')))
    expect(ecran).toContain('t.endTitle')
    expect(ecran).toContain('offre.liens')
    // Décision de Clément du 15/12/2026 : après la récompense, un lien vers
    // la collecte Ulule, seulement si elle est ouverte pour ce joueur.
    expect(ecran.match(/cagnotte\(/g)).toHaveLength(1)
    expect(ecran).toContain("{collecte && (")
    expect(ecran).toContain("cagnotte('sortie')")
    expect(ecran.indexOf("cagnotte('sortie')")).toBeGreaterThan(ecran.indexOf('offre.liens'))
  })

  test('la porte dorée : après le canon, dans le dernier monde', () => {
    const main = read('labyrinthe/jeu/main.js')
    expect(main).toContain('maybeStartCanon(currentIndex, { onDone: ouvrirPorte })')
    expect(main).toContain('addPorteSortie(scene, interactiveAssets, sortie)')
    expect(main).not.toContain('onDone: sortie')
    expect(CAMPAGNE_TEXTS.labyrinthe.doorHint).toContain('porte dorée')
  })
})

describe('labyrinthe : refermé à la fin de la collecte Ulule', () => {
  let avant: string | undefined
  beforeEach(() => {
    avant = process.env.LABYRINTHE_CLE; process.env.LABYRINTHE_CLE = CLE
    vi.useFakeTimers({ now: FERME, toFake: ['Date'] })
  })
  afterEach(() => {
    if (avant === undefined) delete process.env.LABYRINTHE_CLE; else process.env.LABYRINTHE_CLE = avant
    vi.useRealTimers()
  })

  test('une seule date : la fin de la collecte (lib/crowdfunding.ts)', () => {
    expect(LABYRINTHE_FERMETURE).toBe(CROWDFUNDING.endDate)
    expect(labyrintheOuvert(FERME - 1)).toBe(true)
    expect(labyrintheOuvert(FERME)).toBe(false)
    // 21/12/2026 à 23 h 59, heure de Paris.
    expect(new Date(FERME).toISOString().slice(0, 16)).toBe('2026-12-21T22:59')
  })

  test('bonne clé : l’écran de clôture, sans jeu ni cadeau, et les cookies effacés', async () => {
    const { ctx: c, res } = ctx(CLE)
    expect(await getServerSideProps(c)).toEqual({ props: { ferme: true } })
    const cookies = res.entetes['set-cookie'] as unknown as string[]
    expect(cookies).toHaveLength(2)
    for (const cookie of cookies) expect(cookie).toContain('Max-Age=0')
    expect(res.entetes['x-robots-tag']).toContain('noindex')
  })

  test('sans clé : toujours introuvable (le labyrinthe reste caché)', async () => {
    expect(await getServerSideProps(ctx().ctx)).toEqual({ notFound: true })
  })

  test('les fichiers et la bande son ne sont plus servis, même avec le cookie', async () => {
    expect((await demander('artwork1-2048.webp', labyrintheCookieValue(CLE))).statut).toBe(404)
    const res = fauxRes()
    await sonHandler({ method: 'GET', query: { piste: 'fin.m4a' }, cookies: { [LABYRINTHE_COOKIE]: labyrintheCookieValue(CLE)! } } as never, res as never)
    expect(res.statut).toBe(404)
  })

  test('relecture hors production : ?simuler= montre la clôture avant l’heure', async () => {
    vi.setSystemTime(OUVERT)
    expect(await getServerSideProps(ctx(CLE, { simuler: '2026-12-22' }).ctx)).toEqual({ props: { ferme: true } })
  })

  test('le texte de clôture tutoie et dit que l’on garde ce qu’on a obtenu', () => {
    const t = CAMPAGNE_TEXTS.labyrinthe
    expect(t.closedTitle.length).toBeGreaterThan(5)
    expect(t.closedText).toMatch(/\btu\b/)
    expect(t.closedText).not.toMatch(/\bvous\b/i)
    expect(read('pages/labyrinthe.tsx')).toContain('t.closedText')
  })

  test('l’invitation de /merci-noel disparaît', () => {
    expect(read('pages/merci-noel.tsx')).toContain('labyrinthe: labyrintheOuvert(now) && labyrintheKeyOk(cle)')
  })
})
