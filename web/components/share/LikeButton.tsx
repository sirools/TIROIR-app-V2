// components/share/LikeButton.tsx — le cœur d'un objet en vente, avec son
// nombre de « j'aime ». Tout le monde peut aimer ; voir lib/likes.ts.
// Le cœur change tout de suite, puis suit la réponse du serveur (revient en
// arrière si elle échoue).
import { useState } from 'react'
import { fill, useCopy } from '../../locales'
import type { LikeState } from '../../lib/likes'

type Props = {
  token: string
  objectId: string
  initial: LikeState
  /** Taille : « card » sur la grille du partage, « detail » sur la fiche. */
  size?: 'card' | 'detail'
}

export default function LikeButton({ token, objectId, initial, size = 'card' }: Props) {
  const { t: { share: { likes: t } } } = useCopy()
  const [state, setState] = useState<LikeState>(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function toggle(e: React.MouseEvent) {
    // Sur la grille, la carte entière ouvre la fiche : le cœur ne doit pas l'ouvrir.
    e.stopPropagation()
    e.preventDefault()
    if (busy) return
    const before = state
    const like = !state.liked
    setState({ liked: like, count: Math.max(0, state.count + (like ? 1 : -1)) })
    setBusy(true); setError(null)
    try {
      const res = await fetch(`/api/shares/${encodeURIComponent(token)}/like`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ objectId, like }),
      })
      const data = await res.json().catch(() => ({})) as { liked?: boolean; count?: number; error?: string }
      if (res.ok && typeof data.liked === 'boolean' && typeof data.count === 'number') {
        setState({ liked: data.liked, count: data.count })
      } else {
        setState(before)
        setError(data.error === 'RATE_LIMITED' ? t.rateLimited : t.error)
      }
    } catch {
      setState(before)
      setError(t.error)
    }
    setBusy(false)
  }

  const label = fill(state.count === 1 ? t.countOne : t.countOther, { n: state.count })
  return (
    <span className={`like like-${size}`}>
      <button
        type="button"
        className={`heart${state.liked ? ' on' : ''}`}
        aria-pressed={state.liked}
        aria-label={state.liked ? t.unlike : t.like}
        title={state.liked ? t.unlike : t.like}
        onClick={toggle}
        onKeyDown={e => e.stopPropagation()}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 21s-7.5-4.6-10-9.3C.4 8.4 2.3 4.5 6 4.1c2.1-.2 3.9.9 6 3.1 2.1-2.2 3.9-3.3 6-3.1 3.7.4 5.6 4.3 4 7.6C19.5 16.4 12 21 12 21z" />
        </svg>
        <span className="count">{label}</span>
      </button>
      {error && <span className="like-error" role="alert">{error}</span>}
      <style jsx>{`
        .like { display: inline-flex; flex-direction: column; align-items: flex-start; gap: 4px; }
        .heart { display: inline-flex; align-items: center; gap: 6px; border: 1px solid var(--border-light); background: var(--white); color: var(--ink); border-radius: 999px; padding: 5px 10px 5px 8px; font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; line-height: 1; }
        .heart:hover { border-color: var(--orange); }
        .heart:focus-visible { outline: 2px solid var(--orange); outline-offset: 2px; }
        .heart svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; }
        .heart.on { color: var(--orange); border-color: var(--orange); }
        .heart.on svg { fill: currentColor; }
        .like-detail .heart { font-size: 15px; padding: 8px 14px 8px 12px; }
        .like-detail .heart svg { width: 20px; height: 20px; }
        .count { font-variant-numeric: tabular-nums; }
        .like-error { font-size: 12px; color: var(--error); }
      `}</style>
    </span>
  )
}
