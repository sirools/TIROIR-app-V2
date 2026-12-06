// Labyrinthe Torix 360° — © 2025–2026 Clément Ougier. Tous droits réservés (voir web/labyrinthe/LICENCE.md).
// Intégration au site de Tiroir (tiroir.app/labyrinthe) : réglages posés par
// la page avant le chargement du jeu (avec porteSortie.js, ajouté au jeu d'origine).
export const config = {
    // Où le site sert les images du jeu (route protégée par la clé).
    base: './assets/images/',
    // Panoramas : 4096 px sur ordinateur, 2048 px sur téléphone.
    taille: '4096',
    // Appelé quand la porte dorée s'ouvre (canon ouvert à minuit, « Continuer »,
    // et la bonne combinaison de fioles).
    onPorte: null,
    // Appelé quand elle reste close (mauvaise combinaison).
    onPorteClose: null,
    // Appelé à chaque monde atteint (index), pour la bande son.
    onMonde: null,
    // Raccourcis de test ?jeu=canon / ?jeu=grippe-sou : hors production.
    raccourcis: false,
    // Progression gardée d'une visite précédente (progression.js), ou null :
    // le joueur reprend dans ce monde, avec ses fioles, sa bourse et son canon.
    reprise: null,
    // Appelé avec la progression à garder : à chaque monde, à la fin d'un jeu,
    // et quand la page se ferme.
    onProgression: null,
    // Appelé quand le joueur touche la porte dorée : il sort du labyrinthe.
    onSortie: null
};

export function configure(options) {
    Object.assign(config, options);
}
