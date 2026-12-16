// Labyrinthe Torix 360° — © 2025–2026 Clément Ougier. Tous droits réservés (voir web/labyrinthe/LICENCE.md).
//
// Les fioles : elles remplacent les boules des portails (décembre 2026).
// Une panse de verre teintée (la texture d'origine du portail y reste
// visible), un cœur qui brûle, un col et son bouchon, une aura et des
// étincelles en orbite. Elles s'allument comme la nuit, flottent doucement,
// et au survol l'aura s'ouvre et la fiole se met à danser.
//
// Unlit (MeshBasic + mélange additif) : rien à éclairer, léger sur téléphone.
import * as THREE from 'three';

// Couleur de chaque fiole, par monde de destination (même ordre que les
// textures des portails : bleu, vert, jaune, rose, orange, violet).
export const COULEURS = [0x4f8bff, 0x3ee08f, 0xffd447, 0xff5fae, 0xff8a3d, 0xb066ff];
export const NOMS = ['bleue', 'verte', 'jaune', 'rose', 'orange', 'violette'];

const BLANC = new THREE.Color(0xffffff);
const BOUCHON = 0xf2dfb6;
const ORDRE = 100; // après les panoramas (renderOrder 0), voir creerFiole
const vivantes = new Set();
let textureAura = null;

// Dégradé radial, partagé par toutes les auras et étincelles.
function texture() {
    if (textureAura) return textureAura;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const d = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    d.addColorStop(0, 'rgba(255,255,255,1)');
    d.addColorStop(0.22, 'rgba(255,255,255,0.6)');
    d.addColorStop(0.55, 'rgba(255,255,255,0.14)');
    d.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = d;
    g.fillRect(0, 0, 128, 128);
    textureAura = new THREE.CanvasTexture(c);
    return textureAura;
}

/** Pour un objet que le rayon du clic traverse sans le toucher. */
function sansClic() {}

function lueur(couleur, opacity) {
    return { color: couleur, transparent: true, opacity: opacity, blending: THREE.AdditiveBlending, depthWrite: false };
}

/**
 * Une fiole vers le monde `index`. L'objet renvoyé est la panse (cliquable) ;
 * tout le reste en est l'enfant et suit ses mouvements.
 */
