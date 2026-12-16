// Labyrinthe Torix 360° — © 2025–2026 Clément Ougier. Tous droits réservés (voir web/labyrinthe/LICENCE.md).
// jeuOverlay.js
// Petite boîte à outils commune aux jeux du labyrinthe (Grippe-sou, canon à confettis) :
// un panneau par-dessus la scène, un message, des boutons. Rien d'autre.

export function isJeuOpen() {
    return !!document.querySelector('.jeu-overlay');
}

export function openJeu(title, label) {
    const overlay = document.createElement('div');
    overlay.className = 'jeu-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', label || title);
    overlay.innerHTML =
        '<div class="jeu-panel">' +
            '<h2 class="jeu-title"></h2>' +
            '<div class="jeu-stage"></div>' +
            '<div class="jeu-gauges"></div>' +
            '<p class="jeu-message" aria-live="polite"></p>' +
            '<div class="jeu-actions"></div>' +
        '</div>';
    overlay.querySelector('.jeu-title').textContent = title;

    // Les clics dans le jeu ne doivent pas traverser jusqu'aux portails du labyrinthe.
    ['click', 'touchstart', 'mousemove', 'pointerdown', 'wheel'].forEach(function (type) {
        overlay.addEventListener(type, function (event) { event.stopPropagation(); });
    });
    document.body.appendChild(overlay);

    const actions = overlay.querySelector('.jeu-actions');
    return {
        overlay: overlay,
        stage: overlay.querySelector('.jeu-stage'),
        gauges: overlay.querySelector('.jeu-gauges'),
        setMessage: function (text) { overlay.querySelector('.jeu-message').textContent = text; },
        clearActions: function () { actions.textContent = ''; },
        addAction: function (label, hint, onClick, enabled) {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'jeu-action';
            b.disabled = enabled === false;
            const strong = document.createElement('strong');
            strong.textContent = label;
            b.appendChild(strong);
            if (hint) {
                const small = document.createElement('small');
                small.textContent = hint;
                b.appendChild(small);
            }
            b.addEventListener('click', onClick);
            actions.appendChild(b);
            return b;
        },
        focusFirst: function () {
            const first = actions.querySelector('button:not(:disabled)');
            if (first) first.focus();
        },
        close: function () { overlay.remove(); }
    };
}
