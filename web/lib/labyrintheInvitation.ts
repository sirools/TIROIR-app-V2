// Invitation au labyrinthe Torix 360° sur l'accueil de l'espace connecté
// (décembre 2026). Serveur seulement : le lien personnel est signé avec
// LABYRINTHE_CLE (lib/labyrintheJoueur.ts).
//
// Chaque compte connecté y trouve SON entrée, sans e-mail : c'est ce qui
// touche tous les inscrits sans rompre la promesse « au plus un message par
// mois » de nos e-mails.
import { jetonDe } from './labyrintheJoueur'
import { labyrintheOuvert } from './labyrintheFermeture'

/**
 * Le chemin du labyrinthe pour ce compte, ou null (jeu fini, labyrinthe
 * refermé à la fin de la collecte Ulule, ou clé absente).
 */
export function invitationLabyrinthe(userId: string, now: number = Date.now()): string | null {
  if (!labyrintheOuvert(now)) return null
  const jeton = jetonDe(`u:${userId}`)
  return jeton ? `/labyrinthe?j=${jeton}` : null
}
