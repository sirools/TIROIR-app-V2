// Invitation au labyrinthe Torix 360° sur l'accueil de l'espace connecté
// (décembre 2026). Serveur seulement : le lien personnel est signé avec
// LABYRINTHE_CLE (lib/labyrintheJoueur.ts).
//
// Chaque compte connecté y trouve SON entrée, sans e-mail : c'est ce qui
// touche tous les inscrits sans rompre la promesse « au plus un message par
// mois » de nos e-mails.
import { jetonDe } from './labyrintheJoueur'

/** On joue « jusqu'à Noël » : le bandeau disparaît le 26 décembre, heure de Paris. */
export const LABYRINTHE_JEU_FIN = '2026-12-26T00:00:00+01:00'

/** Le chemin du labyrinthe pour ce compte, ou null (jeu fini, ou clé absente). */
export function invitationLabyrinthe(userId: string, now: number = Date.now()): string | null {
  if (now >= Date.parse(LABYRINTHE_JEU_FIN)) return null
  const jeton = jetonDe(`u:${userId}`)
  return jeton ? `/labyrinthe?j=${jeton}` : null
}
