// Labyrinthe Torix 360° — © 2025–2026 Clément Ougier. Tous droits réservés (voir web/labyrinthe/LICENCE.md).
import * as THREE from 'three';
import TWEEN from '@tweenjs/tween.js';

// Site de Tiroir : la feuille de style est servie par la page (route protégée).
import { config } from './config.js';

import { InteractionManager } from './interactionManager.js';
import { SphereManager } from './sphereManager.js';
import { addStylizedPortals } from './PortalFunctions.js';
import { showInterstitial, hideInterstitial } from './interstitialComponent.js';
import { maybeStartGrippeSou, startGrippeSou, isGrippeSouAsleep, getPurse, reprendreGrippeSou } from './grippeSou.js';
import { maybeStartCanon, startCanon, isNewYearCelebrated, reprendreCanon, CANON_WORLD_INDEX } from './canonConfettis.js';
import { addPorteSortie } from './porteSortie.js';
import { animerFioles } from './fioles.js';
import { noterPassage, cheminTrouve, passagesNotes, reprendrePassages, COMBINAISON } from './chemin.js';
import { loadTexture } from './assetLoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { BrightnessContrastShader } from 'three/examples/jsm/shaders/BrightnessContrastShader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

console.log('Code exécuté');

// Constantes de l'environnement
// Site de Tiroir : les images viennent de la route protégée (config.js).
const basePath = config.base;
const sortie = function () { if (typeof config.onSortie === 'function') config.onSortie(); };
// Site de Tiroir : après le canon, « Continuer » laisse le joueur dans le
// dernier monde, où une porte dorée s'ouvre ; c'est elle, la sortie.
// Décembre 2026 : elle ne s'ouvre qu'au joueur venu par la bonne
// combinaison de fioles (chemin.js) ; sinon elle reste close, et une énigme
// le dit.
// Site de Tiroir : le joueur qui revient reprend là où il était (progression.js).
const reprise = config.reprise;
const depart = reprise ? reprise.monde : 0;
if (reprise) {
    reprendrePassages(reprise.passages);
    if (reprise.grippeSou) reprendreGrippeSou(reprise.grippeSou.bourse);
    if (reprise.canon) reprendreCanon();
}
// Ce qu'il faut garder pour son retour : confié à la page, qui le range.
const sauver = function () {
    if (typeof config.onProgression !== 'function') return;
    config.onProgression({
        monde: currentIndex,
        passages: passagesNotes(),
        grippeSou: isGrippeSouAsleep() ? { bourse: getPurse() } : null,
        canon: isNewYearCelebrated()
    });
};
const ouvrirPorte = function () {
    sauver();
    if (cheminTrouve()) {
        addPorteSortie(scene, interactiveAssets, sortie);
        if (typeof config.onPorte === 'function') config.onPorte();
    } else if (typeof config.onPorteClose === 'function') {
        config.onPorteClose();
    }
};
let interactiveAssets = []; // Tableau des assets interactifs

const texturePaths = [
    `${basePath}artwork1-${config.taille}.webp`,
    `${basePath}artwork2-${config.taille}.webp`,
    `${basePath}artwork3-${config.taille}.webp`,
    `${basePath}artwork4-${config.taille}.webp`,
    `${basePath}artwork5-${config.taille}.webp`,
    `${basePath}artwork-final-V1-${config.taille}.webp`
];

console.log("Texte des textures:", texturePaths);

