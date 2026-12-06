import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { allumages, CADRES, flocons, pointe, sourceLumiere, TEMPS, trajet, type Cadrage, type Sapin } from './sceneGeometry'
import s from './sceneNoel.module.css'

/** Export After Effects (Bodymovin) déposé par Clément : public/lottie/merci-noel.json. */
export const LOTTIE_PATH = '/lottie/merci-noel.json'

type Mode =
  | 'css' //       scène CSS + SVG, jouée une fois puis au repos
  | 'fixe' //      état final sans mouvement (Lottie prévu mais pas encore lancé, ou repli)
  | 'attente' //   le Lottie se charge : le décor et la neige seulement
  | 'lottie' //    le Lottie joue les étapes 2 à 4

interface Props {
  /** Vrai quand public/lottie/merci-noel.json existe (vu par le serveur). */
  lottie: boolean
  /** Sur-titre, titre et sous-titre : du HTML, net et lisible par tous. */
  titre: ReactNode
  /** Description textuelle de la scène (lecteurs d'écran). */
  description: string
  rejouer: string
  onRejouer?: () => void
}

const css = (vars: Record<string, string | number>) => vars as CSSProperties

/**
 * La scène de Noël : une pépinière sous la neige, à l'heure bleue ; un
 * téléphone s'allume et sa lumière dorée compte les sapins un à un.
 *
 * Temps 1 (toujours là) : calques SVG animés en CSS, transform et opacity
 * seulement (la traînée : stroke-dashoffset). L'état sans animation est
 * l'état final : sans script, en mouvement réduit ou si une animation ne
 * part pas, la forêt illuminée et le titre sont visibles.
 *
 * Temps 2 : si public/lottie/merci-noel.json existe, le Lottie remplace
 * les étapes 2 à 4 (téléphone, traînée, sapins) ; le ciel, la neige et le
 * titre restent en HTML et CSS. lottie-web (version légère) n'est chargé
 * qu'après le premier affichage.
 */
export default function SceneNoel({ lottie, titre, description, rejouer, onRejouer }: Props) {
  // Le serveur rend l'état final quand un Lottie est prévu : rien ne reste
  // caché si le script ne vient pas.
  const [mode, setMode] = useState<Mode>(lottie ? 'fixe' : 'css')
  const [run, setRun] = useState(0)
  const [merci, setMerci] = useState(true)
  const box = useRef<HTMLDivElement>(null)
  const anim = useRef<{ goToAndPlay: (v: number, f: boolean) => void; destroy: () => void } | null>(null)

  useEffect(() => {
    if (!lottie) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let cancelled = false
    setMode('attente')
    setMerci(false)
    // Repli : si le Lottie ne joue pas vite, la scène CSS prend le relais.
    const fallback = window.setTimeout(() => {
      if (cancelled) return
      cancelled = true
      anim.current?.destroy()
      setMode('css')
      setMerci(true)
      setRun(r => r + 1)
    }, 6000)
    const start = async () => {
      try {
        const [{ default: lottieWeb }, data] = await Promise.all([
          import('lottie-web/build/player/lottie_light'),
          fetch(LOTTIE_PATH).then(r => {
            if (!r.ok) throw new Error(String(r.status))
            return r.json()
          }),
        ])
        if (cancelled || !box.current) return
        const a = lottieWeb.loadAnimation({
          container: box.current,
          renderer: 'svg',
          loop: false,
          autoplay: false,
          animationData: data,
          rendererSettings: { preserveAspectRatio: 'xMidYMax meet' },
        })
        anim.current = a
        a.addEventListener('DOMLoaded', () => {
          if (cancelled) return
          window.clearTimeout(fallback)
          setMode('lottie')
          a.goToAndPlay(0, true)
        })
        a.addEventListener('complete', () => setMerci(true))
      } catch {
        // Fichier absent ou illisible : le repli ci-dessus s'en charge.
      }
    }
    // Après le premier affichage.
    if (document.readyState === 'complete') void start()
    else window.addEventListener('load', () => void start(), { once: true })
    return () => {
      cancelled = true
      window.clearTimeout(fallback)
      anim.current?.destroy()
      anim.current = null
    }
  }, [lottie])

  const replay = () => {
    onRejouer?.()
    if (mode === 'lottie' && anim.current) {
      setMerci(false)
      anim.current.goToAndPlay(0, true)
      return
    }
    setMode('css')
    setMerci(true)
    setRun(r => r + 1)
  }

  const nuage = flocons(30)

  return (
    <section className={s.scene} data-mode={mode} data-merci={merci ? '' : undefined} aria-labelledby="merci-noel-titre">
      <div key={run} className={s.stage}>
        <div className={s.visuel} role="img" aria-label={description}>
          <Paysage cadrage="portrait" className={s.portrait} />
          <Paysage cadrage="paysage" className={s.paysage} />
          {lottie && <div ref={box} className={s.lottie} aria-hidden="true" />}
          <div className={s.neige} aria-hidden="true">
            {nuage.map((f, i) => (
              <span
                key={i}
                className={s.flocon}
                style={css({
                  left: `${f.left}%`,
                  '--y': `${f.top}%`,
                  width: `${f.size}px`,
                  height: `${f.size}px`,
                  opacity: f.opacite,
                  '--duree': `${f.duree}s`,
                  '--delai': `${f.delai}s`,
                  '--derive': `${f.derive}px`,
                })}
              />
            ))}
          </div>
        </div>
        <div className={s.titre}>{titre}</div>
      </div>
      <button
        type="button"
        className={s.rejouer}
        onClick={replay}
        disabled={mode === 'attente'}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {rejouer}
      </button>
    </section>
  )
}

