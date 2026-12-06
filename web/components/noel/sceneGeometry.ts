// Géométrie de la scène de Noël (tiroir.app/merci-noel), sans DOM :
// position des sapins, trajet de la traînée dorée et minutage du déroulé.
// Deux cadrages : portrait (téléphone) et paysage (ordinateur).

export type Cadrage = 'portrait' | 'paysage'

export interface Sapin {
  /** Pied du sapin (centre du tronc), en unités du viewBox. */
  x: number
  base: number
  /** Hauteur, pointe comprise. */
  h: number
}

export interface Telephone {
  /** Centre de l'écran. */
  x: number
  y: number
  /** Largeur et hauteur du boîtier. */
  w: number
  h: number
  /** Inclinaison, en degrés. */
  tilt: number
}

export interface Cadre {
  width: number
  height: number
  horizon: number
  /** Sapins comptés, du plus proche au plus lointain (ordre de la traînée). */
  sapins: Sapin[]
  /** Silhouettes lointaines, jamais comptées. */
  lointains: Sapin[]
  telephone: Telephone
}

export const CADRES: Record<Cadrage, Cadre> = {
  portrait: {
    width: 900,
    height: 1240,
    horizon: 600,
    sapins: [
      { x: 170, base: 1010, h: 430 },
      { x: 750, base: 995, h: 410 },
      { x: 80, base: 830, h: 220 },
      { x: 640, base: 805, h: 200 },
      { x: 330, base: 760, h: 165 },
      { x: 860, base: 745, h: 150 },
      { x: 480, base: 700, h: 125 },
      { x: 230, base: 668, h: 108 },
      { x: 790, base: 655, h: 92 },
      { x: 565, base: 640, h: 80 },
    ],
    lointains: [
      { x: 40, base: 618, h: 70 }, { x: 140, base: 612, h: 58 }, { x: 290, base: 608, h: 62 },
      { x: 410, base: 604, h: 52 }, { x: 680, base: 606, h: 56 }, { x: 760, base: 610, h: 66 },
      { x: 870, base: 616, h: 60 },
    ],
    telephone: { x: 452, y: 1020, w: 190, h: 360, tilt: -6 },
  },
  paysage: {
    width: 1600,
    height: 960,
    horizon: 540,
    sapins: [
      { x: 300, base: 905, h: 600 },
      { x: 1300, base: 900, h: 580 },
      { x: 95, base: 770, h: 340 },
      { x: 1510, base: 760, h: 320 },
      { x: 560, base: 700, h: 210 },
      { x: 1040, base: 690, h: 200 },
      { x: 700, base: 630, h: 140 },
      { x: 1180, base: 625, h: 130 },
      { x: 455, base: 590, h: 105 },
      { x: 930, base: 585, h: 100 },
      { x: 820, base: 565, h: 80 },
      { x: 620, base: 560, h: 75 },
    ],
    lointains: [
      { x: 160, base: 554, h: 64 }, { x: 290, base: 548, h: 54 }, { x: 520, base: 546, h: 60 },
      { x: 660, base: 542, h: 48 }, { x: 1080, base: 544, h: 56 }, { x: 1290, base: 548, h: 62 },
      { x: 1440, base: 552, h: 58 }, { x: 1560, base: 556, h: 66 },
    ],
    telephone: { x: 812, y: 782, w: 165, h: 312, tilt: -6 },
  },
}

/** Pointe du sapin, où passe la traînée. */
export const pointe = (s: Sapin) => ({ x: s.x, y: s.base - s.h * 0.9 })

/** Haut de l'écran du téléphone, d'où part la lumière. */
export function sourceLumiere(t: Telephone) {
  const rad = (t.tilt * Math.PI) / 180
  const dy = -t.h * 0.36
  return { x: t.x - dy * Math.sin(rad), y: t.y + dy * Math.cos(rad) }
}

const r1 = (n: number) => Math.round(n * 10) / 10

/**
 * Trajet de la traînée : de l'écran, puis de pointe en pointe, en courbes
 * douces (Catmull-Rom → Bézier). Renvoie aussi, pour chaque sapin, la part
 * du trajet parcourue quand la lumière l'atteint (0 → 1), d'où l'heure à
 * laquelle il s'allume.
 */
export function trajet(c: Cadre): { d: string; parts: number[] } {
  const pts = [sourceLumiere(c.telephone), ...c.sapins.map(pointe)]
  // Un arc qui monte d'abord au-dessus de l'écran, comme une étincelle.
  const p = [pts[0], { x: pts[0].x + 10, y: pts[0].y - 120 }, ...pts.slice(1)]
  let d = `M${r1(p[0].x)} ${r1(p[0].y)}`
  for (let i = 0; i < p.length - 1; i++) {
    const p0 = p[Math.max(0, i - 1)]
    const p1 = p[i]
    const p2 = p[i + 1]
    const p3 = p[Math.min(p.length - 1, i + 2)]
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 }
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 }
    d += ` C${r1(c1.x)} ${r1(c1.y)} ${r1(c2.x)} ${r1(c2.y)} ${r1(p2.x)} ${r1(p2.y)}`
  }
  // Longueurs approchées par les cordes : assez juste pour caler l'allumage.
  const seg = p.slice(1).map((q, i) => Math.hypot(q.x - p[i].x, q.y - p[i].y))
  const total = seg.reduce((a, b) => a + b, 0)
  const parts: number[] = []
  let acc = 0
  seg.forEach((l, i) => {
    acc += l
    if (i >= 1) parts.push(acc / total) // i = 0 : l'arc au-dessus de l'écran
  })
  return { d, parts }
}

/** Minutage du déroulé, en secondes depuis l'arrivée sur la page. */
export const TEMPS = {
  /** 1. Le calme : rien ne bouge que la neige. */
  etincelle: 0.9,
  /** 2. L'étincelle : l'écran s'allume. */
  depart: 1.7,
  /** 3. Le comptage : durée de la traînée, du premier au dernier sapin. */
  comptage: 4.4,
  /** 4. Le merci : le titre, une fois le dernier sapin allumé. */
  merci: 6.3,
  /** 5. Le repos : scintillement léger, en boucle. */
  repos: 7.2,
} as const

/** Heure d'allumage de chaque sapin, en secondes. */
export const allumages = (parts: number[]) =>
  parts.map(f => Math.round((TEMPS.depart + f * TEMPS.comptage) * 100) / 100)

/** Petit générateur pseudo-aléatoire, stable entre serveur et navigateur. */
export function graine(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

export interface Flocon {
  left: number
  /** Hauteur de départ (%), pour la neige figée en mouvement réduit. */
  top: number
  size: number
  duree: number
  delai: number
  derive: number
  opacite: number
}

/** La neige : 30 flocons au plus (brief : 30 maximum sur téléphone). */
export function flocons(n = 30): Flocon[] {
  const rnd = graine(2512)
  return Array.from({ length: Math.min(n, 30) }, () => {
    const left = Math.round(rnd() * 1000) / 10
    const size = Math.round((2 + rnd() * 4) * 10) / 10
    const duree = Math.round((9 + rnd() * 9) * 10) / 10
    const delai = -Math.round(rnd() * duree * 10) / 10
    const derive = Math.round(rnd() * 40 - 20)
    const opacite = Math.round((0.45 + rnd() * 0.5) * 100) / 100
    // Un flocon parti depuis |delai| secondes est à cette hauteur.
    const top = Math.round((-delai / duree) * 100)
    return { left, top, size, duree, delai, derive, opacite }
  })
}
