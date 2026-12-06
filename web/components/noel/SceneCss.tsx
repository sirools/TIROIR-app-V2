import type { CSSProperties } from 'react'
import {
  farTrees, LANDSCAPE, numberSize, PORTRAIT, phoneSpark, seeded, trail, treeLights, treePath, treeSnowPath,
  type Layout,
} from './geometry'
import s from './noel.module.css'

/**
 * Scène de Noël en CSS et SVG (temps 1) : ciel, sapins lointains, champ
 * enneigé, sapins comptés, téléphone, traînée de lumière. Deux cadrages,
 * portrait et paysage ; le CSS n'en montre qu'un.
 *
 * Rendu, sans animation, l'état final : la forêt illuminée. Le déroulé
 * (écran qui s'allume, traînée, sapins comptés un à un) ne joue que quand
 * <html> porte la classe `noel-anim` (posée avant le premier affichage,
 * hors mouvement réduit, voir pages/merci-noel.tsx) : il n'utilise que
 * transform, opacity et stroke-dashoffset. Rien ne reste caché si le
 * script ne charge pas.
 */

// Déroulé, en secondes depuis l'ouverture de la page.
export const TIMING = {
  screenOn: 1.0,
  trailStart: 1.8,
  trailDuration: 3.4,
  /** Le titre apparaît quand le dernier sapin est allumé. */
  title: 5.5,
  /** Début de la boucle de repos (scintillement). */
  rest: 6.6,
} as const

type Vars = CSSProperties & Record<`--${string}`, string>

export default function SceneCss() {
  return (
    <div className={s.fg} aria-hidden="true">
      <SceneSvg layout={PORTRAIT} id="p" className={s.svgPortrait} />
      <SceneSvg layout={LANDSCAPE} id="l" className={s.svgLandscape} />
    </div>
  )
}

