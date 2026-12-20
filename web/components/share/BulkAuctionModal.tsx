// components/share/BulkAuctionModal.tsx — « Tout mettre aux enchères » depuis
// la page d'un partage (propriétaire seulement) : une vente par objet, même
// fin, même clé que le partage. Règles : lib/shareAuctions.ts ; route :
// /api/shares/[token]/encheres.
import ProSaleNotice from '../sales/ProSaleNotice'
import { useState } from 'react'
import { fill, useCopy } from '../../locales'
import { DURATIONS } from '../../lib/auction'
/** Prix de départ proposés, en % du prix de vente (lib/shareAuctions : 10 à 100). */
const PERCENTS = [30, 40, 50, 60, 70, 80, 100] as const

type Result = { created: number; skipped: { id: string; reason: string }[]; failed: number }

export default function BulkAuctionModal({ token, count, onClose, onDone }: {
  token: string
  count: number
  onClose: () => void
  onDone: () => void
}) {
  const { t: { share: { auctions: t } } } = useCopy()
  const [percent, setPercent] = useState(50)
  const [reserve, setReserve] = useState(true)
  const [endMode, setEndMode] = useState<'days' | 'date'>('days')
  const [days, setDays] = useState<number>(3)
  const [endsAt, setEndsAt] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<Result | null>(null)

  async function submit() {
    if (!window.confirm(fill(t.confirm, { n: count }))) return
    setBusy(true); setError(null)
    try {
      const res = await fetch(`/api/shares/${encodeURIComponent(token)}/encheres`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          percent, reserveAtSalePrice: reserve, days,
          endsAt: endMode === 'date' && endsAt ? new Date(endsAt).toISOString() : null,
        }),
      })
      const data = await res.json().catch(() => ({})) as Result & { error?: string; field?: string }
      if (res.ok) { setResult(data); return }
      setError(data.error === 'BILLING_REQUIRED' ? t.errorBilling : data.field === 'endsAt' ? t.errorEnd : res.status === 401 ? t.errorLogin : t.errorGeneric)
    } catch {
      setError(t.errorGeneric)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="overlay" onClick={busy ? undefined : onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="bulk-auction-title" onClick={e => e.stopPropagation()}>
        <h2 id="bulk-auction-title">{t.title}</h2>
        {result ? (
          <>
            <p className="lead">{fill(result.created === 1 ? t.doneOne : t.doneOther, { n: result.created })}</p>
            {result.skipped.length > 0 && <p className="note">{fill(t.skipped, { n: result.skipped.length })}</p>}
            {result.failed > 0 && <p className="err">{fill(t.failed, { n: result.failed })}</p>}
            <div className="actions">
              <button type="button" className="primary-btn" onClick={onDone}>{t.see}</button>
            </div>
          </>
        ) : (
          <>
            <p className="lead">{fill(t.intro, { n: count })}</p>
            <ProSaleNotice />

            <div className="field">
              <span className="label">{fill(t.startLabel, { percent })}</span>
              <div className="chips">
                {PERCENTS.map(p => (
                  <button key={p} type="button" className={`chip ${percent === p ? 'on' : ''}`} onClick={() => setPercent(p)} aria-pressed={percent === p}>
                    {p} %
                  </button>
                ))}
              </div>
              <span className="hint">{t.startHint}</span>
            </div>

            <label className="check">
              <input type="checkbox" checked={reserve} onChange={e => setReserve(e.target.checked)} />
              <span>{t.reserveLabel}<small>{t.reserveHint}</small></span>
            </label>

            <div className="field">
              <span className="label">{t.endLabel}</span>
              <div className="chips">
                {DURATIONS.map(d => (
                  <button key={d} type="button" className={`chip ${endMode === 'days' && days === d ? 'on' : ''}`} onClick={() => { setEndMode('days'); setDays(d) }}>
                    {fill(d === 1 ? t.dayOne : t.dayOther, { n: d })}
                  </button>
                ))}
                <button type="button" className={`chip ${endMode === 'date' ? 'on' : ''}`} onClick={() => setEndMode('date')}>{t.endDate}</button>
              </div>
              {endMode === 'date' && (
                <input type="datetime-local" className="date" value={endsAt} onChange={e => setEndsAt(e.target.value)} aria-label={t.endDate} />
              )}
            </div>

            <p className="note">{t.rules}</p>
            {error && <p className="err" role="alert">{error}</p>}
            <div className="actions">
              <button type="button" className="ghost-btn" onClick={onClose} disabled={busy}>{t.cancel}</button>
              <button type="button" className="primary-btn" onClick={submit} disabled={busy || (endMode === 'date' && !endsAt)}>
                {busy ? t.working : fill(count === 1 ? t.submitOne : t.submit, { n: count })}
              </button>
            </div>
          </>
        )}
      </div>
      <style jsx>{`
        .overlay { position: fixed; inset: 0; background: rgba(26, 22, 18, 0.45); display: flex; align-items: center; justify-content: center; padding: 20px; z-index: 100; }
        .modal { background: var(--white); border-radius: 20px; padding: 26px; width: 100%; max-width: 440px; max-height: 90vh; overflow: auto; box-shadow: 0 20px 60px rgba(0,0,0,0.2); }
        h2 { font-size: 19px; font-weight: 800; margin: 0 0 8px; color: var(--ink); }
        .lead { font-size: 14px; line-height: 1.5; color: var(--ink); margin: 0 0 16px; }
        .field { display: block; margin-bottom: 16px; }
        .label { display: block; font-size: 13px; font-weight: 700; margin-bottom: 8px; color: var(--ink); }
        .hint, .check small { display: block; font-size: 12px; color: var(--muted); margin-top: 4px; line-height: 1.4; font-weight: 400; }
        .check { display: flex; gap: 10px; align-items: flex-start; font-size: 14px; font-weight: 600; margin-bottom: 16px; cursor: pointer; }
        .check input { margin-top: 3px; accent-color: var(--orange); }
        .chips { display: flex; flex-wrap: wrap; gap: 6px; }
        .chip { padding: 7px 12px; border-radius: 999px; border: 1px solid var(--border-light); background: var(--white); font-size: 13px; font-weight: 600; cursor: pointer; color: var(--ink); }
        .chip.on { background: var(--orange); border-color: var(--orange); color: var(--white); }
        .date { margin-top: 10px; width: 100%; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--border-light); font: inherit; box-sizing: border-box; }
        .note { font-size: 12px; color: var(--muted); line-height: 1.45; margin: 0 0 12px; }
        .err { font-size: 13px; font-weight: 600; color: var(--error); margin: 0 0 12px; }
        .actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 8px; }
      `}</style>
    </div>
  )
}
