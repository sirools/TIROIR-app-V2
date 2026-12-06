import * as THREE from 'three';
import TWEEN from '@tweenjs/tween.js';

// Site de Tiroir : la feuille de style est servie par la page (route protégée).
import { config } from './config.js';

import { InteractionManager } from './interactionManager.js';
import { SphereManager } from './sphereManager.js';
import { addStylizedPortals } from './PortalFunctions.js';
import { showInterstitial, hideInterstitial } from './interstitialComponent.js';
import { maybeStartGrippeSou, startGrippeSou } from './grippeSou.js';
import { maybeStartCanon, startCanon, isNewYearCelebrated, CANON_WORLD_INDEX } from './canonConfettis.js';
import { addPorteSortie } from './porteSortie.js';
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
const ouvrirPorte = function () {
    addPorteSortie(scene, interactiveAssets, sortie);
    if (typeof config.onPorte === 'function') config.onPorte();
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
let currentIndex = 0; // Initialisation de l'index du monde actuel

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
    if (typeof currentIndex === 'undefined') {
        console.error('currentIndex is undefined');
    } else {
        addStylizedPortals(scene, interactiveAssets, handlePortalClick, currentIndex);
    }
    return sphereManager;
}

let currentWorldIndex = 0; // Indice du monde actuel, à ajuster lors des transitions

function handlePortalClick(index) {
    console.log(`Portail ${index} cliqué. Téléportation...`);

    // Mettre à jour l'index du monde actuel
    currentIndex = index;

    // Transition vers la nouvelle sphère
    sphereManager.navigateToSphere(index, 1000); // Navigation avec un délai de 1000 ms

    // Deux mondes ont leur jeu, qui remplace l'interstitiel tant qu'il n'est pas terminé :
    // le Grippe-sou (monde du défi) et le canon à confettis du nouvel an (dernier monde).
    const gameStarted =
        maybeStartGrippeSou(currentIndex, { imagePath: `${basePath}grippe-sou.jpg` }) ||
        maybeStartCanon(currentIndex, { onDone: ouvrirPorte });
    if (!gameStarted) {
        showInterstitial(currentIndex);
    }

    // Appeler addStylizedPortals avec le bon index pour le monde actuel
    addStylizedPortals(scene, interactiveAssets, handlePortalClick, currentIndex);
    // Site de Tiroir : de retour dans le dernier monde, la porte y est toujours.
    if (currentIndex === CANON_WORLD_INDEX && isNewYearCelebrated()) {
        addPorteSortie(scene, interactiveAssets, sortie);
    }
}

// Lors de l'initialisation, tu peux afficher l'interstitiel du premier monde
showInterstitial(currentWorldIndex);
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
        const interactiveAsset = interactiveAssets.find(function(asset) {
            return asset.object === clickedObject;
        });
        if (interactiveAsset) {
            console.log('Asset interactif cliqué :', interactiveAsset);
            interactiveAsset.onClick();
        }
    }
}
initialize();

// Raccourcis de test : http://localhost:8080/?jeu=grippe-sou ou ?jeu=canon ouvre directement un jeu.
const jeuDemande = new URLSearchParams(window.location.search).get('jeu');
if (jeuDemande === 'grippe-sou') {
    hideInterstitial();
    startGrippeSou({ imagePath: `${basePath}grippe-sou.jpg` });
} else if (jeuDemande === 'canon') {
    hideInterstitial();
    startCanon({ onDone: ouvrirPorte });
}