function SceneSvg({ layout, id, className }: { layout: Layout; id: string; className: string }) {
  const { w, h, horizon, trees, phone } = layout
  const path = trail(layout)
  const spark = phoneSpark(layout)
  const far = farTrees(layout)
  const rnd = seeded(id === 'p' ? 7 : 11)
  const stars = Array.from({ length: 22 }, () => ({
    cx: Math.round(rnd() * w),
    cy: Math.round(rnd() * (horizon - 140)),
    r: Math.round((1.2 + rnd() * 2.2) * 10) / 10,
    tw: Math.round(rnd() * 40) / 10,
  }))
  const g = (name: string) => `noel-${id}-${name}`
  const url = (name: string) => `url(#${g(name)})`

  return (
    <svg className={`${s.svg} ${className}`} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMidYMid meet" focusable="false">
      <defs>
        <linearGradient id={g('sky')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className={s.stopNuit} />
          <stop offset={(horizon / h).toFixed(3)} className={s.stopNuit2} />
        </linearGradient>
        <linearGradient id={g('ground')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className={s.stopNuit2} />
          <stop offset="1" className={s.stopNeige2} stopOpacity="0.62" />
        </linearGradient>
        <radialGradient id={g('glow')}>
          <stop offset="0" className={s.stopOr} stopOpacity="0.55" />
          <stop offset="0.45" className={s.stopOr} stopOpacity="0.16" />
          <stop offset="1" className={s.stopOr} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={g('lit')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className={s.stopOr} stopOpacity="0.95" />
          <stop offset="1" className={s.stopOr} stopOpacity="0.32" />
        </linearGradient>
        <linearGradient id={g('screen')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className={s.stopNeige} />
          <stop offset="0.45" className={s.stopOr} />
          <stop offset="1" className={s.stopNuit2} />
        </linearGradient>
      </defs>

      {/* Ciel et étoiles */}
      <rect width={w} height={h} fill={url('sky')} />
      <g className={s.stars}>
        {stars.map((st, i) => (
          <circle key={i} className={s.star} cx={st.cx} cy={st.cy} r={st.r} style={{ '--tw': `${st.tw}s` } as Vars} />
        ))}
      </g>

      {/* Premier plan : caché quand le Lottie prend le relais */}
      <g className={s.fgOnly}>
      {/* Sapins lointains, puis le champ enneigé */}
      <path className={s.far} d={far.map(treePath).join('')} />
      <path d={`M0 ${horizon}Q${w * 0.3} ${horizon - 22} ${w * 0.55} ${horizon + 6}T${w} ${horizon - 8}V${h}H0Z`} fill={url('ground')} />

      {/* Sapins comptés : silhouette, neige, puis la version allumée */}
      {[...trees].reverse().map((tree, ri) => {
        const i = trees.length - 1 - ri
        const lightAt = TIMING.trailStart + TIMING.trailDuration * path.at[i] - 0.08
        const vars = { '--d': `${lightAt.toFixed(2)}s`, '--tw': `${(TIMING.rest + (i % 5) * 0.37).toFixed(2)}s` } as Vars
        const top = tree.base - tree.h
        const fontSize = numberSize(tree)
        return (
          <g key={i}>
            <ellipse className={s.lit} style={vars} cx={tree.x} cy={tree.base - tree.h * 0.45} rx={tree.h * 0.75} ry={tree.h * 0.7} fill={url('glow')} />
            <path className={s.tree} d={treePath(tree)} />
            <path className={s.treeSnow} d={treeSnowPath(tree)} />
            <g className={s.lit} style={vars}>
              <path d={treePath(tree)} fill={url('lit')} />
              {treeLights(tree).map((l, k) => (
                <circle key={k} className={s.bulb} cx={l.cx} cy={l.cy} r={l.r} />
              ))}
              <path className={s.topStar} d={starPath(tree.x, top - tree.h * 0.02, Math.max(6, tree.h * 0.06))} />
            </g>
            <text className={s.num} style={vars} x={tree.x} y={top - tree.h * 0.1} fontSize={fontSize} textAnchor="middle">
              {i + 1}
            </text>
          </g>
        )
      })}

      {/* Traînée de lumière : halo, trait, tête */}
      <g className={s.trail}>
        <path className={s.trailGlow} d={path.d} pathLength={1} />
        <path className={s.trailLine} d={path.d} pathLength={1} />
        <path className={s.trailHead} d={path.d} pathLength={1} />
      </g>

      {/* Main et téléphone, au premier plan */}
      <ellipse className={s.spark} cx={spark.x} cy={spark.y} rx={phone.w * 0.9} ry={phone.w * 0.9} fill={url('glow')} />
      <g transform={`translate(${phone.x} ${phone.y}) rotate(${phone.tilt})`}>
        <Hand w={phone.w} h={phone.h} />
        <rect className={s.phoneBody} x={-phone.w / 2} y={-phone.h / 2} width={phone.w} height={phone.h} rx={phone.w * 0.14} />
        <rect className={s.phoneScreenOff} x={-phone.w / 2 + 9} y={-phone.h / 2 + 9} width={phone.w - 18} height={phone.h - 18} rx={phone.w * 0.1} />
        <g className={s.screen}>
          <rect x={-phone.w / 2 + 9} y={-phone.h / 2 + 9} width={phone.w - 18} height={phone.h - 18} rx={phone.w * 0.1} fill={url('screen')} />
          <Viewfinder w={phone.w} h={phone.h} />
        </g>
        <Fingers w={phone.w} h={phone.h} />
      </g>
      </g>
    </svg>
  )
}

/** Paume et manche, derrière le téléphone. */
function Hand({ w, h }: { w: number; h: number }) {
  return (
    <g className={s.hand}>
      <path d={`M${-w * 0.42} ${h * 0.34}L${-w * 0.5} ${h * 1.4}H${w * 0.66}L${w * 0.58} ${h * 0.34}Z`} className={s.sleeve} />
      <path d={`M${-w * 0.62} ${h * 0.12}C${-w * 0.66} ${h * 0.4} ${-w * 0.5} ${h * 0.5} ${-w * 0.2} ${h * 0.52}H${w * 0.3}C${w * 0.6} ${h * 0.5} ${w * 0.7} ${h * 0.3} ${w * 0.64} ${h * 0.02}Z`} />
    </g>
  )
}

/** Pouce (bord gauche) et doigts (bord droit), devant le téléphone. */
function Fingers({ w, h }: { w: number; h: number }) {
  const fh = h * 0.085
  return (
    <g className={s.hand}>
      <rect x={-w * 0.68} y={h * 0.02} width={w * 0.3} height={fh * 1.15} rx={fh * 0.57} transform={`rotate(-24 ${-w * 0.53} ${h * 0.06})`} />
      {[-0.02, 0.1, 0.22].map((y, k) => (
        <rect key={k} x={w * 0.36} y={h * y} width={w * 0.3} height={fh} rx={fh / 2} />
      ))}
    </g>
  )
}

/** Viseur de l'appareil photo, sur l'écran allumé. */
function Viewfinder({ w, h }: { w: number; h: number }) {
  const x0 = -w * 0.3
  const y0 = -h * 0.28
  const x1 = w * 0.3
  const y1 = h * 0.02
  const c = w * 0.1
  return (
    <path
      className={s.viewfinder}
      d={`M${x0} ${y0 + c}V${y0}H${x0 + c}M${x1 - c} ${y0}H${x1}V${y0 + c}M${x1} ${y1 - c}V${y1}H${x1 - c}M${x0 + c} ${y1}H${x0}V${y1 - c}`}
    />
  )
}

function starPath(cx: number, cy: number, r: number): string {
  const pts: string[] = []
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / 5
    const rr = k % 2 ? r * 0.45 : r
    pts.push(`${(cx + rr * Math.cos(a)).toFixed(1)} ${(cy + rr * Math.sin(a)).toFixed(1)}`)
  }
  return `M${pts.join('L')}Z`
}
