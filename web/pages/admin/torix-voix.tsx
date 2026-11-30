// Torix Voix — coller des paroles, les faire dire par une voix de synthèse,
// écouter, télécharger les MP3 (un par couplet, et le complet) pour les
// passer dans un vocoder dans Ableton. La voix parle : le chant vient après.
//
// Réservé au propriétaire de Torix (requireTorixOwnerPage) ; ouverte la nuit
// aussi, à sa demande (pas de repos 21 h 30 – 7 h ici). La synthèse se fait
// sur le serveur (pages/api/torix/voix.ts, Google Text-to-Speech, voix
// Standard) : aucune clé dans ce fichier. Une ligne vide = un nouveau
// couplet ; le fichier complet met une seconde de silence entre deux.
//
// Le texte et le titre sont gardés en brouillon dans ce navigateur : une
// erreur, un rechargement ou un « Réessayer » ne les perdent pas.
import type { GetServerSideProps } from 'next'
import Head from 'next/head'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { requireTorixOwnerPage } from '../../lib/adminAuth'
import { adminNavFor, type AdminNav } from '../../lib/adminNav'
import {
  assemblerAvecSilences,
  caracteres,
  couplets as decouper,
  erreurRequete,
  HAUTEUR_MAX,
  HAUTEUR_MIN,
  MAX_CARACTERES,
  nomComplet,
  nomCouplet,
  VOIX,
  type VoixLangue,
  type VoixRequete,
  type VoixVitesse,
} from '../../lib/torixVoix'

type Props = { adminNav: AdminNav }

type Reglages = Omit<VoixRequete, 'texte' | 'silence'>
type Couplet = {
  texte: string
  reglages: string
  etat: 'attente' | 'encours' | 'ok' | 'erreur'
  son?: Uint8Array
  url?: string
}
type Complet = { url: string }

const BROUILLON = 'torix-voix:brouillon'
const CUMUL = 'torix-voix:caracteres'
const fr = (n: number) => n.toLocaleString('fr-FR')

function lire<T>(cle: string, defaut: T): T {
  try {
    const v = window.localStorage.getItem(cle)
    return v ? (JSON.parse(v) as T) : defaut
  } catch {
    return defaut
  }
}
function ecrire(cle: string, valeur: unknown) {
  try {
    window.localStorage.setItem(cle, JSON.stringify(valeur))
  } catch {
    // Navigation privée, stockage plein : le brouillon reste en mémoire.
  }
}

class EchecVoix extends Error {}

/** Un appel à la route : le MP3 et les caractères facturés, ou un message clair. */
async function demander(corps: VoixRequete): Promise<{ son: Uint8Array; caracteres: number }> {
  let res: Response
  try {
    res = await fetch('/api/torix/voix', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corps),
    })
  } catch {
    throw new EchecVoix('Connexion coupée : vérifie ton réseau, puis réessaie.')
  }
  if (res.status === 404) throw new EchecVoix('Session expirée ou accès refusé : reconnecte-toi, puis réessaie.')
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: string } | null
    throw new EchecVoix(data?.error ?? `Le serveur a répondu ${res.status}. Réessaie.`)
  }
  return {
    son: new Uint8Array(await res.arrayBuffer()),
    caracteres: Number(res.headers.get('X-Torix-Caracteres')) || 0,
  }
}

