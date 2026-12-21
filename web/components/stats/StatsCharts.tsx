// components/stats/StatsCharts.tsx — les graphiques de la page Statistiques
// d'un partage (pages/statistiques/[token].tsx).
//
// Une seule série par graphique, donc une seule couleur (l'orange de la
// marque) et pas de légende : le titre dit ce qu'on mesure. Les valeurs
// sont écrites dans l'encre du texte, jamais dans la couleur des barres.
// Chaque barre se lit au survol, au toucher et au clavier, et les chiffres
// existent aussi en tableau.
import { useState } from 'react'
import type { ShareStats } from '../../lib/shareStats'
import { fill, intlLocale, useCopy } from '../../locales'
import s from './stats.module.css'

const dayDate = (d: string) => new Date(`${d}T12:00:00Z`)

/** Visiteurs par jour : une colonne par jour, la plus haute à 100 %. */
export function DailyBars({ daily }: { daily: ShareStats['daily'] }) {
  const { t: { shareStats: { daily: t } }, locale } = useCopy()
  const [active, setActive] = useState<number | null>(null)
  const max = Math.max(1, ...daily.map(d => d.visitors))
  const nf = (n: number) => n.toLocaleString(intlLocale(locale))
  const short = (d: string) => dayDate(d).toLocaleDateString(intlLocale(locale), { day: 'numeric', month: 'short', timeZone: 'UTC' })
  const long = (d: string) => dayDate(d).toLocaleDateString(intlLocale(locale), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
  // Une étiquette de jour sur quelques colonnes seulement, pour qu'elles ne se chevauchent pas.
  const every = Math.max(1, Math.ceil(daily.length / 8))
  const shown = active ?? null

  return (
    <div>
      <div className={s.dailyWrap}>
        <span className={s.axisMax} aria-hidden="true">{nf(max)}</span>
        <div className={s.daily} role="group" aria-label={t.title} onMouseLeave={() => setActive(null)}>
          {daily.map((d, i) => {
            const label = `${long(d.day)} : ${fill(t.tooltip, { visitors: nf(d.visitors), views: nf(d.views) })}`
            return (
              <button
                key={d.day}
                type="button"
                className={`${s.dayCol} ${shown === i ? s.dayActive : ''}`}
                aria-label={label}
                onMouseEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
                onClick={() => setActive(i)}
              >
                <span className={s.dayBar} style={{ height: d.visitors ? `${Math.max(2, (d.visitors / max) * 100)}%` : 0 }} />
                {shown === i && (
                  <span className={s.tip} role="tooltip">
                    <strong>{long(d.day)}</strong>
                    {fill(t.tooltip, { visitors: nf(d.visitors), views: nf(d.views) })}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>
      <div className={s.dayLabels} aria-hidden="true">
        {daily.map((d, i) => <span key={d.day}>{i % every === 0 || i === daily.length - 1 ? short(d.day) : ''}</span>)}
      </div>
      <details className={s.tableToggle}>
        <summary>{t.table}</summary>
        <table className={s.table}>
          <thead><tr><th scope="col">{t.colDay}</th><th scope="col" className={s.num}>{t.colVisitors}</th><th scope="col" className={s.num}>{t.colViews}</th></tr></thead>
          <tbody>
            {daily.map(d => (
              <tr key={d.day}><th scope="row">{long(d.day)}</th><td className={s.num}>{nf(d.visitors)}</td><td className={s.num}>{nf(d.views)}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  )
}

const SOURCE_NAMES: Record<string, string> = {
  instagram: 'Instagram', facebook: 'Facebook', linkedin: 'LinkedIn', google: 'Google', whatsapp: 'WhatsApp',
  tiktok: 'TikTok', twitter: 'X', x: 'X', pinterest: 'Pinterest', youtube: 'YouTube', bing: 'Bing', ulule: 'Ulule',
  messenger: 'Messenger', snapchat: 'Snapchat', reddit: 'Reddit', threads: 'Threads', bluesky: 'Bluesky',
}

/** Provenance des visiteurs : une barre horizontale par site d'origine. */
export function SourceBars({ sources }: { sources: ShareStats['sources'] }) {
  const { t: { shareStats: { sources: t } }, locale } = useCopy()
  const nf = (n: number) => n.toLocaleString(intlLocale(locale))
  const max = Math.max(1, ...sources.map(x => x.visitors))
  const nameOf = (src: string) => src === 'direct' ? t.direct : SOURCE_NAMES[src] ?? src
  if (!sources.length) return <p className={s.muted}>—</p>
  return (
    <ul className={s.hbars}>
      {sources.map(x => (
        <li key={x.source} className={s.hbar}>
          <span className={s.hbarName}>{nameOf(x.source)}</span>
          <span className={s.hbarTrack} aria-hidden="true"><span className={s.hbarFill} style={{ width: `${Math.max(2, (x.visitors / max) * 100)}%` }} /></span>
          <span className={s.hbarValue}>{fill(t.visitors, { n: nf(x.visitors), views: nf(x.views) })}</span>
        </li>
      ))}
    </ul>
  )
}

/** Pièce par pièce : visiteurs (avec une barre), vues, « j'aime » et qui, offres. */
export function ObjectsTable({ objects }: { objects: ShareStats['objects'] }) {
  const { t: { shareStats: { objects: t } }, locale } = useCopy()
  const nf = (n: number) => n.toLocaleString(intlLocale(locale))
  const money = (n: number, c: string | null) => n.toLocaleString(intlLocale(locale), { style: 'currency', currency: c || 'EUR', maximumFractionDigits: n % 1 ? 2 : 0 })
  const max = Math.max(1, ...objects.map(o => o.visitors))
  return (
    <div className={s.tableScroll}>
      <table className={`${s.table} ${s.objects}`}>
        <thead>
          <tr>
            <th scope="col">{t.colPiece}</th>
            <th scope="col">{t.colVisitors}</th>
            <th scope="col" className={s.num}>{t.colViews}</th>
            <th scope="col" className={s.num}>{t.colLikes}</th>
            <th scope="col" className={s.num}>{t.colBids}</th>
          </tr>
        </thead>
        <tbody>
          {objects.map(o => {
            const anonymous = Math.max(0, o.likes - o.likers.length)
            return (
              <tr key={o.id}>
                <th scope="row">
                  <div className={s.piece}>
                    {o.thumb ? <img src={o.thumb} alt="" className={s.thumb} loading="lazy" /> : <span className={s.thumb} aria-hidden="true" />}
                    <div>
                      <span className={s.pieceTitle}>{o.title || '—'}</span>
                      {o.likes > 0 && (
                        <span className={s.likers}>
                          {o.likers.length > 0 && fill(t.likedBy, { names: o.likers.join(', ') })}
                          {o.likers.length > 0 && anonymous > 0 && ' · '}
                          {anonymous > 0 && fill(t.anonymous, { n: nf(anonymous) })}
                        </span>
                      )}
                    </div>
                  </div>
                </th>
                <td>
                  <div className={s.cellBar}>
                    <span className={s.cellTrack} aria-hidden="true"><span className={s.hbarFill} style={{ width: o.visitors ? `${Math.max(3, (o.visitors / max) * 100)}%` : 0 }} /></span>
                    <span className={s.cellValue}>{nf(o.visitors)}</span>
                  </div>
                </td>
                <td className={s.num}>{nf(o.views)}</td>
                <td className={s.num}>{o.likes ? nf(o.likes) : t.none}</td>
                <td className={s.num}>
                  {o.bids ? <>{nf(o.bids)}{o.best !== null && <span className={s.best}>{fill(t.best, { price: money(o.best, o.currency) })}</span>}</> : t.none}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
