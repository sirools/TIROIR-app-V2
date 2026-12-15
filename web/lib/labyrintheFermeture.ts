// Fermeture du labyrinthe Torix 360° : il reste ouvert le temps de la
// collecte Ulule, puis se referme, que l'objectif soit atteint ou non
// (décision de Clément, 15/12/2026). La campagne de communication continue
// jusqu'en février, mais pas le labyrinthe.
//
// Une seule date : celle de la collecte (lib/crowdfunding.ts), jamais une
// date recopiée ici. Après la fermeture, la page montre l'écran de clôture
// (design/i18n/campagne/fr.json, labyrinthe.closed*), les fichiers du jeu ne
// sont plus servis, l'invitation de l'accueil et le bouton de /merci-noel
// disparaissent. Ce qu'un joueur a déjà obtenu derrière la porte lui reste.
import { CROWDFUNDING } from './crowdfunding'

/** Instant de fermeture : la fin de la collecte Ulule. */
export const LABYRINTHE_FERMETURE = CROWDFUNDING.endDate

/** Vrai tant que le labyrinthe est ouvert. */
export function labyrintheOuvert(now: number = Date.now()): boolean {
  return now < Date.parse(LABYRINTHE_FERMETURE)
}
