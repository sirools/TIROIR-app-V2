import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { renderLabyrinthe } from '../lib/ululeEmails'
import { NOEL } from '../lib/noelTokens.generated'
import { joueurDuJeton } from '../lib/labyrintheJoueur'
import { CROWDFUNDING } from '../lib/crowdfunding'
import { EMAIL_KINDS, labyrintheLink, sendBatch, sendTest } from '../lib/ululeServer'

const CLE = 'cle-des-tests-labyrinthe-2026'
const COMPTE = '3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b'
const base = {
  prenom: 'Marie', lien: 'https://tiroir.app/labyrinthe?j=abc.def', collecteOuverte: true,
  desinscription: 'https://tiroir.app/desinscription?t=jeton', adresse: 'Clément Ougier EI, 1 rue des Tests, 75000 Paris',
}

describe('invitation au labyrinthe : le message', () => {
  test('le lien personnel, la désinscription, l’expéditeur', () => {
    const m = renderLabyrinthe(base)
    expect(m.subject).toBe('Un labyrinthe t’attend : un an de Tiroir Premium derrière la porte dorée')
    expect(m.text).toContain('Bonjour Marie,')
    expect(m.text).toContain('Ton entrée personnelle : https://tiroir.app/labyrinthe?j=abc.def')
    expect(m.html).toMatch(/<a href="https:\/\/tiroir\.app\/labyrinthe\?j=abc\.def" style="[^"]*">Entrer dans le labyrinthe<\/a>/)
    expect(m.text).toContain('https://tiroir.app/desinscription?t=jeton')
    expect(m.html).toMatch(/<a style="[^"]*" href="https:\/\/tiroir\.app\/desinscription\?t=jeton">Te désinscrire<\/a>/)
    expect(m.text).toContain('tu as un compte sur tiroir.app')
    expect(m.text.trimEnd().endsWith(base.adresse)).toBe(true)
    expect(m.text).not.toMatch(/\{\w+\}/)
    expect(m.html).not.toMatch(/\{\w+\}/)
  })

  test('aux couleurs du jeu : nuit d’hiver et porte dorée, lues dans les jetons', () => {
    const m = renderLabyrinthe(base)
    expect(m.html).toContain(`background:${NOEL.cielHaut}`)
    expect(m.html).toContain(`bgcolor="${NOEL.dore}"`)
    expect(m.html).toContain('Labyrinthe Torix 360°')
    // Ce que le jeu donne vraiment aujourd’hui (PR #188).
    expect(m.text).toContain('un an de Tiroir Premium offert')
    expect(m.text).toContain('se referme le 21 décembre à 23 h 59')
    expect(m.text).not.toContain('bonne suite de couleurs')
  })

  test('la collecte : citée tant qu’elle est ouverte, puis plus du tout', () => {
    expect(renderLabyrinthe(base).text).toContain('collecte Ulule de Tiroir, ouverte jusqu’au 21 décembre')
    const apres = renderLabyrinthe({ ...base, collecteOuverte: false })
    expect(apres.text).not.toContain('Ulule')
    expect(apres.html).not.toContain('Ulule')
  })

  test('sans prénom, prénom à échapper, et mots interdits', () => {
    expect(renderLabyrinthe({ ...base, prenom: '' }).text.startsWith('Bonjour,')).toBe(true)
    expect(renderLabyrinthe({ ...base, prenom: 'Marie <b>' }).html).toContain('Marie &lt;b&gt;')
    const tout = (renderLabyrinthe(base).text + renderLabyrinthe(base).html).toLowerCase()
    // On soutient Tiroir, on n'achète rien ; mentions interdites de la collecte ; tutoiement.
    for (const mot of ['achet', 'tiroir de famille', 'carte postale', 't-shirt', 'soirée', 'vous ', 'votre']) expect(tout).not.toContain(mot)
  })
})

