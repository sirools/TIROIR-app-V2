// components/sales/BridgeBoard.tsx — Mes ventes › ponts vers Vinted et
// Vestiaire Collective : les pièces passées par les enchères, et celles en
// vente ailleurs. Tiroir bloque les ponts tant qu'une pièce est aux enchères
// ou adjugée, prépare l'annonce des invendues, et passe la pièce en vendue
// partout quand elle part ailleurs. Règles : lib/bridges.ts ; serveur :
// pages/api/sales/bridge.ts.
import { useState } from 'react'
import { useRouter } from 'next/router'
import { fill, intlLocale, useCopy } from '../../locales'
import { canonicalAttributeKey } from '../../lib/listing'
import {
  BRIDGES, BRIDGE_ATTRS, BRIDGE_NAMES, BRIDGE_URLS, listingText, parseBridgePrice, type Bridge, type BridgeAction,
} from '../../lib/bridges'
import type { BridgeRow } from '../../lib/bridgesServer'
import { shortList } from '../../lib/shortList'
import ShowMore from './ShowMore'

/** `piece` : une seule pièce, sur sa fiche (vue du vendeur), sans le titre ni l'introduction de Mes ventes. */
export default function BridgeBoard({ rows, variant = 'board' }: { rows: BridgeRow[]; variant?: 'board' | 'piece' }) {
  const router = useRouter()
  const { t: { inventory: { sales: { bridges: t } }, share: ts }, locale } = useCopy()
  const [open, setOpen] = useState<string | null>(null)
  const [selling, setSelling] = useState<string | null>(null)
  const [prices, setPrices] = useState<Record<string, string>>({})
  const [targets, setTargets] = useState<Record<string, Bridge>>({})
  const [all, setAll] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ id: string; text: string } | null>(null)
  const [copied, setCopied] = useState<string | null>(null)

  const money = (n: number, currency: string) =>
    n.toLocaleString(intlLocale(locale), { style: 'currency', currency, maximumFractionDigits: n % 1 ? 2 : 0 })
  const day = (iso: string) => new Date(iso).toLocaleDateString(intlLocale(locale), { day: 'numeric', month: 'long' })
  const priceOf = (r: BridgeRow) => prices[r.id] ?? (r.price !== null ? String(r.price) : '')
  const targetOf = (r: BridgeRow): Bridge => targets[r.id] ?? 'vinted'
  const named = (template: string, b: Bridge) => fill(template, { platform: BRIDGE_NAMES[b] })

  function textOf(r: BridgeRow): string {
    const found = new Map<string, string>()
    for (const [k, v] of Object.entries(r.attributes ?? {})) {
      const key = canonicalAttributeKey(k)
      if (key && v !== null && v !== '' && typeof v !== 'boolean' && !found.has(key)) found.set(key, String(v))
    }
    const labels = ts.attrs as Record<string, string>
    const price = parseBridgePrice(priceOf(r))
    return listingText({
      title: r.title,
      description: r.description,
      details: BRIDGE_ATTRS.filter(k => found.has(k)).map(k => `${labels[k] ?? k}${locale === 'fr' ? ' : ' : ': '}${found.get(k)}`),
      priceLine: price !== null ? fill(t.priceLine, { price: money(price, r.currency) }) : null,
    })
  }

  async function act(r: BridgeRow, action: BridgeAction) {
    const raw = priceOf(r)
    const price = raw.trim() ? parseBridgePrice(raw) : null
    if ((action === 'list' && price === null) || (raw.trim() && price === null)) {
      setError({ id: r.id, text: t.invalidPrice }); return
    }
    setBusy(true); setError(null)
    try {
      const res = await fetch('/api/sales/bridge', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ objectId: r.id, action, price, platform: action === 'list' ? targetOf(r) : undefined }),
      })
      if (res.ok) {
        setOpen(null); setSelling(null)
        await router.replace(router.asPath, undefined, { scroll: false })
      } else {
        const data = await res.json().catch(() => ({})) as { error?: string }
        setError({ id: r.id, text: data.error === 'NOT_ALLOWED' ? t.notAllowed : data.error === 'INVALID_PRICE' ? t.invalidPrice : t.error })
      }
    } catch {
      setError({ id: r.id, text: t.error })
    }
    setBusy(false)
  }

  async function copy(r: BridgeRow) {
    try { await navigator.clipboard.writeText(textOf(r)); setCopied(r.id) } catch { setCopied(null) }
  }

  function stateLine(r: BridgeRow): string {
    if (r.state === 'auction') return fill(t.inAuction, { date: r.endsAt ? day(r.endsAt) : '…' })
    if (r.state === 'awarded') return t.awarded
    if (r.state === 'listed' && r.platform) {
      return r.price !== null ? fill(t.listedPrice, { platform: BRIDGE_NAMES[r.platform], price: money(r.price, r.currency) }) : named(t.listed, r.platform)
    }
    return t.ready
  }

  return (
    <div className={`group group-${variant}`} id="ponts">
      {variant === 'board' && (
        <>
          <h2>{t.title} <span>{rows.length}</span></h2>
          <p className="section-intro">{t.intro}</p>
        </>
      )}
      <ul className="list">
        {shortList(rows, all).map(r => (
          <li key={r.id} className={r.state === 'auction' || r.state === 'awarded' ? 'locked' : ''}>
            <div className="row">
              {/* Sur la fiche, la pièce est déjà au-dessus : seulement son état. */}
              {variant === 'board' && (
                <span className="thumb">
                  {r.thumb ? <img src={r.thumb} alt="" loading="lazy" /> : <span aria-hidden="true">📦</span>}
                </span>
              )}
              <span className="text">
                {variant === 'board' && <span className="title">{r.title}</span>}
                <span className="facts">{stateLine(r)}</span>
              </span>
              <span className="actions">
                {r.state === 'ready' && (
                  <button type="button" className="ghost-btn" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>
                    {open === r.id ? t.close : t.prepare}
                  </button>
                )}
                {(r.state === 'auction' || r.state === 'awarded') && (
                  <button type="button" className="ghost-btn" disabled>{t.prepare}</button>
                )}
                {r.state === 'listed' && r.platform && selling !== r.id && (
                  <>
                    <button type="button" className="primary-btn" disabled={busy} onClick={() => setSelling(r.id)}>{named(t.markSold, r.platform)}</button>
                    <button type="button" className="ghost-btn" disabled={busy} onClick={() => act(r, 'withdraw')}>{named(t.withdraw, r.platform)}</button>
                  </>
                )}
              </span>
            </div>

            {r.state === 'ready' && open === r.id && (
              <div className="panel">
                <fieldset className="field platforms">
                  <legend>{t.platformLabel}</legend>
                  {BRIDGES.map(b => (
                    <label key={b} className={`choice${targetOf(r) === b ? ' on' : ''}`}>
                      <input type="radio" name={`platform-${r.id}`} checked={targetOf(r) === b} onChange={() => setTargets({ ...targets, [r.id]: b })} />
                      {BRIDGE_NAMES[b]}
                    </label>
                  ))}
                </fieldset>
                <label className="field">
                  <span>{t.priceLabel}</span>
                  <input inputMode="decimal" value={priceOf(r)} onChange={e => setPrices({ ...prices, [r.id]: e.target.value })} />
                </label>
                <label className="field">
                  <span>{named(t.textLabel, targetOf(r))}</span>
                  <textarea readOnly rows={11} value={textOf(r)} />
                </label>
                <p className="hint">{t.photosHint}{targetOf(r) === 'vestiaire_collective' ? ` ${t.vestiaireHint}` : ''}</p>
                <div className="buttons">
                  <button type="button" className="ghost-btn" onClick={() => copy(r)}>{copied === r.id ? t.copied : t.copy}</button>
                  <a className="ghost-btn" href={BRIDGE_URLS[targetOf(r)]} target="_blank" rel="noopener noreferrer">{named(t.open, targetOf(r))}</a>
                  <button type="button" className="primary-btn" disabled={busy} onClick={() => act(r, 'list')}>{named(t.markListed, targetOf(r))}</button>
                </div>
              </div>
            )}

            {r.state === 'listed' && selling === r.id && (
              <div className="panel">
                <label className="field">
                  <span>{t.soldPrice}</span>
                  <input inputMode="decimal" value={priceOf(r)} onChange={e => setPrices({ ...prices, [r.id]: e.target.value })} />
                </label>
                <div className="buttons">
                  <button type="button" className="ghost-btn" disabled={busy} onClick={() => setSelling(null)}>{t.close}</button>
                  <button type="button" className="primary-btn" disabled={busy} onClick={() => act(r, 'sold')}>{t.confirmSold}</button>
                </div>
              </div>
            )}

            {error?.id === r.id && <p className="err" role="alert">{error.text}</p>}
          </li>
        ))}
      </ul>
      <ShowMore total={rows.length} open={all} onToggle={() => setAll(!all)} section={t.title} />
      <style jsx>{`
        .group { margin-bottom: 28px; }
        .group-piece { margin-bottom: 0; }
        .group-piece .list { border-radius: 12px; }
        .group-piece .facts { font-size: 14px; color: var(--ink); }
        .group-piece .panel, .group-piece .err { padding-left: 14px; }
        h2 { font-size: var(--text-md); font-weight: 700; margin: 0 0 12px; display: flex; align-items: baseline; gap: 8px; }
        h2 span { font-size: 13px; font-weight: 400; color: var(--muted); }
        .section-intro { margin: -6px 0 14px; font-size: 14px; line-height: 1.5; color: var(--muted); max-width: 70ch; }
        .list { display: block; list-style: none; margin: 0; padding: 0; background: var(--white); border: 1px solid var(--border-light); border-radius: var(--radius); overflow: hidden; }
        .list li + li { border-top: 1px solid var(--border-light); }
        .row { display: flex; align-items: center; gap: 14px; padding: 10px 14px; flex-wrap: wrap; }
        .locked .text { opacity: 0.75; }
        .thumb { width: 56px; height: 56px; border-radius: 10px; overflow: hidden; background: var(--beige); flex-shrink: 0; display: flex; align-items: center; justify-content: center; font-size: 22px; }
        .thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .text { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1 1 180px; }
        .title { font-size: 15px; font-weight: 600; overflow-wrap: anywhere; }
        .facts { font-size: 13px; color: var(--muted); }
        .actions { display: flex; gap: 8px; flex-wrap: wrap; }
        .panel { padding: 4px 14px 14px 84px; display: flex; flex-direction: column; gap: 10px; }
        .field { display: flex; flex-direction: column; gap: 4px; font-size: 13px; font-weight: 600; }
        .field input { max-width: 160px; }
        .field input, .field textarea { font: inherit; font-weight: 400; font-size: 14px; padding: 8px 10px; border: 1px solid var(--border-light); border-radius: 10px; background: var(--white); color: var(--ink); }
        .field textarea { resize: vertical; white-space: pre-wrap; }
        .platforms { border: 0; margin: 0; padding: 0; flex-direction: row; flex-wrap: wrap; gap: 8px; }
        .platforms legend { padding: 0; margin-bottom: 6px; width: 100%; }
        .choice { display: inline-flex; align-items: center; gap: 6px; padding: 7px 12px; border: 1px solid var(--border-light); border-radius: 999px; font-weight: 600; cursor: pointer; }
        .choice.on { border-color: var(--orange); color: var(--orange); }
        .choice input { margin: 0; accent-color: var(--orange); }
        .hint { margin: 0; font-size: 13px; line-height: 1.45; color: var(--muted); }
        .buttons { display: flex; gap: 8px; flex-wrap: wrap; }
        .err { margin: 0; padding: 0 14px 12px 84px; font-size: 13px; color: var(--error); }
        @media (max-width: 560px) { .panel, .err { padding-left: 14px; } }
      `}</style>
    </div>
  )
}