export default function TorixVoix() {
  const [titre, setTitre] = useState('')
  const [texte, setTexte] = useState('')
  const [langue, setLangue] = useState<VoixLangue>('fr')
  const [voix, setVoix] = useState(VOIX.fr.voix[0].id)
  const [vitesse, setVitesse] = useState<VoixVitesse>('normale')
  const [hauteur, setHauteur] = useState(0)

  const [liste, setListe] = useState<Couplet[]>([])
  const [complet, setComplet] = useState<Complet | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [etat, setEtat] = useState<string>('')
  const [occupe, setOccupe] = useState(false)
  const [derniere, setDerniere] = useState(0)
  const [cumul, setCumul] = useState(0)
  const silence = useRef<{ reglages: string; son: Uint8Array } | null>(null)
  const pret = useRef(false)
  const erreurRef = useRef<HTMLDivElement>(null)

  // Brouillon et compteur, une fois la page chargée dans le navigateur.
  useEffect(() => {
    const b = lire(BROUILLON, { titre: '', texte: '' })
    setTitre(b.titre)
    setTexte(b.texte)
    setCumul(lire(CUMUL, 0))
    pret.current = true
  }, [])
  useEffect(() => {
    if (pret.current) ecrire(BROUILLON, { titre, texte })
  }, [titre, texte])

  // Les adresses des sons (blob:) sont libérées quand elles sont remplacées.
  const urls = useRef<string[]>([])
  const garder = (son: Uint8Array) => {
    const url = URL.createObjectURL(new Blob([son as BlobPart], { type: 'audio/mpeg' }))
    urls.current.push(url)
    return url
  }
  useEffect(() => () => urls.current.forEach(u => URL.revokeObjectURL(u)), [])

  const lesCouplets = useMemo(() => decouper(texte), [texte])
  const nbCaracteres = caracteres(lesCouplets)
  const tropLong = nbCaracteres > MAX_CARACTERES

  const reglages: Reglages = { langue, voix, vitesse, hauteur }
  const cleReglages = JSON.stringify(reglages)

  function changerLangue(l: VoixLangue) {
    setLangue(l)
    setVoix(VOIX[l].voix[0].id)
  }

  function compter(n: number) {
    setCumul(c => {
      ecrire(CUMUL, c + n)
      return c + n
    })
    return n
  }

  async function generer(e?: FormEvent) {
    e?.preventDefault()
    if (occupe) return
    const invalide = !lesCouplets.length
      ? 'Le texte est vide : colle d’abord des paroles.'
      : tropLong
        ? `Trop long : ${fr(nbCaracteres)} caractères, ${fr(MAX_CARACTERES)} au plus par génération. Raccourcis ou coupe en deux générations.`
        : erreurRequete({ ...reglages, silence: true })
    if (invalide) {
      setErreur(invalide)
      requestAnimationFrame(() => erreurRef.current?.focus())
      return
    }
    setErreur(null)
    setOccupe(true)
    setComplet(null)

    // Les couplets déjà générés avec le même texte et les mêmes réglages
    // sont gardés : « Réessayer » ne refait que ce qui manque.
    const travail: Couplet[] = lesCouplets.map((t, i) => {
      const avant = liste[i]
      return avant?.etat === 'ok' && avant.texte === t && avant.reglages === cleReglages
        ? avant
        : { texte: t, reglages: cleReglages, etat: 'attente' }
    })
    setListe([...travail])

    let facture = 0
    try {
      for (let i = 0; i < travail.length; i++) {
        if (travail[i].etat === 'ok') continue
        travail[i] = { ...travail[i], etat: 'encours' }
        setListe([...travail])
        setEtat(`Couplet ${i + 1} sur ${travail.length}…`)
        try {
          const r = await demander({ ...reglages, texte: travail[i].texte })
          facture += compter(r.caracteres)
          travail[i] = { ...travail[i], etat: 'ok', son: r.son, url: garder(r.son) }
        } catch (err) {
          travail[i] = { ...travail[i], etat: 'erreur' }
          throw err
        } finally {
          setListe([...travail])
        }
      }

      const sons = travail.map(c => c.son!)
      let assemble = sons[0]
      if (sons.length > 1) {
        if (silence.current?.reglages !== cleReglages) {
          setEtat('Silences entre les couplets…')
          const r = await demander({ ...reglages, texte: '', silence: true })
          facture += compter(r.caracteres)
          silence.current = { reglages: cleReglages, son: r.son }
        }
        assemble = assemblerAvecSilences(sons, silence.current.son)
      }
      setComplet({ url: garder(assemble) })
      setEtat(`Prêt : ${travail.length} couplet${travail.length > 1 ? 's' : ''}, ${fr(facture)} caractères facturés pour cette génération.`)
    } catch (err) {
      setEtat('')
      setErreur(err instanceof EchecVoix ? err.message : 'Erreur inattendue. Réessaie.')
      requestAnimationFrame(() => erreurRef.current?.focus())
    } finally {
      setDerniere(facture)
      setOccupe(false)
    }
  }

  const restants = liste.filter(c => c.etat !== 'ok').length

  return (
    <main className="page">
      <Head>
        <title>Torix Voix — Tiroir</title>
        <meta name="robots" content="noindex, nofollow" />
      </Head>

      <h1>Faire chanter Torix</h1>
      <p className="note">
        Torix parle, il ne chante pas : le chant vient ensuite, dans Ableton, avec un vocoder. Une ligne vide sépare deux couplets.
      </p>

      <form onSubmit={generer} aria-describedby="compteur">
        <label htmlFor="titre">Titre</label>
        <input id="titre" type="text" value={titre} onChange={e => setTitre(e.target.value)} placeholder="Sert à nommer les fichiers" autoComplete="off" />

        <label htmlFor="paroles">Paroles</label>
        <textarea
          id="paroles"
          value={texte}
          onChange={e => setTexte(e.target.value)}
          rows={16}
          aria-describedby="compteur"
          aria-invalid={tropLong}
          spellCheck={false}
        />
        <p id="compteur" className={tropLong ? 'warn' : 'note'}>
          {fr(nbCaracteres)} / {fr(MAX_CARACTERES)} caractères · {lesCouplets.length} couplet{lesCouplets.length > 1 ? 's' : ''}
          {tropLong && ` — trop long de ${fr(nbCaracteres - MAX_CARACTERES)} caractère${nbCaracteres - MAX_CARACTERES > 1 ? 's' : ''} : raccourcis ou coupe en deux générations.`}
        </p>

        <div className="reglages">
          <fieldset>
            <legend>Langue</legend>
            {(['fr', 'en'] as const).map(l => (
              <label key={l} className="choix">
                <input type="radio" name="langue" value={l} checked={langue === l} onChange={() => changerLangue(l)} />
                {l === 'fr' ? 'Français (FR)' : 'Anglais (EN)'}
              </label>
            ))}
          </fieldset>

          <div>
            <label htmlFor="voix">Voix</label>
            <select id="voix" value={voix} onChange={e => setVoix(e.target.value)}>
              {VOIX[langue].voix.map(v => (
                <option key={v.id} value={v.id}>{v.label}</option>
              ))}
            </select>
          </div>

          <fieldset>
            <legend>Vitesse</legend>
            {(['lente', 'normale'] as const).map(v => (
              <label key={v} className="choix">
                <input type="radio" name="vitesse" value={v} checked={vitesse === v} onChange={() => setVitesse(v)} />
                {v === 'lente' ? 'Lente' : 'Normale'}
              </label>
            ))}
          </fieldset>

          <div>
            <label htmlFor="hauteur">Hauteur de voix : <output htmlFor="hauteur">{hauteur > 0 ? `+${hauteur}` : hauteur} demi-tons</output></label>
            <input
              id="hauteur"
              type="range"
              min={HAUTEUR_MIN}
              max={HAUTEUR_MAX}
              step={1}
              value={hauteur}
              onChange={e => setHauteur(Number(e.target.value))}
              aria-valuetext={`${hauteur} demi-tons`}
            />
          </div>
        </div>

        <button type="submit" className="primary" disabled={occupe} aria-busy={occupe}>
          {occupe ? 'Torix parle…' : 'Faire parler Torix'}
        </button>
      </form>

      <p className="status" role="status" aria-live="polite">{etat}</p>

      {erreur && (
        <div className="erreur" role="alert" tabIndex={-1} ref={erreurRef}>
          <p>{erreur}</p>
          <button type="button" onClick={() => generer()} disabled={occupe}>
            Réessayer{liste.some(c => c.etat === 'ok') && restants > 0 ? ` (${restants} couplet${restants > 1 ? 's' : ''} à refaire)` : ''}
          </button>
        </div>
      )}

      {complet && (
        <section aria-labelledby="titre-complet" className="complet">
          <h2 id="titre-complet">Fichier complet</h2>
          <audio controls src={complet.url} aria-label="Écouter le fichier complet" />
          <a className="bouton primary" href={complet.url} download={nomComplet(titre)}>
            Télécharger le MP3 complet
          </a>
          <p className="note"><code>{nomComplet(titre)}</code></p>
        </section>
      )}

      {liste.length > 0 && (
        <section aria-labelledby="titre-couplets">
          <h2 id="titre-couplets">Couplets</h2>
          <ol className="couplets">
            {liste.map((c, i) => (
              <li key={i}>
                <p className="extrait">{c.texte.length > 140 ? c.texte.slice(0, 140) + '…' : c.texte}</p>
                {c.etat === 'ok' && c.url ? (
                  <div className="row">
                    <audio controls src={c.url} aria-label={`Écouter le couplet ${i + 1}`} />
                    <a className="bouton" href={c.url} download={nomCouplet(titre, i + 1)}>
                      Télécharger le couplet {i + 1} (MP3)
                    </a>
                  </div>
                ) : (
                  <p className="note">{c.etat === 'encours' ? 'En cours…' : c.etat === 'erreur' ? 'Échec — voir le message plus haut.' : 'En attente.'}</p>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      <section aria-labelledby="titre-conso" className="conso">
        <h2 id="titre-conso">Consommation</h2>
        <p>Dernière génération : <b>{fr(derniere)}</b> caractères. Cumul sur ce navigateur : <b>{fr(cumul)}</b> caractères.</p>
        <p className="note">
          Google facture les voix Standard au caractère envoyé, espaces et sauts de ligne compris (4 millions gratuits par mois, puis 4 $ le million). Le silence entre couplets n’en coûte que quelques-uns.
          Le cumul est gardé dans ce navigateur seulement ; le chiffre qui fait foi est dans la console Google Cloud.
        </p>
        <button
          type="button"
          onClick={() => {
            if (window.confirm('Remettre le cumul de caractères à zéro ?')) {
              setCumul(0)
              ecrire(CUMUL, 0)
            }
          }}
        >
          Remettre le cumul à zéro
        </button>
      </section>

      <style jsx>{`
        .page { max-width: 880px; margin: 0 auto; padding: 32px 16px 64px; font-family: var(--font-body); color: var(--ink); background: var(--white); }
        h1 { margin: 0 0 8px; font-size: 28px; }
        h2 { font-size: 18px; margin: 32px 0 12px; }
        .note { color: var(--muted); font-size: 13px; }
        .warn { color: var(--error); font-size: 13px; font-weight: 600; }
        label { display: block; margin: 16px 0 6px; font-size: 14px; font-weight: 600; }
        input[type='text'], textarea, select { width: 100%; padding: 10px; border: 1px solid var(--border); border-radius: 8px; font: inherit; font-size: 16px; box-sizing: border-box; display: block; background: var(--white); color: var(--ink); }
        textarea { min-height: 280px; resize: vertical; line-height: 1.5; }
        textarea[aria-invalid='true'] { border-color: var(--error); }
        .reglages { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 8px 20px; align-items: start; }
        fieldset { border: 0; padding: 0; margin: 16px 0 0; min-width: 0; }
        legend { font-size: 14px; font-weight: 600; margin-bottom: 6px; padding: 0; }
        .choix { display: flex; gap: 8px; align-items: center; margin: 6px 0; font-weight: 400; }
        input[type='radio'] { appearance: auto; -webkit-appearance: radio; width: 18px; height: 18px; margin: 0; accent-color: var(--orange); }
        input[type='range'] { appearance: auto; -webkit-appearance: auto; width: 100%; accent-color: var(--orange); }
        output { font-weight: 400; color: var(--muted); }
        button, .bouton { display: inline-block; margin-top: 16px; padding: 10px 16px; border: 1px solid var(--border); border-radius: 8px; background: var(--white); color: var(--ink); font: inherit; font-size: 15px; cursor: pointer; text-decoration: none; }
        button:disabled { opacity: 0.6; cursor: default; }
        .primary { background: var(--orange); border-color: var(--orange); color: var(--white); font-weight: 600; }
        button:focus-visible, .bouton:focus-visible, input:focus-visible, textarea:focus-visible, select:focus-visible { outline: 3px solid var(--orange-700); outline-offset: 2px; }
        .status { min-height: 1.4em; margin: 12px 0 0; }
        .erreur { border: 1px solid var(--error); background: var(--error-light); color: var(--ink); border-radius: 12px; padding: 12px 16px; margin-top: 16px; }
        .erreur p { margin: 0; }
        .erreur:focus { outline: 3px solid var(--error); outline-offset: 2px; }
        .complet { border: 1px solid var(--border-light); border-radius: var(--radius); padding: 16px; margin-top: 24px; background: var(--beige-2); }
        .complet h2 { margin-top: 0; }
        audio { width: 100%; max-width: 480px; display: block; }
        .couplets { padding-left: 20px; }
        .couplets li { border-bottom: 1px solid var(--border-light); padding: 12px 0; }
        .extrait { margin: 0 0 8px; white-space: pre-line; font-size: 14px; }
        .row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
        .row .bouton { margin-top: 0; }
        code { background: var(--beige); padding: 1px 4px; border-radius: 4px; font-size: 12px; word-break: break-all; }
        .conso p { margin: 6px 0; }
      `}</style>
    </main>
  )
}

export const getServerSideProps: GetServerSideProps<Props> = async (ctx) => {
  // Réservé au propriétaire de Torix, pas à tous les admins de Tiroir.
  const guard = await requireTorixOwnerPage(ctx)
  if (!guard.ok) return guard.result as never
  return { props: { adminNav: adminNavFor(guard.user, guard.isAdmin) } }
}
