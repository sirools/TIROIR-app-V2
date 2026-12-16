// Bande son originale du labyrinthe Torix 360° — © Clément Ougier, tous
// droits réservés (web/labyrinthe/LICENCE.md).
//
// Un morceau par monde (monde-1 … monde-6), un pour la sortie (fin), en
// fondu enchaîné — ou, depuis le 07/12/2026, « La Clé » seule, en fond dans
// tous les mondes (bandeSon.ts). Les fichiers viennent de
// /api/labyrinthe/son/<piste> (bucket privé, lib/labyrintheSon.ts) ; sans
// piste déposée, rien ne joue et le bouton n'apparaît pas. Les navigateurs
// refusent le son avant un geste du joueur : la piste démarre alors à son
// premier clic ou toucher.
import { useCallback, useEffect, useRef, useState } from 'react'
import { FOND, type Pistes } from '../../lib/labyrintheSon'
import { bornesBoucle, pisteAJouer } from './bandeSon'

const BASE = '/api/labyrinthe/son/'
const VOLUME = 0.8
const FONDU_MS = 2500
const CHOIX = 'labyrinthe-son' // localStorage : 'off' si le joueur a coupé

interface Lecteur extends HTMLAudioElement {
  fondu?: number
}

/** Une piste en train de jouer, quelle que soit la façon de la jouer. */
interface Voix {
  piste: string
  /** Fondu de sortie, puis silence. */
  arreter(): void
}

/** Volume amené en douceur à `cible` (sur iOS, le volume est figé : la coupure reste franche). */
function fondu(el: Lecteur, cible: number, ms: number, fin?: () => void) {
  if (el.fondu) cancelAnimationFrame(el.fondu)
  const depart = el.volume
  const t0 = performance.now()
  const pas = (t: number) => {
    const k = Math.min(1, (t - t0) / ms)
    el.volume = depart + (cible - depart) * k
    if (k < 1) el.fondu = requestAnimationFrame(pas)
    else { el.fondu = undefined; fin?.() }
  }
  el.fondu = requestAnimationFrame(pas)
}

/** À chaque geste du joueur, jusqu'à ce que `essai` réussisse (renvoie vrai) ; renvoie de quoi arrêter d'attendre. */
function auPremierGeste(essai: () => Promise<boolean>): () => void {
  const geste = () => { essai().then(ok => { if (ok) oublier() }, () => {}) }
  const oublier = () => {
    window.removeEventListener('pointerdown', geste, true)
    window.removeEventListener('keydown', geste, true)
  }
  window.addEventListener('pointerdown', geste, true)
  window.addEventListener('keydown', geste, true)
  return oublier
}

/** Le lecteur du navigateur : il lit le fichier au fil de l'eau et le reprend au début. */
function voixSimple(url: string, piste: string): Voix {
  const lecteur = new Audio(url) as Lecteur
  lecteur.loop = true
  lecteur.volume = 0
  let oublier = () => {}
  const demarrer = () => lecteur.play().then(() => { fondu(lecteur, VOLUME, FONDU_MS); return true })
  // Pas encore de geste : on attend le premier.
  demarrer().catch(() => { oublier = auPremierGeste(demarrer) })
  return {
    piste,
    arreter() {
      oublier()
      fondu(lecteur, 0, FONDU_MS, () => { lecteur.pause(); lecteur.removeAttribute('src'); lecteur.load() })
    },
  }
}

/**
 * La piste de fond, bouclée sans accroc : le morceau est décodé en entier,
 * puis rejoué du premier au dernier échantillon audible (bornesBoucle). Si
 * le navigateur ne sait pas faire, ou si le fichier ne se charge pas ainsi,
 * on revient au lecteur simple.
 */
