// Labyrinthe Torix 360° — © 2025–2026 Clément Ougier. Tous droits réservés (voir web/labyrinthe/LICENCE.md).
// grippeSou.js
// Rencontre avec le Grippe-sou : il dort sur sa fortune.
// Le joueur lui prend des pièces pendant qu'il dort, puis s'en sert pour le rendormir.
//
// Jeu pacifique : personne ne frappe personne, et on ne peut pas perdre.
// Tour par tour, sans chronomètre. Le Grippe-sou grogne quand on se sert dans son tas :
// il prévient toujours une fois avant de reprendre deux pièces.

import { openJeu, isJeuOpen } from './jeuOverlay.js';

// ---------------------------------------------------------------------------
// Réglages (à ajuster librement)
// ---------------------------------------------------------------------------
export const GRIPPE_SOU_WORLD_INDEX = 3; // Monde où il attend (« Attention, un défi vous attend. »)

export const RULES = {
    sleepDepth: 10,   // Nombre de pièces qu'on peut prendre avant qu'il se réveille
    sleepGoal: 10,    // Sommeil à lui rendre pour qu'il se rendorme
    grumble: 2,       // Pièces qu'il reprend quand il a grogné
    actions: {
        ramasser: { cost: 0, gain: 2, sleep: 0, label: 'Ramasser des pièces', hint: '+2 pièces · il grogne' },
        rendre:   { cost: 1, gain: 0, sleep: 1, label: 'Rendre une pièce', hint: '1 pièce · +1 sommeil' },
        pluie:    { cost: 4, gain: 0, sleep: 5, label: 'Pluie de pièces', hint: '4 pièces · +5 sommeil' },
        pizza:    { cost: 2, gain: 0, sleep: 2, label: 'Offrir une pizza', hint: '2 pièces · +2 sommeil' }
    }
};

// ---------------------------------------------------------------------------
// Logique pure (sans DOM) — testable seule
// ---------------------------------------------------------------------------
export function createGame() {
    return {
        phase: 'sommeil',          // 'sommeil' → 'reveil' → 'gagne'
        coins: 0,                  // La fortune prise au Grippe-sou
        sleep: RULES.sleepDepth,   // Son sommeil : il baisse quand on prend, il remonte quand on rend
        mood: 'dort',              // 'dort' | 'calme' | 'grognon'
        message: 'Le Grippe-sou dort sur sa fortune. Prends-lui des pièces, doucement.'
    };
}

// Temps 1 : prendre une pièce pendant qu'il dort.
export function takeCoin(state) {
    if (state.phase !== 'sommeil') return state;
    const next = { ...state, coins: state.coins + 1, sleep: state.sleep - 1 };
    if (next.sleep <= 0) {
        return wakeUp(next, 'Cling ! Le Grippe-sou se réveille. « Zehn », dit-il. Rends-lui sa fortune pour le rendormir.');
    }
    next.message = next.sleep <= 3
        ? 'Il bouge un peu… encore ' + next.sleep + (next.sleep > 1 ? ' pièces' : ' pièce') + ' et il se réveille.'
        : 'Une pièce de plus. Il dort toujours.';
    return next;
}

// Temps 1 : le joueur peut aussi choisir de le réveiller lui-même.
export function wakeUp(state, message) {
    if (state.phase !== 'sommeil') return state;
    return {
        ...state,
        phase: 'reveil',
        sleep: 0,
        mood: 'calme',
        message: message || 'Tu réveilles le Grippe-sou. Rends-lui sa fortune pour le rendormir.'
    };
}

export function canPlay(state, actionId) {
    const action = RULES.actions[actionId];
    return state.phase === 'reveil' && !!action && state.coins >= action.cost;
}

// Temps 2 : un tour = l'action du joueur, puis l'humeur du Grippe-sou.
export function playTurn(state, actionId) {
    if (!canPlay(state, actionId)) return state;
    const action = RULES.actions[actionId];
    const next = {
        ...state,
        coins: state.coins - action.cost + action.gain,
        sleep: Math.min(RULES.sleepGoal, state.sleep + action.sleep)
    };

    let told;
    if (actionId === 'ramasser') told = 'Tu ramasses deux pièces.';
    else if (actionId === 'rendre') told = 'Tu lui rends une pièce. Il l\'écoute tomber sur le tas.';
    else if (actionId === 'pluie') told = 'Une pluie de pièces retombe sur son tas. Il adore ce bruit.';
    else told = 'Tu lui offres une part de pizza. Il la mange tranquillement.';

    if (next.sleep >= RULES.sleepGoal) {
        next.phase = 'gagne';
        next.mood = 'dort';
        next.message = '« Stimmt », dit le Grippe-sou. Il rabat son chapeau et se rendort. Il n\'a rien perdu, et tu peux passer.';
        return next;
    }

    // Son humeur : il grogne quand on se sert, il se calme quand on lui rend.
    // Il prévient toujours avant de reprendre des pièces.
    if (actionId !== 'ramasser') {
        next.mood = 'calme';
    } else if (state.mood === 'grognon') {
        const taken = Math.min(RULES.grumble, next.coins);
        next.coins -= taken;
        next.mood = 'calme';
        told += ' Il reprend ' + taken + (taken > 1 ? ' pièces' : ' pièce') + ' dans ta main, puis se calme.';
    } else {
        next.mood = 'grognon';
        told += ' Il grogne : si tu te sers encore tout de suite, il reprendra ' + RULES.grumble + ' pièces.';
    }
    next.message = told;
    return next;
}

