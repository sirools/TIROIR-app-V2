// Dessins du flyer V2 (SVG), au trait « feutre » : lignes un peu tordues,
// aplats d'une seule couleur d'accent, encre presque noire.
// Partagé par build.mjs (HTML → PDF) et par l'export vers Figma.
//
// ACCENT est un repère : chaque dessin est écrit avec cette couleur, puis
// remplacée par l'accent du flyer (ou liée à une variable dans Figma).

export const ACCENT = '#FF00FF'
export const ENCRE = '#121212'
export const FOND = '#FFFFFF'

// Hasard reproductible : le même trait à chaque génération.
function hasard(graine) {
  let a = graine >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const r1 = n => Math.round(n * 10) / 10

function crayon(graine) {
  const h = hasard(graine)
  const j = (amp) => (h() - 0.5) * 2 * amp * 1.7
  // Ligne légèrement courbe, qui dépasse un peu à ses deux bouts.
  const ligne = (x1, y1, x2, y2, tremble = 1) => {
    const dx = x2 - x1, dy = y2 - y1
    const len = Math.hypot(dx, dy) || 1
    const ux = dx / len, uy = dy / len
    const deb = j(0.8) * tremble, fin = j(0.8) * tremble
    const ax = x1 - ux * deb, ay = y1 - uy * deb
    const bx = x2 + ux * fin, by = y2 + uy * fin
    const bosse = j(len * 0.025 + 0.4) * tremble
    const cx = (ax + bx) / 2 - uy * bosse, cy = (ay + by) / 2 + ux * bosse
    return `M${r1(ax)} ${r1(ay)}Q${r1(cx)} ${r1(cy)} ${r1(bx)} ${r1(by)}`
  }
  // Rectangle dessiné en quatre traits.
  const cadre = (x, y, w, h2, tremble = 1) =>
    ligne(x, y, x + w, y, tremble) + ligne(x + w, y, x + w, y + h2, tremble) +
    ligne(x + w, y + h2, x, y + h2, tremble) + ligne(x, y + h2, x, y, tremble)
  // Contour fermé (pour un aplat), un peu irrégulier.
  const aplat = (x, y, w, h2, tremble = 1) => {
    const p = [[x, y], [x + w, y], [x + w, y + h2], [x, y + h2]].map(([a, b]) => [a + j(0.7) * tremble, b + j(0.7) * tremble])
    return `M${p.map(([a, b]) => `${r1(a)} ${r1(b)}`).join('L')}Z`
  }
  return { ligne, cadre, aplat, j }
}

const trait = (d, ep = 2.4) =>
  `<path d="${d}" fill="none" stroke="${ENCRE}" stroke-width="${ep}" stroke-linecap="round" stroke-linejoin="round"/>`
const rempli = (d, couleur) => `<path d="${d}" fill="${couleur}"/>`

// L'ampli de guitare : le même objet du début à la fin.
export function ampli(x, y, w, h, graine = 7, ep = 2.4) {
  const c = crayon(graine)
  const haut = h * 0.24
  const gx = x + w * 0.1, gy = y + haut + h * 0.08, gw = w * 0.8, gh = h - haut - h * 0.18
  let s = ''
  s += rempli(c.aplat(x, y, w, h), FOND)
  s += rempli(c.aplat(gx, gy, gw, gh, 0.6), ACCENT)
  // grille du haut-parleur
  let hachures = ''
  for (let i = 1; i < 6; i++) {
    const xx = gx + (gw * i) / 6
    hachures += c.ligne(xx, gy + 1.5, xx, gy + gh - 1.5, 0.4)
  }
  s += trait(hachures, ep * 0.45)
  s += trait(c.cadre(gx, gy, gw, gh, 0.6), ep * 0.8)
  // poignée
  s += trait(`M${r1(x + w * 0.32)} ${r1(y)}Q${r1(x + w * 0.34)} ${r1(y - h * 0.16)} ${r1(x + w * 0.5)} ${r1(y - h * 0.16)}T${r1(x + w * 0.68)} ${r1(y)}`, ep)
  // corps
  s += trait(c.cadre(x, y, w, h), ep)
  // boutons
  for (let i = 0; i < 4; i++) {
    const bx = x + w * (0.16 + i * 0.13), by = y + haut * 0.55
    s += `<circle cx="${r1(bx)}" cy="${r1(by)}" r="${r1(Math.max(1.2, h * 0.045))}" fill="${ENCRE}"/>`
  }
  s += `<circle cx="${r1(x + w * 0.84)}" cy="${r1(y + haut * 0.55)}" r="${r1(Math.max(1.4, h * 0.055))}" fill="${ACCENT}" stroke="${ENCRE}" stroke-width="${ep * 0.5}"/>`
  s += trait(c.ligne(x + 2, y + haut, x + w - 2, y + haut, 0.5), ep * 0.7)
  // pieds
  s += trait(c.ligne(x + w * 0.12, y + h, x + w * 0.12, y + h + h * 0.07) + c.ligne(x + w * 0.88, y + h, x + w * 0.88, y + h + h * 0.07), ep)
  return s
}

const svg = (vb, corps, label) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" role="img" aria-label="${label}">${corps}</svg>`

// 1 · Photographie : un téléphone qui cadre l'ampli.
export function etapePhoto() {
  const c = crayon(11)
  let s = ''
  // l'ampli, posé derrière
  s += ampli(62, 46, 46, 36, 3)
  // le téléphone, un peu penché
  let tel = ''
  tel += rempli(c.aplat(10, 8, 46, 82), FOND)
  tel += trait(c.cadre(10, 8, 46, 82), 2.6)
  tel += trait(c.cadre(15, 16, 36, 58, 0.6), 1.6)
  tel += `<circle cx="33" cy="82" r="3.6" fill="${ACCENT}" stroke="${ENCRE}" stroke-width="1.6"/>`
  tel += trait(c.ligne(28, 12, 38, 12, 0.3), 1.6)
  // l'ampli à l'écran
  tel += ampli(20, 38, 26, 20, 3, 1.6)
  // coins de visée
  tel += trait('M18 24v-4h4M48 24v-4h-4M18 66v4h4M48 66v4h-4', 1.6)
  s += `<g transform="rotate(-8 33 49)">${tel}</g>`
  // éclair du flash
  s += trait(c.ligne(58, 14, 64, 8) + c.ligne(61, 22, 70, 20) + c.ligne(54, 8, 55, 1), 2)
  return svg('0 0 120 100', s, 'Un téléphone prend l’ampli en photo')
}

// 2 · Range-le : l'ampli qui entre dans un tiroir.
export function etapeRange() {
  const c = crayon(23)
  let s = ''
  // le meuble
  s += rempli(c.aplat(14, 56, 92, 40), FOND)
  s += trait(c.cadre(14, 56, 92, 40), 2.4)
  // l'intérieur du tiroir ouvert
  s += rempli(c.aplat(22, 50, 76, 10, 0.5), ENCRE)
  // l'ampli qui descend dedans
  s += ampli(40, 24, 40, 32, 5)
  // la façade du tiroir, devant l'ampli
  s += rempli(c.aplat(18, 58, 84, 18, 0.6), ACCENT)
  s += trait(c.cadre(18, 58, 84, 18, 0.6), 2.4)
  s += trait(c.ligne(50, 67, 70, 67, 0.3), 3.2)
  // tiroir du dessous, fermé
  s += trait(c.cadre(18, 80, 84, 12, 0.6), 1.8)
  s += trait(c.ligne(54, 86, 66, 86, 0.3), 2.6)
  // flèche de mouvement
  s += trait('M22 10q-6 14 4 26M26 36l-6-1M26 36l1-6', 2.2)
  s += trait('M98 10q6 14-4 26M94 36l6-1M94 36l-1-6', 2.2)
  return svg('0 0 120 100', s, 'L’ampli entre dans un tiroir')
}

// 3 · Retrouve-le : l'ampli retrouvé, sous la loupe, avec une coche.
export function etapeRetrouve() {
  const c = crayon(31)
  let s = ''
  s += ampli(18, 40, 50, 40, 7)
  // la loupe
  s += `<circle cx="78" cy="42" r="17" fill="${FOND}"/>`
  s += trait(`M95 42a17 17 0 1 1-34 0a17 17 0 1 1 34 0`, 2.6)
  s += trait('M70 34q4-5 10-5', 1.6)
  s += trait(c.ligne(90, 55, 104, 70, 0.4), 5.5)
  // la coche
  s += `<circle cx="24" cy="20" r="12" fill="${ACCENT}" stroke="${ENCRE}" stroke-width="2.4"/>`
  s += trait('M18 20l4.5 5 8-10', 3)
  // petites étincelles
  s += trait(c.ligne(44, 10, 44, 18) + c.ligne(40, 14, 48, 14) + c.ligne(104, 18, 110, 12), 1.8)
  return svg('0 0 120 100', s, 'L’ampli retrouvé, sous la loupe')
}

// Vignette de la fiche d'exemple.
export function vignette() {
  return svg('0 0 60 56', ampli(8, 16, 44, 32, 13, 2), 'Photo de l’ampli')
}

// La mascotte : le personnage-tiroir des carnets de Clément, quatre émotions.
export const EMOTIONS = ['joie', 'clin', 'surprise', 'dodo']

export function mascotte(emotion) {
  const corps = `
<g fill="none" stroke="${ENCRE}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">
<path d="M122 74 L138 34 H182 L198 74Z" fill="${FOND}"/>
<path d="M136 34 a24 22 0 0 1 48 0Z" fill="${ENCRE}"/>
<circle cx="160" cy="54" r="9" fill="${ACCENT}"/>
<path d="M80 96 q-22 -4 -20 18 q2 14 16 10 M240 96 q22 -4 20 18 q-2 14 -16 10"/>
<path d="M78 76 Q76 136 78 198 Q160 201 242 197 Q245 136 243 74 Q160 71 78 76Z" fill="${FOND}"/>
<path d="M76 74 q-6 -16 -18 -12 M244 74 q6 -16 18 -12"/>
<path d="M84 180 Q160 183 236 179"/>
<path d="M146 189 h28" stroke-width="5"/>
</g>`
  const visages = {
    joie: `<g fill="none" stroke="${ENCRE}" stroke-width="4" stroke-linecap="round">
<circle cx="124" cy="118" r="8" fill="${ENCRE}"/><circle cx="196" cy="118" r="8" fill="${ENCRE}"/>
<path d="M112 106 l-5 -7 M122 103 l-1 -8 M132 105 l4 -7 M184 105 l-4 -7 M194 103 l1 -8 M204 106 l5 -7"/>
<path d="M120 140 q40 34 80 0Z" fill="${ACCENT}"/></g>`,
    clin: `<g fill="none" stroke="${ENCRE}" stroke-width="4" stroke-linecap="round">
<circle cx="124" cy="118" r="8" fill="${ENCRE}"/><path d="M112 106 l-5 -7 M122 103 l-1 -8 M132 105 l4 -7"/>
<path d="M184 120 q12 -12 24 0"/>
<path d="M120 146 q46 30 80 -8"/><path d="M152 158 q8 20 24 6Z" fill="${ACCENT}"/></g>`,
    surprise: `<g fill="none" stroke="${ENCRE}" stroke-width="4" stroke-linecap="round">
<circle cx="124" cy="116" r="13" fill="${FOND}"/><circle cx="196" cy="116" r="13" fill="${FOND}"/>
<circle cx="124" cy="116" r="5" fill="${ENCRE}"/><circle cx="196" cy="116" r="5" fill="${ENCRE}"/>
<path d="M108 94 q16 -10 30 -2 M182 92 q14 -8 30 2"/>
<ellipse cx="160" cy="154" rx="14" ry="16" fill="${ACCENT}"/></g>`,
    dodo: `<g fill="none" stroke="${ENCRE}" stroke-width="4" stroke-linecap="round">
<path d="M112 116 q12 12 24 0 M184 116 q12 12 24 0"/>
<path d="M146 152 q14 8 28 0"/>
<path d="M268 30 a20 20 0 1 0 22 26 a16 16 0 0 1 -22 -26Z" fill="${ACCENT}"/>
<path d="M266 84 h14 l-14 16 h14 M290 108 h9 l-9 10 h9" stroke-width="3"/></g>`,
  }
  const noms = { joie: 'joyeux', clin: 'qui fait un clin d’œil', surprise: 'surpris', dodo: 'qui dort' }
  return svg('40 20 270 190', corps + visages[emotion], `Le personnage Tiroir, ${noms[emotion]}`)
}

export const accentuer = (svgTexte, couleur) => svgTexte.split(ACCENT).join(couleur)
