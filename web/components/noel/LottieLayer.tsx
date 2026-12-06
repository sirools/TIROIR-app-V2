import { useEffect, useRef } from 'react'
import type { AnimationItem } from 'lottie-web'
import s from './noel.module.css'

/**
 * Le Lottie de la scène (temps 2), chargé à part et seulement quand le
 * fichier existe (pages/merci-noel.tsx le vérifie au build). Lecteur :
 * lottie-web, version légère (rendu SVG, sans expressions). Il couvre les
 * étapes 2 à 4 du déroulé ; le fond, la neige et le titre restent en HTML.
 */
export default function LottieLayer({
  src, run, onReady, onComplete, onFail,
}: {
  src: string
  /** Change à chaque « Rejouer ». */
  run: number
  onReady: () => void
  onComplete: () => void
  onFail: () => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const anim = useRef<AnimationItem | null>(null)
  const handlers = useRef({ onReady, onComplete, onFail })
  handlers.current = { onReady, onComplete, onFail }

  useEffect(() => {
    let cancelled = false
    let item: AnimationItem | null = null
    import('lottie-web/build/player/lottie_light')
      .then(({ default: lottie }) => {
        if (cancelled || !box.current) return
        item = lottie.loadAnimation({
          container: box.current,
          renderer: 'svg',
          loop: false,
          autoplay: true,
          path: src,
          rendererSettings: { preserveAspectRatio: 'xMidYMid meet', progressiveLoad: true },
        })
        anim.current = item
        item.addEventListener('DOMLoaded', () => handlers.current.onReady())
        item.addEventListener('complete', () => handlers.current.onComplete())
        item.addEventListener('data_failed', () => handlers.current.onFail())
        item.addEventListener('error', () => handlers.current.onFail())
      })
      .catch(() => handlers.current.onFail())
    return () => {
      cancelled = true
      item?.destroy()
      anim.current = null
    }
  }, [src])

  useEffect(() => {
    if (run > 0) anim.current?.goToAndPlay(0, true)
  }, [run])

  return <div ref={box} className={s.lottie} aria-hidden="true" />
}
