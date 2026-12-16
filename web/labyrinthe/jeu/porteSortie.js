// Labyrinthe Torix 360° — © 2025–2026 Clément Ougier. Tous droits réservés (voir web/labyrinthe/LICENCE.md).
// Site de Tiroir (ajout du 06/12/2026, demandé par Clément) : la porte de
// sortie. Après le canon à confettis, le joueur reste dans le dernier monde
// et peut s'y promener ; une porte dorée s'y ouvre, et la toucher mène à
// l'écran final. Rien d'autre ne change dans le jeu.
//
// Les deux objets portent un nom en « portal_ » : comme les portails, ils
// disparaissent quand on change de monde (removePortals), et main.js les
// remet en revenant dans le dernier monde.
import * as THREE from 'three';
import TWEEN from '@tweenjs/tween.js';

const DORE = 0xf5c65a;
const DORE_CLAIR = 0xffe6a6;
let respiration = null; // Une seule animation à la fois, même après plusieurs visites.

export function addPorteSortie(scene, interactiveAssets, onClick) {
    // Sur la paroi du monde, à hauteur des yeux ou presque, dans une
    // direction au hasard. Une arche (les portails sont des boules) : on
    // la reconnaît de loin.
    const angle = Math.random() * Math.PI * 2;
    const hauteur = -40 + Math.random() * 70;
    const position = new THREE.Vector3(Math.cos(angle) * 455, hauteur, Math.sin(angle) * 455);
    const versCentre = position.clone().normalize().multiplyScalar(-2);

    function arche(largeur, hauteurArche) {
        const r = largeur / 2;
        const forme = new THREE.Shape();
        forme.moveTo(-r, -hauteurArche / 2);
        forme.lineTo(r, -hauteurArche / 2);
        forme.lineTo(r, hauteurArche / 2 - r);
        forme.absarc(0, hauteurArche / 2 - r, r, 0, Math.PI, false);
        forme.lineTo(-r, -hauteurArche / 2);
        return new THREE.ShapeGeometry(forme, 24);
    }
    const anneau = new THREE.Mesh(
        arche(132, 210),
        new THREE.MeshBasicMaterial({ color: DORE_CLAIR, side: THREE.DoubleSide })
    );
    const porte = new THREE.Mesh(
        arche(108, 186),
        new THREE.MeshBasicMaterial({ color: DORE, transparent: true, opacity: 0.9, side: THREE.DoubleSide })
    );
    [anneau, porte].forEach(function (objet, i) {
        objet.name = i === 1 ? 'portal_sortie' : 'portal_sortie_anneau';
        objet.renderOrder = 90 + i; // après les panoramas transparents, comme les fioles (fioles.js)
        objet.position.copy(position);
        if (i === 1) objet.position.add(versCentre); // devant le cadre
        objet.lookAt(0, objet.position.y, 0);       // debout, face au centre
        scene.add(objet);
    });

    // La porte respire : elle se voit de loin.
    if (respiration) respiration.stop();
    respiration = new TWEEN.Tween(porte.scale)
        .to({ x: 1.06, y: 1.06, z: 1 }, 900)
        .easing(TWEEN.Easing.Sinusoidal.InOut)
        .yoyo(true)
        .repeat(Infinity)
        .start();

    function onHover(isHovered) {
        if (isHovered) document.body.style.cursor = 'pointer';
        porte.material.opacity = isHovered ? 1 : 0.9;
    }
    [porte, anneau].forEach(function (objet) {
        interactiveAssets.push({ object: objet, onHover: onHover, onClick: onClick });
    });
}
