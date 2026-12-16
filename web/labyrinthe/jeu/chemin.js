// Labyrinthe Torix 360° — © 2025–2026 Clément Ougier. Tous droits réservés (voir web/labyrinthe/LICENCE.md).
//
// La bonne combinaison : l'ordre des fioles qui révèle un message caché
// quand la porte dorée s'ouvre (décembre 2026). La même pour tous. Un bonus
// seulement : la porte s'ouvre toujours à la fin du dernier monde (décision
// de Clément, 15/12/2026).
//
// COMBINAISON PROVISOIRE, à remplacer par la tienne. Les numéros sont les
// mondes où mène chaque fiole :
//   0 bleue · 1 verte · 2 jaune · 3 rose · 4 orange · 5 violette
// Le chemin doit exister dans la matrice des portails (portalManager.js),
// partir de n'importe où et finir par 5 (le monde du canon). Le test
// web/__tests__/labyrintheFioles.test.ts le vérifie. L'énigme qui la fait
// deviner et le message caché sont dans design/i18n/campagne/fr.json
// (labyrinthe.doorRiddle, labyrinthe.doorSecret).
export const COMBINAISON = [2, 3, 4, 5]; // jaune, rose, orange, violette

const passages = [];

/** À chaque fiole traversée. */
export function noterPassage(index) {
    passages.push(index);
    if (passages.length > 32) passages.shift();
}

/** Les fioles traversées jusqu'ici (une copie), pour la progression gardée. */
export function passagesNotes() {
    return passages.slice();
}

/** Au retour du joueur : les fioles qu'il avait déjà traversées (progression.js). */
export function reprendrePassages(suite) {
    passages.length = 0;
    (suite || []).forEach(noterPassage);
}

/** Vrai si les dernières fioles traversées forment la combinaison. */
export function cheminTrouve(suite) {
    const vus = suite || passages;
    const n = COMBINAISON.length;
    if (vus.length < n) return false;
    const fin = vus.slice(-n);
    return fin.every(function (v, k) { return v === COMBINAISON[k]; });
}