export function creerFiole(index, carte) {
    const couleur = new THREE.Color(COULEURS[index] ?? 0xffffff);
    const clair = couleur.clone().lerp(BLANC, 0.55);
    const verre = couleur.clone().lerp(BLANC, 0.3);

    const panse = new THREE.Mesh(
        new THREE.SphereGeometry(16, 40, 28),
        new THREE.MeshBasicMaterial({ map: carte || null, color: verre, transparent: true, opacity: 0.6, depthWrite: false })
    );
    const coeur = new THREE.Mesh(new THREE.SphereGeometry(7.5, 24, 16), new THREE.MeshBasicMaterial(lueur(clair, 0.95)));
    const col = new THREE.Mesh(
        new THREE.CylinderGeometry(4, 6, 12, 24, 1, true),
        new THREE.MeshBasicMaterial({ color: verre, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false })
    );
    col.position.y = 19;
    const bouchon = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 4.4, 4.5, 24), new THREE.MeshBasicMaterial({ color: BOUCHON }));
    bouchon.position.y = 27;
    const halo = new THREE.Sprite(new THREE.SpriteMaterial(Object.assign({ map: texture() }, lueur(couleur, 0.7))));
    halo.scale.set(96, 96, 1);

    // Étincelles en orbite autour de la panse.
    const n = 16;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const r = 24 + (i % 3) * 3.5;
        pos[i * 3] = Math.cos(a) * r;
        pos[i * 3 + 1] = Math.sin(a * 3) * 5;
        pos[i * 3 + 2] = Math.sin(a) * r;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const etincelles = new THREE.Points(geo, new THREE.PointsMaterial(Object.assign({ map: texture(), size: 5, sizeAttenuation: true }, lueur(clair, 0.9))));
    etincelles.rotation.x = 0.35;
    // L'aura et les étincelles se voient mais ne se touchent pas (correctif
    // du 15/12/2026) : l'aura est un carré de 144 unités, presque
    // transparent, bien plus grand que la fiole (48). Touchable, elle prenait
    // le clic destiné à la porte dorée ou à la fiole d'à côté, et envoyait
    // le joueur dans un autre monde (voir clic.js). Le clic se fait sur la
    // fiole elle-même : panse, cœur, col, bouchon.
    halo.raycast = sansClic;
    etincelles.raycast = sansClic;

    // Toujours dessinées APRÈS les panoramas. Ceux-ci sont des sphères
    // transparentes centrées au milieu du monde, et les objets transparents
    // se dessinent du plus lointain au plus proche : sans cet ordre, une
    // fiole plus loin de la caméra que le centre passait avant le panorama,
    // qui la recouvrait (elle n'écrit pas la profondeur). Elle disparaissait
    // donc selon l'angle de vue.
    halo.renderOrder = ORDRE;
    panse.renderOrder = ORDRE + 1;
    col.renderOrder = ORDRE + 1;
    coeur.renderOrder = ORDRE + 2;
    bouchon.renderOrder = ORDRE + 2;
    etincelles.renderOrder = ORDRE + 3;
    panse.add(halo, coeur, col, bouchon, etincelles);
    // Plus grandes que les anciennes boules : on les voit rayonner de loin.
    panse.scale.setScalar(1.5);
    panse.userData.fiole = { phase: Math.random() * Math.PI * 2, survol: 0, cible: 0, baseY: null, posee: null, halo: halo, coeur: coeur, etincelles: etincelles };
    vivantes.add(panse);
    return panse;
}

/** Au survol, l'aura s'ouvre et la fiole danse ; elle revient doucement après. */
export function survolerFiole(panse, oui) {
    if (panse && panse.userData.fiole) panse.userData.fiole.cible = oui ? 1 : 0;
}

/** Une place sur la paroi du monde, plutôt à hauteur du regard (ni au zénith, ni au sol). */
export function placeFiole(rayon) {
    const angle = Math.random() * Math.PI * 2;
    const y = rayon * (-0.22 + Math.random() * 0.5);
    const r = Math.sqrt(rayon * rayon - y * y);
    return new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r);
}

/** À chaque image : flotter, respirer, danser. `t` en secondes. */
export function animerFioles(t) {
    vivantes.forEach(function (panse) {
        if (!panse.parent) { vivantes.delete(panse); return; }
        const f = panse.userData.fiole;
        f.survol += (f.cible - f.survol) * 0.1;
        // Déplacée par le jeu (nouvelle place) : c'est sa nouvelle hauteur de repos.
        if (f.posee === null || panse.position.y !== f.posee) f.baseY = panse.position.y;
        const s = f.survol;
        const vitesse = 0.9 + s * 1.6;
        const y = f.baseY + Math.sin(t * vitesse + f.phase) * (5 + s * 4);
        panse.position.y = y;
        f.posee = y;
        // Repos : un lent balancement. Survol : elle danse.
        panse.rotation.z = Math.sin(t * 0.7 + f.phase) * 0.06 + s * Math.sin(t * 5.2 + f.phase) * 0.22;
        panse.rotation.x = s * Math.sin(t * 4.1 + f.phase * 2) * 0.16;
        const souffle = 1 + Math.sin(t * 1.8 + f.phase) * 0.07;
        f.halo.scale.setScalar(96 * (souffle + s * 0.65));
        f.halo.material.opacity = 0.62 + s * 0.38;
        f.coeur.scale.setScalar(1 + Math.sin(t * 2.6 + f.phase) * 0.1 + s * 0.28);
        f.etincelles.rotation.y = t * (0.5 + s * 2.2) + f.phase;
        f.etincelles.material.size = 5 + s * 3;
    });
}