/** Un cadrage de la scène (portrait ou paysage), en calques. */
function Paysage({ cadrage, className }: { cadrage: Cadrage; className: string }) {
  const c = CADRES[cadrage]
  const { d, parts } = trajet(c)
  const heures = allumages(parts)
  const id = (n: string) => `noel-${cadrage}-${n}`
  const W = c.width
  const H = c.height
  const hz = c.horizon

  return (
    <svg className={className} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={id('ciel')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--noel-ciel-haut)" />
          <stop offset="1" stopColor="var(--noel-ciel-bas)" />
        </linearGradient>
        <linearGradient id={id('sol')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--noel-neige-ombre)" />
          <stop offset="1" stopColor="var(--noel-neige)" />
        </linearGradient>
        <radialGradient id={id('halo')}>
          <stop offset="0" stopColor="var(--noel-dore)" stopOpacity="0.55" />
          <stop offset="0.45" stopColor="var(--noel-dore)" stopOpacity="0.16" />
          <stop offset="1" stopColor="var(--noel-dore)" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id('ecran')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--noel-dore-clair)" />
          <stop offset="1" stopColor="var(--noel-dore)" />
        </linearGradient>
      </defs>

      {/* Calque 1 : le ciel et ses étoiles. */}
      <g className={s.decor}>
        <rect width={W} height={H} fill={`url(#${id('ciel')})`} />
        <Etoiles w={W} h={hz * 0.75} />
        {/* Collines enneigées dans la pénombre bleue. */}
        <path
          d={`M0 ${hz + 20} C${W * 0.2} ${hz - 40} ${W * 0.38} ${hz - 10} ${W * 0.55} ${hz - 30} S${W * 0.85} ${hz - 50} ${W} ${hz} V${H} H0Z`}
          fill="var(--noel-colline)"
        />
        {/* Calque 2 : les sapins lointains, jamais comptés. */}
        {c.lointains.map((t, i) => <Silhouette key={i} t={t} />)}
        <path
          d={`M0 ${hz + 40} C${W * 0.25} ${hz + 5} ${W * 0.6} ${hz + 30} ${W} ${hz + 10} V${H} H0Z`}
          fill={`url(#${id('sol')})`}
        />
      </g>

      {/* Calque 3 : les sapins de la pépinière, chacun allumé à son heure. */}
      <g className={s.vivant}>
        {c.sapins
          .map((t, i) => ({ t, i }))
          .sort((a, b) => a.t.base - b.t.base) // du fond vers l'avant, pour le dessin
          .map(({ t, i }) => (
            <SapinCompte key={i} t={t} n={i + 1} at={heures[i]} halo={id('halo')} />
          ))}

        {/* Calque 5 : la traînée de lumière (stroke-dashoffset). */}
        <g className={s.trainee} style={css({ '--t0': `${TEMPS.depart}s`, '--duree': `${TEMPS.comptage}s` })}>
          <path d={d} pathLength={1} className={s.traineeLarge} />
          <path d={d} pathLength={1} className={s.traineeCoeur} />
        </g>

        {/* Calque 4 : le téléphone, tenu par une main en moufle. */}
        <Main c={c} ecran={id('ecran')} halo={id('halo')} />
      </g>
    </svg>
  )
}