// Configuration Three.js
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.z = 480;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setClearColor(0x000000, 1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.25;
controls.screenSpacePanning = true;
controls.maxDistance = 500;
controls.minDistance = 100;

const directionalLight = new THREE.DirectionalLight(0xffffff, 1);
directionalLight.position.set(0, 500, 500);
scene.add(directionalLight);

const pointLight = new THREE.PointLight(0xffffff, 1, 1000);
pointLight.position.set(0, -500, 0);
scene.add(pointLight);

const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();
window.addEventListener('mousemove', function(event) {
    mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
});
window.addEventListener('click', handleMouseClick);

// Site de Tiroir : sur téléphone, le tap passe par le clic du navigateur.
// L'ancien touchstart (preventDefault sur toute la fenêtre) bloquait le bouton
// « Explorer » et visait la dernière position de la souris. On place le
// pointeur là où le doigt touche le canvas, puis le clic fait le reste.
renderer.domElement.addEventListener('pointerdown', function(event) {
    mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
});

// Fonction pour adapter la taille du canvas lors du redimensionnement de la fenêtre
window.addEventListener('resize', function() {
    const width = window.innerWidth;
    const height = window.innerHeight;

    // Mettre à jour la taille du renderer
    renderer.setSize(width, height);

    // Mettre à jour le ratio de la caméra pour le redimensionnement
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
});

// Postprocessing
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const brightnessContrastPass = new ShaderPass(BrightnessContrastShader);
brightnessContrastPass.uniforms.brightness.value = 0.0;
brightnessContrastPass.uniforms.contrast.value = 0.0;
composer.addPass(brightnessContrastPass);

// Raycaster & mouse interaction
let sphereManager;
let currentIndex = depart; // Index du monde actuel (0, ou le monde de la reprise)

function initialize() {
    loadTextures(texturePaths)
        .then(function(loadedTextures) {
            console.log('Textures chargées:', loadedTextures);
            sphereManager = initializeSpheres(loadedTextures);
            const interactionManager = new InteractionManager(camera, renderer, sphereManager, interactiveAssets);
            animate(interactionManager);
        })
        .catch(function(err) {
            console.error('Erreur lors du chargement des textures :', err);
        });
}

function loadTextures(paths) {
    return Promise.all(paths.map(loadTexture))
        .then(function(loadedTextures) {
            console.log("Textures chargées:", loadedTextures);
            return loadedTextures;
        })
        .catch(function(err) {
            console.error('Erreur lors du chargement des textures:', err);
            throw err;
        });
}

function initializeSpheres(loadedTextures) {
    const sphereManager = new SphereManager(scene, loadedTextures, renderer);
    sphereManager.createSpheres();
    // Site de Tiroir : à la reprise, c'est le monde retrouvé qui est visible.
    if (depart !== 0) {
        sphereManager.updateSphereOpacity(0, 0);
        sphereManager.updateSphereOpacity(depart, 1);
        sphereManager.currentIndex = depart;
    }
    if (typeof currentIndex === 'undefined') {
        console.error('currentIndex is undefined');
    } else {
        addStylizedPortals(scene, interactiveAssets, handlePortalClick, currentIndex);
        // Site de Tiroir : de retour dans le dernier monde après le canon, la porte y est toujours.
        if (reprise && depart === CANON_WORLD_INDEX && isNewYearCelebrated()) ouvrirPorte();
    }
    return sphereManager;
}

let currentWorldIndex = depart; // Indice du monde au départ (0, ou le monde de la reprise)

function handlePortalClick(index) {
    console.log(`Portail ${index} cliqué. Téléportation...`);

    // Mettre à jour l'index du monde actuel
    currentIndex = index;
    // Site de Tiroir : la fiole traversée compte pour la combinaison, et la
    // bande son passe à la piste de ce monde.
    noterPassage(index);
    if (typeof config.onMonde === 'function') config.onMonde(index);

    // Transition vers la nouvelle sphère
    sphereManager.navigateToSphere(index, 1000); // Navigation avec un délai de 1000 ms

    // Deux mondes ont leur jeu, qui remplace l'interstitiel tant qu'il n'est pas terminé :
    // le Grippe-sou (monde du défi) et le canon à confettis du nouvel an (dernier monde).
    const gameStarted =
        maybeStartGrippeSou(currentIndex, { imagePath: `${basePath}grippe-sou.jpg`, onWin: sauver }) ||
        maybeStartCanon(currentIndex, { onDone: ouvrirPorte });
    if (!gameStarted) {
        showInterstitial(currentIndex);
    }

    // Appeler addStylizedPortals avec le bon index pour le monde actuel
    addStylizedPortals(scene, interactiveAssets, handlePortalClick, currentIndex);
    // Site de Tiroir : de retour dans le dernier monde, la porte y est toujours.
    if (currentIndex === CANON_WORLD_INDEX && isNewYearCelebrated()) {
        ouvrirPorte();
    }
    sauver();
}

// Lors de l'initialisation, tu peux afficher l'interstitiel du premier monde
// Site de Tiroir : à la reprise dans un monde dont le jeu n'est pas fini, c'est le jeu qui attend.
const jeuAuDepart = !!reprise && (
    maybeStartGrippeSou(depart, { imagePath: `${basePath}grippe-sou.jpg`, onWin: sauver }) ||
    maybeStartCanon(depart, { onDone: ouvrirPorte }));
if (!jeuAuDepart) showInterstitial(currentWorldIndex);
// La progression est aussi gardée quand la page se ferme (lien « Site Tiroir », onglet fermé).
window.addEventListener('pagehide', sauver);
if (typeof config.onMonde === 'function') config.onMonde(currentWorldIndex);
document.getElementById("interstitial-close").addEventListener("click", function() {
    hideInterstitial(); // Masquer l'interstitiel quand le bouton est cliqué
});

let isAnimating = false; // Ajouter un état pour vérifier si l'animation doit continuer

function animate(interactionManager) {
    if (isAnimating) return; // Si déjà en animation, on ne fait rien

    isAnimating = true; // Marque l'animation comme en cours
    requestAnimationFrame(function() {
        return animate(interactionManager);
    }); // Demande une nouvelle animation

    controls.update();
    interactionManager.update();
    animerFioles(performance.now() / 1000);
    TWEEN.update();
    raycaster.setFromCamera(mouse, camera);
    const intersects = raycaster.intersectObjects(interactiveAssets.map(function(asset) {
        return asset.object;
    }), true);
    interactiveAssets.forEach(function(asset) {
        const isHovered = intersects.some(function(intersect) {
            return intersect.object === asset.object || (asset.object?.children?.includes(intersect.object));
        });
        asset.onHover(isHovered);
    });
    // Site de Tiroir : la main au-dessus d'une fiole ou de la porte, sinon la flèche.
    document.body.style.cursor = intersects.length > 0 ? 'pointer' : 'auto';
    composer.render();
    isAnimating = false; // L'animation est terminée
}

function handleMouseClick() {
    raycaster.setFromCamera(mouse, camera);
    const intersects = raycaster.intersectObjects(interactiveAssets.map(function(asset) {
        return asset.object;
    }), true);
    console.log('Objets détectés :', intersects);
    if (intersects.length > 0) {
        const clickedObject = intersects[0].object;
        console.log('Objet cliqué :', clickedObject);
        // Site de Tiroir : un clic sur l'aura, le cœur ou le col d'une fiole
        // compte pour la fiole (on remonte jusqu'à l'objet interactif).
        let interactiveAsset = null;
        for (let o = clickedObject; o && !interactiveAsset; o = o.parent) {
            interactiveAsset = interactiveAssets.find(function(asset) { return asset.object === o; }) || null;
        }
        if (interactiveAsset) {
            console.log('Asset interactif cliqué :', interactiveAsset);
            interactiveAsset.onClick();
        }
    }
}
initialize();

// Raccourcis de test : http://localhost:8080/?jeu=grippe-sou ou ?jeu=canon ouvre directement un jeu.
// Site de Tiroir : hors production seulement (config.raccourcis), sinon ils
// sauteraient la combinaison.
const jeuDemande = config.raccourcis ? new URLSearchParams(window.location.search).get('jeu') : null;
if (jeuDemande === 'grippe-sou') {
    hideInterstitial();
    startGrippeSou({ imagePath: `${basePath}grippe-sou.jpg` });
} else if (jeuDemande === 'canon') {
    hideInterstitial();
    startCanon({ onDone: ouvrirPorte });
} else if (jeuDemande === 'canon-chemin') {
    // Comme si le joueur venait de traverser la bonne combinaison.
    COMBINAISON.forEach(noterPassage);
    hideInterstitial();
    startCanon({ onDone: ouvrirPorte });
}
