// components/sales/VintedBoard.tsx — Mes ventes › Vinted : les pièces
// passées par les enchères, et celles en vente sur Vinted. Tiroir bloque
// Vinted tant qu'une pièce est aux enchères ou adjugée, prépare l'annonce
// des invendues, et passe la pièce en vendue partout quand elle part sur
// Vinted. Règles : lib/vinted.ts ; serveur : pages/api/sales/vinted.ts.
import { useState } from 'react'
import { useRouter } from 'next/router'
import { fill, intlLocale, useCopy } from '../../locales'
import { canonicalAttributeKey } from '../../lib/listing'
import { VINTED_ATTRS, VINTED_NEW_ITEM_URL, parseVintedPrice, vintedText, type VintedAction } from '../../lib/vinted'
import type { VintedRow } from '../../lib/vintedServer'

export default function VintedBoard({ rows }: { rows: VintedRow[] }) {
  const router = useRouter()
  const { t: { inventory: { sales: { vinted: t } }, share: ts }, locale } = useCopy()
  const [open, setOpen] = useState<string | null>(null)
  const [selling, setSelling] = useState<string | null>(null)
  const [prices, setPrices] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ id: string; text: string } | null>(null)
  const [copied, setCopied] = useState<string | null>(null)

  const money = (n: number, currency: string) =>
    n.toLocaleString(intlLocale(locale), { style: 'currency', currency, maximumFractionDigits: n % 1 ? 2 : 0 })
  const day = (iso: string) => new Date(iso).toLocaleDateString(intlLocale(locale), { day: 'numeric', month: 'long' })
  const priceOf = (r: VintedRow) => prices[r.id] ?? (r.price !== null ? String(r.price) : '')

  function textOf(r: VintedRow): string {
    const attrs = r.attributes ?? {}
    const found = new Map<string, string>()
    for (const [k, v] of Object.entries(attrs)) {
      const key = canonicalAttributeKey(k)
      if (key && v !== null && v !== '' && typeof v !== 'boolean' && !found.has(key)) found.set(key, String(v))
    }
    const labels = ts.attrs as Record<string, string>
    const price = parseVintedPrice(priceOf(r))
    return vintedText({
      title: r.title,
      description: r.description,
      details: VINTED_ATTRS.filter(k => found.has(k)).map(k => `${labels[k] ?? k}${locale === 'fr' ? ' : ' : ': '}${found.get(k)}`),
      priceLine: price !== null ? fill(t.priceLine, { price: money(price, r.currency) }) : null,
    })
  }

  async function act(r: VintedRow, action: VintedAction) {
    const raw = priceOf(r)
    const price = raw.trim() ? parseVintedPrice(raw) : null
    if ((action === 'list' && price === null) || (raw.trim() && price === null)) {
      setError({ id: r.id, text: t.invalidPrice }); return
    }
    setBusy(true); setError(null)
    try {
      const res = await fetch('/api/sales/vinted', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ objectId: r.id, action, price }),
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

  async function copy(r: VintedRow) {
    try { await navigator.clipboard.writeText(textOf(r)); setCopied(r.id) } catch { setCopied(null) }
  }

  function stateLine(r: VintedRow): string {
    if (r.state === 'auction') return fill(t.inAuction, { date: r.endsAt ? day(r.endsAt) : '…' })
    if (r.state === 'awarded') return t.awarded
    if (r.state === 'listed') return r.price !== null ? fill(t.listedPrice, { price: money(r.price, r.currency) }) : t.listed
    return t.ready
  }

  return (
    <div className="group" id="vinted">
      <h2>{t.title} <span>{rows.length}</span></h2>
      <p className="section-intro">{t.intro}</p>
      <ul className="list">
        {rows.map(r => (
          <li key={r.id} className={r.state === 'auction' || r.state === 'awarded' ? 'locked' : ''}>
            <div className="row">
              <span className="thumb">
                {r.thumb ? <img src={r.thumb} alt="" loading="lazy" /> : <span aria-hidden="true">📦</span>}
              </span>
              <span className="text">
                <span className="title">{r.title}</span>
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
                {r.state === 'listed' && selling !== r.id && (
                  <>
                    <button type="button" className="primary-btn" disabled={busy} onClick={() => setSelling(r.id)}>{t.markSold}</button>
                    <button type="button" className="ghost-btn" disabled={busy} onClick={() => act(r, 'withdraw')}>{t.withdraw}</button>
                  </>
                )}
              </span>
            </div>

            {r.state === 'ready' && open === r.id && (
              <div className="panel">
                <label className="field">
                  <span>{t.priceLabel}</span>
                  <input inputMode="decimal" value={priceOf(r)} onChange={e => setPrices({ ...prices, [r.id]: e.target.value })} />
                </label>
                <label className="field">
                  <span>{t.textLabel}</span>
                  <textarea readOnly rows={11} value={textOf(r)} />
                </label>
                <p className="hint">{t.photosHint}</p>
                <div className="buttons">
                  <button type="button" className="ghost-btn" onClick={() => copy(r)}>{copied === r.id ? t.copied : t.copy}</button>
                  <a className="ghost-btn" href={VINTED_NEW_ITEM_URL} target="_blank" rel="noopener noreferrer">{t.openVinted}</a>
                  <button type="button" className="primary-btn" disabled={busy} onClick={() => act(r, 'list')}>{t.markListed}</button>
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
      <style jsx>{`
        .group { margin-bottom: 28px; }
        h2 { font-size: var(--text-md); font-weight: 700; margin: 0 0 12px; display: flex; align-items: baseline; gap: 8px; }
        h2 span { font-size: 13px; font-weight: 400; color: var(--muted); }
        .section-intro { margin: -6px 0 14px; font-size: 14px; line-height: 1.5; color: var(--muted); max-width: 70ch; }
        .list { display: block; list-style: none; margin: 0; padding: 0; background: var(--white); border: 1px solid var(--border-light); border-radius: var(--radius); overflow: hidden; }
        .list li + li { border-top: 1px solid var(--border-light); }
        .row { display: flex; align-items: center; gap: 14px; padding: 10px 14px; flex-wrap: wrap; }
        .locked .text { opacity: 0.75; }
        .thumb { width: 56px; height: 56px; border-radius: 10px; overflow: hidden; background: var(--beige); flex-shrink: 0; display: flex; align-items: center; justify-content: center; font-size: 22px; }
        .thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .text { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1; }
        .title { font-size: 15px; font-weight: 600; overflow-wrap: anywhere; }
        .facts { font-size: 13px; color: var(--muted); }
        .actions { display: flex; gap: 8px; flex-wrap: wrap; }
        .panel { padding: 4px 14px 14px 84px; display: flex; flex-direction: column; gap: 10px; }
        .field { display: flex; flex-direction: column; gap: 4px; font-size: 13px; font-weight: 600; }
        .field input { max-width: 160px; }
        .field input, .field textarea { font: inherit; font-weight: 400; font-size: 14px; padding: 8px 10px; border: 1px solid var(--border-light); border-radius: 10px; background: var(--white); color: var(--ink); }
        .field textarea { resize: vertical; white-space: pre-wrap; }
        .hint { margin: 0; font-size: 13px; color: var(--muted); }
        .buttons { display: flex; gap: 8px; flex-wrap: wrap; }
        .err { margin: 0; padding: 0 14px 12px 84px; font-size: 13px; color: var(--error); }
        @media (max-width: 560px) { .panel, .err { padding-left: 14px; } }
      `}</style>
    </div>
  )
}
