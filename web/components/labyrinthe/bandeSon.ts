// Bande son originale du labyrinthe Torix 360° — © Clément Ougier, tous
// droits réservés (web/labyrinthe/LICENCE.md).
//
// Ce qui se décide sans navigateur : quelle piste jouer, et où boucler.
import { FOND, type Pistes } from '../../lib/labyrintheSon'

/** Index de monde du jeu (0 à 5) → nom de piste. */
export const pisteDuMonde = (index: number) => `monde-${index + 1}`

/**
 * La piste à jouer quand le jeu en demande une. Avec « La Clé » déposée,
 * c'est elle dans tous les mondes : elle ne reprend pas au début d'un monde
 * à l'autre. La sortie garde sa propre piste si elle existe.
 */
export function pisteAJouer(pistes: Pistes, demandee: string | null): string | null {
  if (!demandee) return null
  if (!pistes[FOND]) return demandee
  return demandee === 'fin' && pistes.fin ? 'fin' : FOND
}

/** Sous ce niveau (environ −54 dB), un échantillon compte comme du blanc. */
const SEUIL = 0.002
/** Un blanc d'encodage (MP3, AAC) dure quelques dizaines de millisecondes : au-delà, c'est de la musique. */
const BLANC_MAX_S = 0.15

/**
 * Les bornes de la boucle, en secondes. Un MP3 porte un petit blanc au début
 * et à la fin (l'encodage) : bouclé tel quel, on entend un accroc à chaque
 * reprise. On boucle donc du premier au dernier échantillon audible.
 */
export function bornesBoucle(canaux: Float32Array[], frequence: number): { debut: number; fin: number } {
  const n = canaux[0]?.length ?? 0
  const max = Math.min(n, Math.round(BLANC_MAX_S * frequence))
  const audible = (i: number) => canaux.some(c => Math.abs(c[i]) > SEUIL)
  let debut = 0
  while (debut < max && !audible(debut)) debut++
  let fin = n
  while (n - fin < max && fin > debut && !audible(fin - 1)) fin--
  if (debut === max) debut = 0
  if (n - fin === max) fin = n
  return { debut: debut / frequence, fin: fin / frequence }
}
