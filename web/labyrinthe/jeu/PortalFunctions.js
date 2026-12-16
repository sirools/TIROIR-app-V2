// Labyrinthe Torix 360° — © 2025–2026 Clément Ougier. Tous droits réservés (voir web/labyrinthe/LICENCE.md).
//PortalFunctions.js

import * as THREE from 'three';
import { getAvailablePortals } from './portalManager';
import { getRandomPositionOnSphere } from './helpers';
import { config } from './config.js';
import { creerFiole, survolerFiole, placeFiole } from './fioles.js';

// Fonction pour supprimer les anciens portails
function removePortals(scene) {
    if (scene && scene.children) {
        // Site de Tiroir (correctif) : parcourir une copie. Retirer pendant le
        // parcours sautait un portail sur deux, qui restait visible et cliquable.
        scene.children.slice().forEach(function (child) {
            if (child.name && child.name.startsWith('portal_')) {
                scene.remove(child); // Enlever les objets qui sont des portails
                console.log(`Portail ${child.name} retiré de la scène.`);
            }
        });
    } else {
        console.warn("La scène est mal définie, impossible de supprimer les portails.");
    }
}

// Fonction pour repositionner les portails sur la sphère
function repositionPortals(interactiveAssets) {
    interactiveAssets.forEach(function (asset) {
        // Site de Tiroir (correctif) : la porte dorée ne bouge pas. Déplacée
        // comme une fiole, son cadre et son battant partaient chacun de leur
        // côté, sans plus faire face au joueur : on ne la trouvait plus.
        if (asset.object.name && asset.object.name.startsWith('portal_sortie')) return;
        // Site de Tiroir : même place que les fioles (voir addStylizedPortals).
        const newPosition = placeFiole(440); // Obtenez une nouvelle position aléatoire sur la sphère
        asset.object.position.copy(newPosition); // Déplace le portail
        console.log(`Portail déplacé vers la nouvelle position : ${newPosition}`);
    });
}

function addStylizedPortals(scene, interactiveAssets, handlePortalClick, currentIndex) {
    if (!interactiveAssets) {
        console.error("interactiveAssets n'est pas défini.");
        return;
    }

    // Supprimer les anciens portails avant d'ajouter les nouveaux
    console.log("Avant de supprimer les portails, scène :", scene);
    removePortals(scene);
    // Site de Tiroir (correctif) : oublier aussi les portails retirés. Restés
    // dans la liste, invisibles mais touchables, ils téléportaient ailleurs
    // que vers les mondes prévus par la matrice des portails.
    interactiveAssets.length = 0;

    // Récupérer les portails disponibles pour le monde actuel
    const availablePortals = getAvailablePortals(currentIndex);
    console.log(`Portails disponibles pour le monde ${currentIndex}:`, availablePortals);
    const selectedPortals = [];

    // Sélectionner les portails de la matrice (en respectant l'ordre)
    // Si le monde a 3 portails associés, on les ajoute dans l'ordre
    availablePortals.forEach(function (portalIndex) {
        selectedPortals.push(portalIndex);
    });
    console.log(`Portails sélectionnés pour le monde ${currentIndex}:`, selectedPortals);

    // Définir les textures pour les portails
    const textures = [
        new THREE.TextureLoader().load(config.base + 'blue-texture.png'),
        new THREE.TextureLoader().load(config.base + 'green-texture.png'),
        new THREE.TextureLoader().load(config.base + 'yellow-texture.png'),
        new THREE.TextureLoader().load(config.base + 'pink-texture.png'),
        new THREE.TextureLoader().load(config.base + 'orange-texture.png'),
        new THREE.TextureLoader().load(config.base + 'purple-texture.png')
    ];

    // Création des portails sélectionnés
    selectedPortals.forEach(function (portalIndex, i) {
        console.log(`Portail ${portalIndex} sélectionné avec l'indice ${portalIndex}`);
        let selectedTexture = textures[portalIndex];
        if (!selectedTexture) {
            console.warn(`Texture pour le portail ${portalIndex} non trouvée, utilisation de la texture de secours.`);
            selectedTexture = textures[0]; // Fallback à la première texture
        }

        // Log de la texture utilisée
        console.log(`Création du portail ${portalIndex} avec la texture: ${selectedTexture.image ? selectedTexture.image.src : 'aucune'}`);
        // Site de Tiroir (décembre 2026) : une fiole lumineuse remplace la
        // boule d'origine ; sa texture reste sur le verre. Un peu en avant de
        // la paroi du monde (440 au lieu de 500), pour qu'elle y flotte entière.
        const portal = creerFiole(portalIndex, selectedTexture);
        portal.position.copy(placeFiole(440));
        portal.name = `portal_${portalIndex}`;
        scene.add(portal);

        portal.onHover = function (isHovered) {
            if (isHovered) document.body.style.cursor = 'pointer';
            survolerFiole(portal, isHovered);
        };

        portal.onClick = function () {
            handlePortalClick(portalIndex);
            repositionPortals(interactiveAssets);
        };

        interactiveAssets.push({
            object: portal,
            onHover: portal.onHover,
            onClick: portal.onClick
        });
        console.log(`Portail ${portalIndex} ajouté à la scène`);
    });
}

export { addStylizedPortals, removePortals };