// ── Envoi : base et Resend simulés ────────────────────────────────
type Ligne = { id: number; kind: string; recipient_email: string; status?: string }
function fausseBase(destinataires: { user_id: string; email: string; name: string; unsubscribe_token: string }[]) {
  const journal: Ligne[] = []
  const appels: string[] = []
  const db = {
    journal, appels,
    rpc: async (nom: string) => { appels.push(nom); return { data: nom === 'labyrinthe_email_recipients' ? destinataires : [], error: null } },
    from: (table: string) => {
      if (table === 'ulule_campaign') return { select: () => ({ eq: () => ({ single: async () => ({ data: { launch_at: '2026-11-19T00:00:00+01:00', page_url: 'https://fr.ulule.com/tiroir-app/', presale_number: '240562', paid_statuses: [] }, error: null }) }) }) }
      if (table === 'app_settings') return { select: () => ({ eq: () => ({ single: async () => ({ data: { email_postal_address: base.adresse }, error: null }) }) }) }
      return {
        upsert: (l: { kind: string; recipient_email: string }) => ({
          select: async () => {
            if (journal.some(j => j.kind === l.kind && j.recipient_email === l.recipient_email)) return { data: [], error: null }
            const ligne = { id: journal.length + 1, ...l }
            journal.push(ligne)
            return { data: [{ id: ligne.id }], error: null }
          },
        }),
        update: (v: { status: string }) => ({ eq: async (_: string, id: number) => { Object.assign(journal.find(j => j.id === id)!, v); return { error: null } } }),
        delete: () => ({ eq: async (_: string, id: number) => { journal.splice(journal.findIndex(j => j.id === id), 1); return { error: null } } }),
      }
    },
  }
  return db
}

describe('invitation au labyrinthe : l’envoi', () => {
  const envois: { to: string[]; text: string; html: string; headers: Record<string, string> }[] = []
  let avant: NodeJS.ProcessEnv
  beforeEach(() => {
    avant = { ...process.env }
    process.env.LABYRINTHE_CLE = CLE
    process.env.RESEND_API_KEY = 'cle-factice'
    delete process.env.SITE_HOST
    envois.length = 0
    vi.useFakeTimers({ now: Date.parse('2026-12-10T12:00:00+01:00'), toFake: ['Date'] })
    vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
      envois.push(JSON.parse(init.body))
      return { ok: true, status: 200, json: async () => ({ id: `re_${envois.length}` }), text: async () => '' }
    })
  })
  afterEach(() => { process.env = avant; vi.useRealTimers(); vi.unstubAllGlobals() })

  test('le lien d’un inscrit ouvre bien SON labyrinthe ; sans clé, rien', () => {
    const lien = labyrintheLink(COMPTE)
    expect(lien.startsWith('https://tiroir.app/labyrinthe?j=')).toBe(true)
    expect(joueurDuJeton(lien.split('j=')[1], CLE)).toMatchObject({ genre: 'inscrit', compte: COMPTE })
    expect(lien).not.toContain(CLE)
    delete process.env.LABYRINTHE_CLE
    expect(() => labyrintheLink(COMPTE)).toThrow(/LABYRINTHE_CLE/)
  })

  test('une fois le labyrinthe refermé (fin de la collecte Ulule), plus d’invitation', () => {
    expect(() => labyrintheLink(COMPTE, Date.parse(CROWDFUNDING.endDate))).toThrow(/refermé/)
  })

  test('un lot : les inscrits (pas les ambassadeurs), chacun son lien, désinscription en un clic', async () => {
    const autre = '00000000-0000-4000-8000-000000000001'
    const db = fausseBase([
      { user_id: COMPTE, email: 'marie@exemple.fr', name: 'Marie Dupont', unsubscribe_token: 'jeton-1' },
      { user_id: autre, email: 'paul@exemple.fr', name: '', unsubscribe_token: 'jeton-2' },
    ])
    const rapport = await sendBatch(db as never, 'labyrinthe')
    expect(rapport).toMatchObject({ sent: 2, failed: 0 })
    expect(db.appels).toContain('labyrinthe_email_recipients')
    expect(db.appels).not.toContain('ulule_next_recipients')
    expect(envois.map(e => e.to[0])).toEqual(['marie@exemple.fr', 'paul@exemple.fr'])
    const jeton = (texte: string) => /labyrinthe\?j=(\S+)/.exec(texte)![1]
    expect(joueurDuJeton(jeton(envois[0].text), CLE)?.compte).toBe(COMPTE)
    expect(joueurDuJeton(jeton(envois[1].text), CLE)?.compte).toBe(autre)
    expect(envois[0].text).toContain('Bonjour Marie,')
    expect(envois[1].text.startsWith('Bonjour,')).toBe(true)
    expect(envois[0].headers['List-Unsubscribe']).toBe('<https://tiroir.app/desinscription?t=jeton-1>')
    expect(envois[0].headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click')
    expect(db.journal.every(j => j.kind === 'labyrinthe' && j.status === 'sent')).toBe(true)
    // Une seconde passe ne renvoie rien à personne.
    await sendBatch(db as never, 'labyrinthe')
    expect(envois).toHaveLength(2)
  }, 15000)

  test('sans clé du labyrinthe : rien n’est réservé, rien ne part', async () => {
    delete process.env.LABYRINTHE_CLE
    const db = fausseBase([{ user_id: COMPTE, email: 'marie@exemple.fr', name: 'Marie', unsubscribe_token: 'jeton-1' }])
    await expect(sendBatch(db as never, 'labyrinthe')).rejects.toThrow(/LABYRINTHE_CLE/)
    expect(db.journal).toHaveLength(0)
    expect(envois).toHaveLength(0)
  })

  test('le test part à l’admin, avec son propre lien', async () => {
    const r = await sendTest(fausseBase([]) as never, 'labyrinthe', 'clement@exemple.fr', 'Clément', COMPTE)
    expect(r.ok).toBe(true)
    expect(envois[0].to).toEqual(['clement@exemple.fr'])
    expect(joueurDuJeton(/labyrinthe\?j=(\S+)/.exec(envois[0].text)![1], CLE)?.compte).toBe(COMPTE)
  })
})

