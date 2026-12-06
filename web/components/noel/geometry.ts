// Géométrie de la scène de Noël (/merci-noel), en deux cadrages :
// portrait (téléphones, 1080 × 1350, le cadre de l'export Lottie) et
// paysage (ordinateurs, 1600 × 900). Tout est calculé ici, sans hasard :
// le rendu du serveur et celui du navigateur sont identiques.

export type Tree = { x: number; base: number; h: number }
export type Layout = {
  w: number
  h: number
  /** Ligne d'horizon : sapins lointains, haut du champ enneigé. */
  horizon: number
  /**
   * Sapins comptés, du plus proche au plus lointain (ordre du comptage),
   * rangée par rangée, en serpentin : la traînée ne revient pas sur ses pas.
   * Aucun chiffre ne chevauche un autre sapin (test : merciNoel.test.ts).
   */
  trees: Tree[]
  /** Téléphone : centre, taille, inclinaison (degrés). */
  phone: { x: number; y: number; w: number; h: number; tilt: number }
}

export const PORTRAIT: Layout = {
  w: 1080,
  h: 1350,
  horizon: 760,
  trees: [
    { x: 600, base: 1225, h: 340 },
    { x: 250, base: 1165, h: 290 },
    { x: 90, base: 965, h: 175 },
    { x: 430, base: 930, h: 160 },
    { x: 760, base: 900, h: 140 },
    { x: 985, base: 845, h: 110 },
    { x: 515, base: 815, h: 90 },
    { x: 340, base: 805, h: 84 },
    { x: 140, base: 790, h: 76 },
  ],
  phone: { x: 880, y: 1115, w: 200, h: 380, tilt: -8 },
}

export const LANDSCAPE: Layout = {
  w: 1600,
  h: 900,
  horizon: 500,
  trees: [
    { x: 1010, base: 875, h: 300 },
    { x: 700, base: 855, h: 265 },
    { x: 400, base: 840, h: 235 },
    { x: 140, base: 805, h: 200 },
    { x: 265, base: 655, h: 128 },
    { x: 550, base: 650, h: 124 },
    { x: 850, base: 645, h: 120 },
    { x: 1170, base: 640, h: 116 },
    { x: 1090, base: 560, h: 74 },
    { x: 940, base: 555, h: 70 },
    { x: 625, base: 552, h: 68 },
    { x: 475, base: 548, h: 66 },
  ],
  phone: { x: 1365, y: 715, w: 170, h: 320, tilt: -10 },
}

/** Silhouette d'un sapin : trois étages et un tronc. */
export function treePath({ x, base, h }: Tree): string {
  const w = h * 0.62
  const trunkH = h * 0.08
  const top = base - h
  const tiers = [
    { y0: top, y1: top + h * 0.42, half: w * 0.3 },
    { y0: top + h * 0.2, y1: top + h * 0.68, half: w * 0.41 },
    { y0: top + h * 0.42, y1: base - trunkH, half: w * 0.5 },
  ]
  const r = (n: number) => Math.round(n * 10) / 10
  const parts = tiers.map(({ y0, y1, half }) =>
    `M${r(x)} ${r(y0)}L${r(x + half)} ${r(y1)}Q${r(x)} ${r(y1 + h * 0.035)} ${r(x - half)} ${r(y1)}Z`)
  const tw = w * 0.11
  parts.push(`M${r(x - tw)} ${r(base - trunkH - 2)}h${r(2 * tw)}v${r(trunkH + 2)}h${r(-2 * tw)}Z`)
  return parts.join('')
}

/** Neige posée sur les étages du sapin. */
export function treeSnowPath({ x, base, h }: Tree): string {
  const w = h * 0.62
  const top = base - h
  const r = (n: number) => Math.round(n * 10) / 10
  const caps = [
    { y: top, half: w * 0.3, d: h * 0.42 },
    { y: top + h * 0.2, half: w * 0.41, d: h * 0.48 },
    { y: top + h * 0.42, half: w * 0.5, d: h * 0.5 },
  ]
  return caps.map(({ y, half, d }) => {
    const k = 0.32
    const sx = half * k
    const sy = d * k
    return `M${r(x)} ${r(y)}L${r(x + sx)} ${r(y + sy)}Q${r(x + sx * 0.5)} ${r(y + sy * 0.8)} ${r(x)} ${r(y + sy * 1.02)}Q${r(x - sx * 0.5)} ${r(y + sy * 0.8)} ${r(x - sx)} ${r(y + sy)}Z`
  }).join('')
}

