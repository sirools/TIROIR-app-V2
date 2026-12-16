// Labyrinthe Torix 360° — © 2025–2026 Clément Ougier. Tous droits réservés (voir web/labyrinthe/LICENCE.md).
//
// Progression du joueur (site de Tiroir, décembre 2026) : où il en est, pour
// qu'il retrouve le labyrinthe là où il l'a laissé. Gardée dans le navigateur
// (localStorage), jamais sur le serveur : elle ne suit donc pas le joueur
// d'un appareil à l'autre.
//
// Ce qui est gardé : le monde où il se trouve, les dernières fioles
// traversées (pour la combinaison, chemin.js), la bourse laissée par le
// Grippe-sou une fois rendormi, et le canon déjà ouvert.
export const VERSION = 1;
export const MONDES = 6;
export const PASSAGES_MAX = 32;
const PREFIXE = 'labyrinthe-progression';

function monde(n) { return Number.isInteger(n) && n >= 0 && n < MONDES; }

/** Un état propre, ou null si ce qu'on lit n'en est pas un. */
export function valider(brut) {
    if (!brut || typeof brut !== 'object' || brut.v !== VERSION || !monde(brut.monde)) return null;
    if (!Array.isArray(brut.passages) || !brut.passages.every(monde)) return null;
    const bourse = brut.grippeSou && Number.isInteger(brut.grippeSou.bourse) && brut.grippeSou.bourse >= 0
        ? brut.grippeSou.bourse : null;
    return {
        v: VERSION,
        monde: brut.monde,
        passages: brut.passages.slice(-PASSAGES_MAX),
        grippeSou: bourse === null ? null : { bourse: bourse },
        canon: brut.canon === true
    };
}

/**
 * La clé de rangement. Un joueur venu par son lien personnel a la sienne
 * (une empreinte du lien, jamais le lien lui-même) ; les contributeurs, qui
 * partagent une clé, ont la même.
 */
export function cleDe(lien) {
    if (!lien) return PREFIXE;
    let h = 5381;
    for (let i = 0; i < lien.length; i++) h = ((h * 33) ^ lien.charCodeAt(i)) >>> 0;
    return PREFIXE + '-' + h.toString(36);
}

/** La progression gardée, ou null (rien, illisible, ou stockage refusé). */
export function charger(stockage, cle) {
    try {
        const texte = stockage.getItem(cle);
        return texte ? valider(JSON.parse(texte)) : null;
    } catch (e) {
        return null;
    }
}

/** Garde la progression. Renvoie false si le navigateur refuse (navigation privée, quota). */
export function enregistrer(stockage, cle, etat) {
    const propre = valider(Object.assign({ v: VERSION }, etat));
    if (!propre) return false;
    try {
        stockage.setItem(cle, JSON.stringify(propre));
        return true;
    } catch (e) {
        return false;
    }
}

export function effacer(stockage, cle) {
    try { stockage.removeItem(cle); } catch (e) { /* rien à effacer */ }
}