// ---------------------------------------------------------------------------
// Bourse du joueur : les pièces qui lui restent après la rencontre
// ---------------------------------------------------------------------------
let asleepAgain = false;
let purse = 0;

export function isGrippeSouAsleep() { return asleepAgain; }
// Site de Tiroir : au retour du joueur, le Grippe-sou dort déjà et la bourse est celle qu'il avait (progression.js).
export function reprendreGrippeSou(bourse) { asleepAgain = true; purse = bourse; }
export function getPurse() { return purse; }
export function spendFromPurse(amount) {
    const spent = Math.min(amount, purse);
    purse -= spent;
    return spent;
}

// ---------------------------------------------------------------------------
// Interface (DOM)
// ---------------------------------------------------------------------------

// À appeler quand le joueur entre dans un monde. Renvoie true si la rencontre démarre.
export function maybeStartGrippeSou(worldIndex, options) {
    if (worldIndex !== GRIPPE_SOU_WORLD_INDEX || asleepAgain || isJeuOpen()) return false;
    startGrippeSou(options);
    return true;
}

export function startGrippeSou(options) {
    const opts = options || {};
    if (isJeuOpen()) return;
    let state = createGame();
    const jeu = openJeu('Le Grippe-sou', 'Rencontre avec le Grippe-sou');

    jeu.stage.innerHTML =
        '<button type="button" class="jeu-creature" aria-label="Prendre une pièce dans sa fortune">' +
            '<img class="jeu-image" alt="Le Grippe-sou, endormi sur un tas de pièces" draggable="false">' +
            '<span class="jeu-mood" aria-hidden="true"></span>' +
        '</button>';
    jeu.gauges.innerHTML =
        '<div class="jeu-gauge"><span class="jeu-gauge-label">Ta fortune</span><span class="jeu-coins"></span></div>' +
        '<div class="jeu-gauge"><span class="jeu-gauge-label">Son sommeil</span>' +
            '<span class="jeu-bar"><span class="jeu-bar-fill"></span></span></div>';

    const creature = jeu.stage.querySelector('.jeu-creature');
    jeu.stage.querySelector('.jeu-image').src = opts.imagePath || './assets/images/grippe-sou.jpg';

    function render() {
        jeu.overlay.dataset.mood = state.mood;
        jeu.gauges.querySelector('.jeu-coins').textContent = state.coins + (state.coins > 1 ? ' pièces' : ' pièce');
        const ratio = state.sleep / (state.phase === 'sommeil' ? RULES.sleepDepth : RULES.sleepGoal);
        jeu.gauges.querySelector('.jeu-bar-fill').style.width = Math.round(ratio * 100) + '%';
        jeu.stage.querySelector('.jeu-mood').textContent =
            state.mood === 'dort' ? 'z Z' : (state.mood === 'grognon' ? 'grr' : '');
        jeu.setMessage(state.message);
        creature.disabled = state.phase !== 'sommeil';

        jeu.clearActions();
        if (state.phase === 'sommeil') {
            jeu.addAction('Prendre une pièce', 'ou touche son tas de pièces', function () { update(takeCoin(state)); });
            jeu.addAction('Le réveiller', 'commencer à lui rendre', function () { update(wakeUp(state)); }, state.coins > 0);
        } else if (state.phase === 'reveil') {
            Object.keys(RULES.actions).forEach(function (id) {
                const a = RULES.actions[id];
                jeu.addAction(a.label, a.hint, function () { update(playTurn(state, id)); }, canPlay(state, id));
            });
        } else {
            const kept = state.coins;
            jeu.addAction('Continuer', kept > 0 ? 'tu gardes ' + kept + (kept > 1 ? ' pièces' : ' pièce') : 'explorer le labyrinthe', function () {
                jeu.close();
                if (typeof opts.onWin === 'function') opts.onWin();
            });
        }
        jeu.focusFirst();
    }

    function update(next) {
        state = next;
        if (state.phase === 'gagne') {
            asleepAgain = true;
            purse = state.coins;
        }
        render();
    }

    creature.addEventListener('click', function () { update(takeCoin(state)); });
    render();
}
