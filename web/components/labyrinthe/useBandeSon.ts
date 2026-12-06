// Bande son originale du labyrinthe Torix 360° — © Clément Ougier, tous
// droits réservés (web/labyrinthe/LICENCE.md).
//
// Un morceau par monde (monde-1 … monde-6), un pour la sortie (fin), en
// fondu enchaîné. Les fichiers viennent de /api/labyrinthe/son/<piste>
// (bucket privé, lib/labyrintheSon.ts) ; sans piste déposée, rien ne joue et
// le bouton n'apparaît pas. Les navigateurs refusent le son avant un geste
// du joueur : la piste démarre alors à son premier clic ou toucher.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Pistes } from '../../lib/labyrintheSon'

const BASE = '/api/labyrinthe/son/'
const VOLUME = 0.8
const FONDU_MS = 2500
const CHOIX = 'labyrinthe-son' // localStorage : 'off' si le joueur a coupé

interface Lecteur extends HTMLAudioElement {
  fondu?: number
  piste?: string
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

function eteindre(el: Lecteur) {
  fondu(el, 0, FONDU_MS, () => { el.pause(); el.removeAttribute('src'); el.load() })
}

export function useBandeSon(pistes: Pistes) {
  const disponible = Object.keys(pistes).length > 0
  const [actif, setActif] = useState(true)
  const actifRef = useRef(true)
  const voulue = useRef<string | null>(null)
  const enCours = useRef<Lecteur | null>(null)

  const accorder = useCallback(() => {
    const piste = voulue.current
    const fichier = piste ? pistes[piste] : undefined
    const ancien = enCours.current
    if (!actifRef.current || !fichier) {
      if (ancien) eteindre(ancien)
      enCours.current = null
      return
    }
    if (ancien?.piste === piste) return
    const lecteur = new Audio(BASE + fichier) as Lecteur
    lecteur.piste = piste!
    lecteur.loop = true
    lecteur.volume = 0
    enCours.current = lecteur
    const demarrer = () => lecteur.play().then(() => fondu(lecteur, VOLUME, FONDU_MS))
    demarrer().catch(() => {
      // Pas encore de geste : on attend le premier.
      const geste = () => {
        window.removeEventListener('pointerdown', geste, true)
        window.removeEventListener('keydown', geste, true)
        if (enCours.current === lecteur) demarrer().catch(() => {})
      }
      window.addEventListener('pointerdown', geste, true)
      window.addEventListener('keydown', geste, true)
    })
    if (ancien) eteindre(ancien)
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
      enCours.current?.pause()
      enCours.current = null
    }
  }, [accorder])

  return { disponible, actif, jouer, basculer }
}

/** Index de monde du jeu (0 à 5) → nom de piste. */
export const pisteDuMonde = (index: number) => `monde-${index + 1}`