function Etoiles({ w, h }: { w: number; h: number }) {
  // Positions fixes, réparties sans hasard au rendu.
  const pts = [
    [0.08, 0.18], [0.17, 0.42], [0.26, 0.12], [0.37, 0.3], [0.46, 0.08], [0.58, 0.26],
    [0.66, 0.14], [0.74, 0.38], [0.83, 0.1], [0.92, 0.28], [0.12, 0.62], [0.88, 0.58],
  ]
  return (
    <g fill="var(--noel-neige)">
      {pts.map(([x, y], i) => (
        <circle key={i} cx={x * w} cy={y * h} r={i % 3 === 0 ? 2.4 : 1.6} opacity={i % 2 ? 0.55 : 0.8} />
      ))}
    </g>
  )
}

/** Un sapin en facettes : moitié éclairée par la lune, moitié dans l'ombre. */
function Facettes({ t, loin = false }: { t: Sapin; loin?: boolean }) {
  const { x, base: b, h } = t
  const tiers: Array<[number, number, number]> = [
    // [pointe, bas, demi-largeur], en fractions de h
    [0.62, 0.08, 0.34],
    [0.82, 0.36, 0.27],
    [1.0, 0.6, 0.19],
  ]
  const ombre = loin ? 'var(--noel-sapin-loin)' : 'var(--noel-sapin)'
  const clair = loin ? 'var(--noel-sapin-loin)' : 'var(--noel-sapin-clair)'
  return (
    <g>
      {!loin && <rect x={x - h * 0.035} y={b - h * 0.1} width={h * 0.07} height={h * 0.1} fill="var(--noel-telephone)" />}
      {tiers.map(([top, bot, half], i) => {
        const yt = b - h * top
        const yb = b - h * bot
        const lip = h * 0.035
        return (
          <g key={i}>
            <path d={`M${x} ${yt} L${x} ${yb + lip} L${x - h * half} ${yb} Z`} fill={ombre} />
            <path d={`M${x} ${yt} L${x + h * half} ${yb} L${x} ${yb + lip} Z`} fill={clair} />
            {/* Neige posée sur la branche. */}
            <path
              d={`M${x - h * half * 0.9} ${yb - h * 0.01} L${x} ${yb + lip * 0.6} L${x + h * half * 0.9} ${yb - h * 0.01} L${x + h * half * 0.55} ${yb - h * 0.05} L${x} ${yb - h * 0.02} L${x - h * half * 0.55} ${yb - h * 0.05} Z`}
              fill="var(--noel-neige)"
              opacity={loin ? 0.35 : 0.85}
            />
          </g>
        )
      })}
    </g>
  )
}

function Silhouette({ t }: { t: Sapin }) {
  return <Facettes t={t} loin />
}

function SapinCompte({ t, n, at, halo }: { t: Sapin; n: number; at: number; halo: string }) {
  const { x, base: b, h } = t
  const p = pointe(t)
  // Guirlande : quelques points dorés posés sur chaque étage.
  const lumieres: Array<[number, number]> = []
  const rangs: Array<[number, number, number]> = [[0.16, 0.28, 5], [0.43, 0.22, 4], [0.66, 0.14, 3]]
  rangs.forEach(([y, half, k]) => {
    for (let j = 0; j < k; j++) {
      const f = k === 1 ? 0.5 : j / (k - 1)
      lumieres.push([x - h * half + f * h * half * 2, b - h * (y + f * 0.07)])
    }
  })
  const fs = Math.min(60, Math.max(34, Math.round(h * 0.17)))
  const r = Math.max(2.6, h * 0.016)
  return (
    <g className={s.sapin} style={css({ '--t': `${at}s`, '--scint': `${(n % 4) * 0.45}s` })}>
      <ellipse className={s.halo} cx={x} cy={b - h * 0.5} rx={h * 0.62} ry={h * 0.66} fill={`url(#${halo})`} />
      <Facettes t={t} />
      <g className={s.lumieres}>
        {lumieres.map(([lx, ly], i) => (
          <circle key={i} cx={lx} cy={ly} r={r} fill={i % 3 === 1 ? 'var(--noel-dore-clair)' : 'var(--noel-dore)'} />
        ))}
        <path
          d={`M${p.x} ${p.y - h * 0.16} L${p.x + h * 0.035} ${p.y - h * 0.11} L${p.x + h * 0.08} ${p.y - h * 0.1} L${p.x + h * 0.04} ${p.y - h * 0.07} L${p.x + h * 0.05} ${p.y - h * 0.02} L${p.x} ${p.y - h * 0.05} L${p.x - h * 0.05} ${p.y - h * 0.02} L${p.x - h * 0.04} ${p.y - h * 0.07} L${p.x - h * 0.08} ${p.y - h * 0.1} L${p.x - h * 0.035} ${p.y - h * 0.11} Z`}
          fill="var(--noel-dore-clair)"
        />
      </g>
      <text className={s.chiffre} x={x} y={p.y - h * 0.2} fontSize={fs} textAnchor="middle">
        {n}
      </text>
    </g>
  )
}