describe('invitation au labyrinthe : à qui', () => {
  const dossier = path.join(__dirname, '..', '..', 'supabase', 'migrations')
  const sql = readdirSync(dossier).filter(f => f.endsWith('_labyrinthe_email.sql')).map(f => readFileSync(path.join(dossier, f), 'utf8'))

  test('une migration, le même mot que le code', () => {
    expect(sql).toHaveLength(1)
    expect(EMAIL_KINDS).toContain('labyrinthe')
    expect(sql[0]).toContain("'thanks', 'labyrinthe')")
  })

  test('adresse confirmée ; désinscrits, relais Apple, rebonds, contributeurs et messages récents écartés', () => {
    const s = sql[0]
    expect(s).toContain('u.email_confirmed_at IS NOT NULL')
    for (const ecart of ['deja_servi', 'desinscrit', 'relais_apple', 'rebond', 'contributeur', 'message_recent']) expect(s).toContain(`'${ecart}'`)
    expect(s).toContain("LIKE '%@privaterelay.appleid.com'")
    expect(s).toContain("INTERVAL '30 days'")
    expect(s).toContain('EMAIL_POSTAL_ADDRESS_MISSING')
    // Serveur seulement.
    expect(s.match(/REVOKE EXECUTE ON FUNCTION public\.labyrinthe_email_\w+\([A-Z]*\) FROM PUBLIC, anon, authenticated/g)).toHaveLength(3)
  })
})

describe('relance de tous les inscrits (15/12/2026)', () => {
  const dossier = path.join(__dirname, '..', '..', 'supabase', 'migrations')
  const sql = readdirSync(dossier).filter(f => f.endsWith('_labyrinthe_email_relance_tous.sql')).map(f => readFileSync(path.join(dossier, f), 'utf8'))

  test('la règle des 30 jours est levée pour cet e-mail, les autres écarts restent', () => {
    expect(sql).toHaveLength(1)
    const s = sql[0]
    expect(s).toContain('CREATE OR REPLACE FUNCTION public.labyrinthe_email_comptes()')
    expect(s).not.toContain("THEN 'message_recent'")
    expect(s).not.toContain("INTERVAL '30 days'")
    for (const ecart of ['deja_servi', 'desinscrit', 'relais_apple', 'rebond', 'contributeur']) expect(s).toContain(`THEN '${ecart}'`)
    expect(s).toContain('u.email_confirmed_at IS NOT NULL')
  })
})
