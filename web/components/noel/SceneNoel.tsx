import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import dynamic from 'next/dynamic'
import SceneCss from './SceneCss'
import { seeded } from './geometry'
import s from './noel.module.css'

// Lecteur Lottie : un morceau à part, chargé seulement s'il sert.
const LottieLayer = dynamic(() => import('./LottieLayer'), { ssr: false })

/** Classes posées sur <html> avant le premier affichage (voir noelBootScript). */
export const ANIM_CLASS = 'noel-anim'
export const WAIT_CLASS = 'noel-wait'

/**
 * Script en ligne, exécuté avant le premier affichage : il choisit l'état
 * de départ. Sans lui (JavaScript coupé), la page montre l'état final.
 * - mouvement réduit : rien, la forêt illuminée et le titre tout de suite ;
 * - scène CSS : `noel-anim`, le déroulé joue une fois ;
 * - Lottie : `noel-wait`, la scène attend le lecteur (au plus 6 s, puis
 *   l'état final s'affiche de lui-même, en CSS).
 */
export function noelBootScript(lottie: boolean): string {
  const cls = lottie ? WAIT_CLASS : ANIM_CLASS
  return `(function(){try{if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches)document.documentElement.classList.add('${cls}')}catch(e){}})()`
}

type Mode = 'css' | 'lottie'
type Vars = CSSProperties & Record<`--${string}`, string>

const FLAKES = (() => {
  const rnd = seeded(2026)
  // 30 flocons au plus (téléphones modestes).
  return Array.from({ length: 30 }, () => ({
    x: Math.round(rnd() * 1000) / 10,
    y: Math.round(rnd() * 1000) / 10,
    size: Math.round((2.5 + rnd() * 4.5) * 10) / 10,
    o: Math.round((0.45 + rnd() * 0.5) * 100) / 100,
    fall: Math.round((8 + rnd() * 9) * 10) / 10,
    sway: Math.round((2.5 + rnd() * 2.5) * 10) / 10,
    dx: Math.round((6 + rnd() * 16) * (rnd() > 0.5 ? 1 : -1)),
  }))
})()

/**
 * La scène de Noël : un Lottie si public/lottie/merci-noel.json existe
 * (`lottieSrc`), la scène CSS sinon. Le fond, la neige et le titre
 * (`children`, posé au-dessus de la forêt) restent en HTML et CSS.
 * « Rejouer » relance le déroulé ; il n'apparaît pas en mouvement réduit.
 */
export default function SceneNoel({
  lottieSrc, label, replay, replayLabel, children,
}: {
  lottieSrc: string | null
  /** Description textuelle de la scène (lecteurs d'écran). */
  label: string
  replay: string
  replayLabel: string
  children: ReactNode
}) {
  const [run, setRun] = useState(0)
  const [motion, setMotion] = useState(false)
  const [loadLottie, setLoadLottie] = useState(false)
  const [mode, setMode] = useState<Mode>('css')
  const [titleOn, setTitleOn] = useState(true)

  useEffect(() => {
    const html = document.documentElement
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    setMotion(!reduced)
    if (reduced) {
      html.classList.remove(ANIM_CLASS, WAIT_CLASS)
    } else if (lottieSrc) {
      // Lecteur chargé après le premier affichage, une fois la page prête.
      const go = () => setLoadLottie(true)
      if (document.readyState === 'complete') go()
      else window.addEventListener('load', go, { once: true })
    } else if (!html.classList.contains(ANIM_CLASS)) {
      // Script en ligne bloqué : le déroulé part maintenant.
      html.classList.add(ANIM_CLASS)
    }
    return () => html.classList.remove(ANIM_CLASS, WAIT_CLASS)
  }, [lottieSrc])

  const fallBack = useCallback(() => {
    // Lottie illisible : la scène CSS, dans son état final.
    document.documentElement.classList.remove(WAIT_CLASS, ANIM_CLASS)
    setLoadLottie(false)
    setMode('css')
    setTitleOn(true)
  }, [])

  // Lecteur trop lent : on n'attend pas plus de 4 s.
  useEffect(() => {
    if (!loadLottie || mode === 'lottie') return
    const t = window.setTimeout(fallBack, 4000)
    return () => window.clearTimeout(t)
  }, [loadLottie, mode, fallBack])

  const onReady = useCallback(() => {
    setMode('lottie')
    setTitleOn(false)
    document.documentElement.classList.remove(WAIT_CLASS)
  }, [])

  function replayScene() {
    if (mode === 'lottie') setTitleOn(false)
    else document.documentElement.classList.add(ANIM_CLASS)
    setRun(r => r + 1)
  }

  return (
    <div className={s.scene} data-mode={mode} data-title={titleOn ? 'on' : 'off'}>
      <div className={s.stage} role="img" aria-label={label}>
        <SceneCss key={`scene-${run}`} />
        {loadLottie && lottieSrc && (
          <LottieLayer src={lottieSrc} run={run} onReady={onReady} onComplete={() => setTitleOn(true)} onFail={fallBack} />
        )}
        <div className={s.snow} aria-hidden="true">
          {FLAKES.map((f, i) => (
            <span
              key={i}
              className={s.flakeCol}
              style={{
                '--x': `${f.x}%`, '--y': `${f.y}%`, '--fall': `${f.fall}s`, '--sway': `${f.sway}s`,
                '--delay': `${(-f.fall * f.y / 100).toFixed(2)}s`, '--dx': `${f.dx}px`,
              } as Vars}
            >
              <span className={s.flake} style={{ width: f.size, height: f.size, opacity: f.o }} />
            </span>
          ))}
        </div>
      </div>

      <div key={`title-${run}`} className={s.overlay}>{children}</div>

      {motion && (
        <button type="button" className={s.replay} onClick={replayScene} aria-label={replayLabel}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v5h5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {replay}
        </button>
      )}
    </div>
  )
}
