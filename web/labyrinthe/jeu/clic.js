// Labyrinthe Torix 360° — © 2025–2026 Clément Ougier. Tous droits réservés (voir web/labyrinthe/LICENCE.md).
//
// Site de Tiroir (correctif du 15/12/2026) : ce que vise un clic.
//
// Le rayon du clic traverse souvent plusieurs objets : une fiole devant la
// porte dorée, ou deux fioles l'une derrière l'autre. Avant ce correctif, le
// plus proche gagnait toujours, et l'aura d'une fiole (un grand carré
// presque transparent, voir fioles.js) prenait le clic destiné à la porte ou
// à une autre fiole. Le joueur partait alors dans un autre monde : la porte
// disparaissait, et la combinaison (chemin.js) était cassée sans qu'il le
// sache. Il restait bloqué dans le dernier monde.
//
// Désormais : la porte dorée passe avant tout le reste dès que le rayon la
// touche (c'est la sortie, on ne doit jamais la manquer) ; sinon, l'objet
// interactif le plus proche, en remontant du morceau touché (cœur, col,
// bouchon d'une fiole) jusqu'à l'objet qui porte le clic.

/** Vrai pour la porte dorée et son cadre (porteSortie.js). */
export function estLaPorte(objet) {
    return !!(objet && objet.name && objet.name.startsWith('portal_sortie'));
}

/** L'objet interactif auquel appartient `objet` (lui-même ou un parent), ou null. */
function assetDe(objet, interactiveAssets) {
    for (let o = objet; o; o = o.parent) {
        const asset = interactiveAssets.find(function (a) { return a.object === o; });
        if (asset) return asset;
    }
    return null;
}

/**
 * L'objet interactif visé par un clic, d'après les intersections du rayon
 * (triées du plus proche au plus lointain, comme les rend Three.js), ou null.
 */
export function cibleDuClic(intersects, interactiveAssets) {
    const touches = (intersects || [])
        .map(function (i) { return assetDe(i.object, interactiveAssets); })
        .filter(Boolean);
    return touches.find(function (a) { return estLaPorte(a.object); }) || touches[0] || null;
}