/** Le téléphone, tenu par une main en moufle tricotée. */
function Main({ c, ecran, halo }: { c: (typeof CADRES)[Cadrage]; ecran: string; halo: string }) {
  const t = c.telephone
  const src = sourceLumiere(t)
  const { w, h } = t
  const x0 = -w / 2
  const y0 = -h / 2
  const r = w * 0.17
  const bord = w * 0.06
  return (
    <g>
      {/* La lueur qui sort de l'écran. */}
      <ellipse className={s.lueur} cx={src.x} cy={src.y - h * 0.12} rx={w * 1.35} ry={w * 1.15} fill={`url(#${halo})`} />
      <g transform={`translate(${t.x} ${t.y}) rotate(${t.tilt})`}>
        {/* Moufle : la paume sous le téléphone. */}
        <path
          d={`M${x0 - w * 0.12} ${y0 + h * 0.5} C${x0 - w * 0.2} ${y0 + h * 0.85} ${x0 - w * 0.05} ${y0 + h * 1.25} ${x0 + w * 0.2} ${y0 + h * 1.5} L${x0 + w * 1.05} ${y0 + h * 1.5} C${x0 + w * 1.2} ${y0 + h * 1.2} ${x0 + w * 1.22} ${y0 + h * 0.8} ${x0 + w * 1.12} ${y0 + h * 0.55} Z`}
          fill="var(--noel-moufle)"
        />
        {/* Le boîtier, dans l'esprit du téléphone de la landing. */}
        <rect x={x0 + w * 0.04} y={y0 + w * 0.05} width={w} height={h} rx={r} fill="var(--noel-ciel-haut)" opacity="0.45" />
        <rect x={x0} y={y0} width={w} height={h} rx={r} fill="var(--noel-telephone)" />
        <rect x={x0 + bord} y={y0 + bord} width={w - bord * 2} height={h - bord * 2} rx={r * 0.7} fill="var(--noel-ecran)" />
        {/* Écran allumé : les trois tiroirs de Tiroir, en lumière. */}
        <g className={s.ecranAllume}>
          <rect x={x0 + bord} y={y0 + bord} width={w - bord * 2} height={h - bord * 2} rx={r * 0.7} fill={`url(#${ecran})`} />
          {[0.36, 0.55, 0.74].map((f, i) => (
            <g key={i}>
              <rect x={x0 + w * 0.2} y={y0 + h * f} width={w * 0.6} height={h * 0.14} rx={w * 0.03} fill="var(--noel-dore-clair)" stroke="var(--noel-dore)" strokeWidth={w * 0.02} />
              <rect x={x0 + w * 0.42} y={y0 + h * (f + 0.06)} width={w * 0.16} height={h * 0.022} rx={h * 0.011} fill="var(--noel-dore)" />
            </g>
          ))}
        </g>
        <rect x={x0 + w * 0.38} y={y0 + bord * 1.6} width={w * 0.24} height={w * 0.05} rx={w * 0.025} fill="var(--noel-telephone)" />
        {/* Moufle : le pouce, par-dessus le bord gauche. */}
        <path
          d={`M${x0 - w * 0.16} ${y0 + h * 0.78} C${x0 - w * 0.2} ${y0 + h * 0.6} ${x0 + w * 0.02} ${y0 + h * 0.52} ${x0 + w * 0.14} ${y0 + h * 0.6} C${x0 + w * 0.24} ${y0 + h * 0.68} ${x0 + w * 0.16} ${y0 + h * 0.84} ${x0 + w * 0.02} ${y0 + h * 0.9} Z`}
          fill="var(--noel-moufle)"
        />
        {/* Motif tricoté : quelques points de neige. */}
        {[[0.1, 1.1], [0.35, 1.22], [0.6, 1.1], [0.85, 1.22], [0.22, 1.36], [0.72, 1.36]].map(([fx, fy], i) => (
          <circle key={i} cx={x0 + w * fx} cy={y0 + h * fy} r={w * 0.025} fill="var(--noel-neige)" opacity="0.7" />
        ))}
      </g>
    </g>
  )
}
