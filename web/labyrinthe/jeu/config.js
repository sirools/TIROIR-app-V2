// Intégration au site de Tiroir (tiroir.app/labyrinthe) : réglages posés par
// la page avant le chargement du jeu (avec porteSortie.js, ajouté au jeu d'origine).
export const config = {
    // Où le site sert les images du jeu (route protégée par la clé).
    base: './assets/images/',
    // Panoramas : 4096 px sur ordinateur, 2048 px sur téléphone.
    taille: '4096',
    // Appelé quand la porte dorée s'ouvre (canon ouvert à minuit, « Continuer »).
    onPorte: null,
    // Appelé quand le joueur touche la porte dorée : il sort du labyrinthe.
    onSortie: null
};

export function configure(options) {
    Object.assign(config, options);
}