function voixBoucle(url: string, piste: string): Voix {
  const Contexte: typeof AudioContext | undefined =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Contexte) return voixSimple(url, piste)
  const ctx = new Contexte()
  const gain = ctx.createGain()
  gain.gain.value = 0
  gain.connect(ctx.destination)
  let arretee = false
  let repli: Voix | null = null
  // Un contexte audio reste en sommeil jusqu'au premier geste du joueur.
  const reveiller = () => ctx.resume().then(() => ctx.state === 'running')
  let oublier = () => {}
  if (ctx.state !== 'running') oublier = auPremierGeste(reveiller)

  fetch(url)
    .then(r => { if (!r.ok) throw new Error('piste introuvable'); return r.arrayBuffer() })
    .then(octets => ctx.decodeAudioData(octets))
    .then(morceau => {
      if (arretee) return
      const canaux = Array.from({ length: morceau.numberOfChannels }, (_, i) => morceau.getChannelData(i))
      const { debut, fin } = bornesBoucle(canaux, morceau.sampleRate)
      const source = ctx.createBufferSource()
      source.buffer = morceau
      source.loop = true
      source.loopStart = debut
      source.loopEnd = fin
      source.connect(gain)
      source.start(0, debut)
      gain.gain.setValueAtTime(0, ctx.currentTime)
      gain.gain.linearRampToValueAtTime(VOLUME, ctx.currentTime + FONDU_MS / 1000)
    })
    .catch(() => {
      if (arretee) return
      oublier()
      ctx.close().catch(() => {})
      repli = voixSimple(url, piste)
    })

  return {
    piste,
    arreter() {
      arretee = true
      oublier()
      if (repli) { repli.arreter(); return }
      if (ctx.state === 'closed') return
      gain.gain.cancelScheduledValues(ctx.currentTime)
      gain.gain.setValueAtTime(gain.gain.value, ctx.currentTime)
      gain.gain.linearRampToValueAtTime(0, ctx.currentTime + FONDU_MS / 1000)
      window.setTimeout(() => { ctx.close().catch(() => {}) }, FONDU_MS + 200)
    },
  }
}

export function useBandeSon(pistes: Pistes) {
  const disponible = Object.keys(pistes).length > 0
  const [actif, setActif] = useState(true)
  const actifRef = useRef(true)
  const voulue = useRef<string | null>(null)
  const enCours = useRef<Voix | null>(null)

  const accorder = useCallback(() => {
    const piste = pisteAJouer(pistes, voulue.current)
    const fichier = piste ? pistes[piste] : undefined
    const ancienne = enCours.current
    if (!actifRef.current || !piste || !fichier) {
      ancienne?.arreter()
      enCours.current = null
      return
    }
    // Même piste (« La Clé » d'un monde à l'autre) : elle continue, sans reprendre au début.
    if (ancienne?.piste === piste) return
    enCours.current = piste === FOND ? voixBoucle(BASE + fichier, piste) : voixSimple(BASE + fichier, piste)
    ancienne?.arreter()
  }, [pistes])

  /** La piste d'un monde (0 à 5) ou celle de la sortie. */
  const jouer = useCallback((piste: string) => {
    voulue.current = piste
    accorder()
  }, [accorder])

  const basculer = useCallback(() => {
    setActif(a => {
      const suivant = !a
      actifRef.current = suivant
      try { localStorage.setItem(CHOIX, suivant ? 'on' : 'off') } catch { /* navigation privée */ }
      return suivant
    })
    // Après la mise à jour de la référence : relance ou coupe.
    queueMicrotask(accorder)
  }, [accorder])

  // Le choix du joueur, gardé d'une visite à l'autre.
  useEffect(() => {
    let off = false
    try { off = localStorage.getItem(CHOIX) === 'off' } catch { /* navigation privée */ }
    if (off) { actifRef.current = false; setActif(false); accorder() }
    return () => {
      enCours.current?.arreter()
      enCours.current = null
    }
  }, [accorder])

  return { disponible, actif, jouer, basculer }
}

export { pisteDuMonde } from './bandeSon'
