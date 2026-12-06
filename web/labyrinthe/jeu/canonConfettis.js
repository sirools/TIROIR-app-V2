// Labyrinthe Torix 360° — © 2025–2026 Clément Ougier. Tous droits réservés (voir web/labyrinthe/LICENCE.md).
// canonConfettis.js
// Le soir du nouvel an, au bout du labyrinthe : San Boku garde le canon à confettis.
// Le joueur doit l'acheter, le fabriquer, le décorer, puis l'ouvrir pile à minuit.
//
// Jeu calme : l'horloge n'avance que quand le joueur agit. Ouvrir trop tôt ne coûte rien,
// on attend simplement le bon moment.

import { openJeu, isJeuOpen } from './jeuOverlay.js';
import { getPurse, spendFromPurse } from './grippeSou.js';

// ---------------------------------------------------------------------------
// Réglages (à ajuster librement)
// ---------------------------------------------------------------------------
export const CANON_WORLD_INDEX = 5;   // Dernier monde du labyrinthe
export const KEEPER_NAME = 'San Boku';
export const NEW_YEAR = 2979;         // L'année qui commence à minuit, dans la vie de Diane
export const CANON_PRICE = 3;         // En pièces, prises sur ce qui reste de la fortune du Grippe-sou
const START_MINUTE = 56;              // Il est 23 h 56 quand le joueur arrive

export const PALETTES = {
    bleu:      { label: 'Bleu',       colors: ['#1f6feb', '#5aa9ff', '#bfe0ff', '#ffffff'] },
    tournesol: { label: 'Tournesol',  colors: ['#f2c14e', '#ff9f1c', '#ffe9a8', '#ffffff'] },
    arcenciel: { label: 'Arc-en-ciel', colors: ['#ff5d73', '#f2c14e', '#4cc38a', '#5aa9ff', '#b388ff'] }
};

// Les étapes, dans l'ordre. Chacune fait avancer l'horloge d'une minute.
const STEPS = ['acheter', 'fabriquer', 'pimper', 'attendre'];

// ---------------------------------------------------------------------------
// Logique pure (sans DOM) — testable seule
// ---------------------------------------------------------------------------
export function createEvening(purse) {
    return {
        step: 0,                 // Index dans STEPS ; STEPS.length = il est minuit
        purse: purse || 0,
        paid: 0,
        palette: null,
        opened: false,
        message: KEEPER_NAME + ' t\'attend avec une caisse fermée. « Il est 23 h 56. Le canon à confettis s\'ouvre à minuit, pas avant, pas après. »'
    };
}

export function clockText(state) {
    const minute = START_MINUTE + Math.min(state.step, STEPS.length);
    return minute >= 60 ? '00 h 00' : '23 h ' + minute;
}

export function isMidnight(state) { return state.step >= STEPS.length; }
export function nextStep(state) { return isMidnight(state) ? null : STEPS[state.step]; }

export function doStep(state, choice) {
    const step = nextStep(state);
    if (!step || state.opened) return state;
    const next = { ...state, step: state.step + 1 };
    if (step === 'acheter') {
        if (state.purse >= CANON_PRICE) {
            next.paid = CANON_PRICE;
            next.purse = state.purse - CANON_PRICE;
            next.message = 'Tu paies ' + CANON_PRICE + ' pièces. ' + KEEPER_NAME + ' ouvre la caisse : un tube, un ressort, un sac de confettis.';
        } else {
            next.message = '« Ce soir, c\'est moi qui offre », dit ' + KEEPER_NAME + '. Il ouvre la caisse : un tube, un ressort, un sac de confettis.';
        }
    } else if (step === 'fabriquer') {
        next.message = 'Tu glisses le ressort dans le tube et tu visses le fond. Le canon tient debout.';
    } else if (step === 'pimper') {
        if (!PALETTES[choice]) return state;
        next.palette = choice;
        next.message = 'Tu remplis le canon de confettis : ' + PALETTES[choice].label.toLowerCase() + '. Il est prêt. Plus qu\'une minute.';
    } else {
        next.message = 'Minuit. Tout le monde retient son souffle.';
    }
    return next;
}

export function openCanon(state) {
    if (state.opened) return state;
    if (state.step < 3) {
        return { ...state, message: 'Le canon n\'est pas encore prêt. Il est ' + clockText(state) + ', tu as le temps.' };
    }
    if (!isMidnight(state)) {
        return { ...state, message: 'Pas encore. Il est ' + clockText(state) + '. On attend minuit ensemble.' };
    }
    return { ...state, opened: true, message: 'Bonne année ' + NEW_YEAR + ' ! Les confettis retombent sur tout le monde.' };
}