/** Guirlande : quelques points lumineux répartis sur le sapin. */
export function treeLights({ x, base, h }: Tree): { cx: number; cy: number; r: number }[] {
  const w = h * 0.62
  const top = base - h
  const spots = [
    [0.1, 0.34], [-0.12, 0.47], [0.18, 0.58], [-0.22, 0.66], [0.05, 0.74], [0.3, 0.82], [-0.32, 0.86], [-0.05, 0.9],
  ]
  return spots.map(([dx, dy]) => ({
    cx: Math.round((x + dx * w) * 10) / 10,
    cy: Math.round((top + dy * h) * 10) / 10,
    r: Math.max(2.2, h * 0.018),
  }))
}

/** Sapins lointains, sur l'horizon : une rangée irrégulière. */
export function farTrees(layout: Layout): Tree[] {
  const out: Tree[] = []
  let x = -20
  let i = 0
  while (x < layout.w + 40) {
    const h = 34 + ((i * 37) % 29) + ((i * 13) % 11)
    const drop = ((i * 23) % 17) - 4
    out.push({ x, base: layout.horizon + 12 + drop, h })
    x += 22 + ((i * 19) % 21)
    i++
  }
  return out
}

/** Haut de l'écran du téléphone, d'où part la traînée. */
export function phoneSpark(layout: Layout): { x: number; y: number } {
  const { x, y, h, tilt } = layout.phone
  const a = (tilt * Math.PI) / 180
  const dy = -h * 0.3
  return { x: Math.round(x - dy * Math.sin(a)), y: Math.round(y + dy * Math.cos(a)) }
}

/** Taille du chiffre porté par un sapin (unités du cadre). */
export function numberSize(tree: Tree): number {
  return Math.round(Math.max(44, tree.h * 0.24))
}

/** Point que la traînée touche sur chaque sapin : un peu au-dessus du milieu. */
export function treeTouch({ x, base, h }: Tree): { x: number; y: number } {
  return { x, y: Math.round(base - h * 0.62) }
}

/**
 * Tracé de la traînée : du téléphone, de sapin en sapin, du plus proche
 * au plus lointain (courbe de Catmull-Rom). Rend aussi la part du tracé
 * parcourue à l'arrivée sur chaque sapin (0 → 1), pour caler l'allumage
 * de chaque sapin sur le passage de la lumière.
 */
export function trail(layout: Layout): { d: string; at: number[] } {
  const pts = [phoneSpark(layout), ...layout.trees.map(treeTouch)]
  const r = (n: number) => Math.round(n * 10) / 10
  let d = `M${pts[0].x} ${pts[0].y}`
  const segLen: number[] = []
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]
    const p1 = pts[i]
    const p2 = pts[i + 1]
    const p3 = pts[Math.min(pts.length - 1, i + 2)]
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 }
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 }
    d += `C${r(c1.x)} ${r(c1.y)} ${r(c2.x)} ${r(c2.y)} ${p2.x} ${p2.y}`
    segLen.push(bezierLength(p1, c1, c2, p2))
  }
  const total = segLen.reduce((a, b) => a + b, 0)
  const at: number[] = []
  let acc = 0
  for (const l of segLen) {
    acc += l
    at.push(acc / total)
  }
  return { d, at }
}

type P = { x: number; y: number }
function bezierLength(p0: P, c1: P, c2: P, p1: P): number {
  let len = 0
  let prev = p0
  for (let i = 1; i <= 24; i++) {
    const t = i / 24
    const u = 1 - t
    const pt = {
      x: u * u * u * p0.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p1.x,
      y: u * u * u * p0.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p1.y,
    }
    len += Math.hypot(pt.x - prev.x, pt.y - prev.y)
    prev = pt
  }
  return len
}

/** Générateur pseudo-aléatoire à graine fixe (flocons, étoiles). */
export function seeded(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}