// ---------------------------------------------------------------------------
// Interface (DOM)
// ---------------------------------------------------------------------------
let celebrated = false;

export function isNewYearCelebrated() { return celebrated; }
// Site de Tiroir : au retour du joueur, le canon a déjà été ouvert (progression.js).
export function reprendreCanon() { celebrated = true; }

// À appeler quand le joueur entre dans un monde. Renvoie true si la soirée démarre.
export function maybeStartCanon(worldIndex, options) {
    if (worldIndex !== CANON_WORLD_INDEX || celebrated || isJeuOpen()) return false;
    startCanon(options);
    return true;
}

export function startCanon(options) {
    const opts = options || {};
    if (isJeuOpen()) return;
    let state = createEvening(getPurse());
    const jeu = openJeu('Le canon à confettis', 'Le canon à confettis de ' + KEEPER_NAME);

    jeu.stage.innerHTML =
        '<div class="canon-scene">' +
            '<div class="canon-clock" aria-label="Heure"></div>' +
            '<div class="canon-confettis" aria-hidden="true"></div>' +
            '<div class="canon-tube" aria-hidden="true"><span class="canon-mouth"></span></div>' +
        '</div>';
    jeu.gauges.innerHTML =
        '<div class="jeu-gauge"><span class="jeu-gauge-label">Ta fortune</span><span class="jeu-coins"></span></div>' +
        '<div class="jeu-gauge"><span class="jeu-gauge-label">Jusqu\'à minuit</span>' +
            '<span class="jeu-bar"><span class="jeu-bar-fill"></span></span></div>';

    const scene = jeu.stage.querySelector('.canon-scene');
    const confettis = jeu.stage.querySelector('.canon-confettis');

    function burst() {
        const colors = PALETTES[state.palette].colors;
        for (let i = 0; i < 60; i++) {
            const c = document.createElement('span');
            c.className = 'canon-confetti';
            c.style.backgroundColor = colors[i % colors.length];
            c.style.left = (4 + (i * 37) % 92) + '%';
            c.style.top = (6 + (i * 53) % 70) + '%';
            c.style.setProperty('--tilt', ((i * 47) % 360) + 'deg');
            c.style.animationDelay = ((i % 12) * 40) + 'ms';
            confettis.appendChild(c);
        }
    }

    function render() {
        scene.dataset.step = String(state.step);
        scene.dataset.opened = state.opened ? 'oui' : 'non';
        if (state.palette) scene.style.setProperty('--canon-color', PALETTES[state.palette].colors[0]);
        jeu.stage.querySelector('.canon-clock').textContent = clockText(state);
        jeu.gauges.querySelector('.jeu-coins').textContent = state.purse + (state.purse > 1 ? ' pièces' : ' pièce');
        jeu.gauges.querySelector('.jeu-bar-fill').style.width = Math.round(Math.min(state.step, STEPS.length) / STEPS.length * 100) + '%';
        jeu.setMessage(state.message);

        jeu.clearActions();
        const step = nextStep(state);
        if (state.opened) {
            jeu.addAction('Continuer', 'explorer le labyrinthe', function () {
                jeu.close();
                if (typeof opts.onDone === 'function') opts.onDone();
            });
        } else if (step === 'acheter') {
            const canPay = state.purse >= CANON_PRICE;
            jeu.addAction('Acheter le canon', canPay ? CANON_PRICE + ' pièces' : KEEPER_NAME + ' te l\'offre', function () { update(doStep(state)); });
        } else if (step === 'fabriquer') {
            jeu.addAction('Fabriquer le canon', 'le tube, le ressort, le fond', function () { update(doStep(state)); });
        } else if (step === 'pimper') {
            Object.keys(PALETTES).forEach(function (id) {
                jeu.addAction('Confettis ' + PALETTES[id].label.toLowerCase(), 'décorer le canon', function () { update(doStep(state, id)); });
            });
        } else if (step === 'attendre') {
            jeu.addAction('Attendre minuit', 'encore une minute', function () { update(doStep(state)); });
        }
        if (!state.opened && state.step >= 2) {
            jeu.addAction('Ouvrir le canon', isMidnight(state) ? 'c\'est le moment' : 'à minuit seulement', function () { update(openCanon(state)); });
        }
        jeu.focusFirst();
    }

    function update(next) {
        const justOpened = next.opened && !state.opened;
        const paid = next.paid - state.paid;
        state = next;
        if (paid > 0) spendFromPurse(paid);
        if (justOpened) {
            celebrated = true;
            burst();
        }
        render();
    }

    render();
}
