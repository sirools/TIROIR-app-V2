// Les conseils de Torix sur une vente (fonction sale-advice, en flux).
// Torix se présente : l'IA qui fait tourner Tiroir, avec sa flamme bleue.
// Vendeur : « Demander conseil à Torix » → la liste se remplit pendant que
// Torix cherche : ses recherches web, puis les lieux un par un (groupes
// Facebook, Nextdoor, eBay, leboncoin, forums…), puis à qui et comment
// vendre. Chaque lieu copie l'annonce puis s'ouvre (Facebook ne laisse pas
// un site publier dans un groupe).
// Acheteur : quoi vérifier, quelles questions poser, le prix au regard du marché.
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Copy, ExternalLink, Globe, MessagesSquare, Search } from 'lucide-react'
import { fill, useCopy } from '../../locales'
import { supabase } from '../../lib/supabase'
import TorixOrb from '../torix/TorixOrb'
import { flameHeading } from '../../lib/torixFlame'
import { PARTNERS } from '../share/partners'
import type { AdviceView, BuyerAdvice, SellerAdvice } from '../../lib/saleAdviceServer'
import type { AdviceLine, AdviceSource, Platform } from '../../../supabase/functions/_shared/saleAdvice'

type Props = {
  objectId: string
  role: 'seller' | 'buyer'
  initial: AdviceView | null
  /** Pour l'annonce copiée : titre, prix lisible, adresse de la vente. */
  title: string
  price: string | null
  url: string
}
type Copy_ = ReturnType<typeof useCopy>['t']['torixAdvice']

const LOGO: Partial<Record<Platform, ReactNode>> = {
  facebook: PARTNERS.facebook.logo, nextdoor: PARTNERS.nextdoor.logo, ebay: PARTNERS.ebay.logo, leboncoin: PARTNERS.leboncoin.logo,
}
const PlatformMark = ({ p }: { p: Platform }) =>
  <span className="ta-mark" aria-hidden="true">{LOGO[p] ?? (p === 'forum' || p === 'discord' || p === 'reddit' ? <MessagesSquare size={18} /> : <Globe size={18} />)}</span>

/** La flamme bleue de Torix, qui brûle et vacille seule. Immobile si l'appareil demande moins de mouvement. */
export function TorixFlame({ busy = false, size = 22 }: { busy?: boolean; size?: number }) {
  const [heading, setHeading] = useState<number | null>(null)
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const start = performance.now()
    const id = window.setInterval(() => setHeading(flameHeading(performance.now() - start, busy)), 60)
    return () => window.clearInterval(id)
  }, [busy])
  return (
    <span className="ta-flame" style={{ '--torix-core': `${size}px` } as CSSProperties}>
      <TorixOrb state={busy ? 'speaking' : 'idle'} heading={heading} />
    </span>
  )
}

function Who({ t, busy, text }: { t: Copy_; busy?: boolean; text: string }) {
  return (
    <div className="ta-who">
      <TorixFlame busy={busy} />
      <div>
        <p className="ta-name">{t.whoName} <span className="ta-tagline">· {t.whoTag}</span></p>
        <p className="ta-whoText">{text}</p>
      </div>
    </div>
  )
}

function BuyerPart({ b, t }: { b: BuyerAdvice; t: Copy_ }) {
  return (
    <>
      {b.checks.length > 0 && (<><h3 className="ta-h">{t.checks}</h3><ul className="ta-list">{b.checks.map((c, i) => <li key={i}>{c}</li>)}</ul></>)}
      {b.questions.length > 0 && (<><h3 className="ta-h">{t.questions}</h3><ul className="ta-list">{b.questions.map((c, i) => <li key={i}>{c}</li>)}</ul></>)}
      {b.price && (<><h3 className="ta-h">{t.buyerPrice}</h3><p className="ta-p">{b.price}</p></>)}
    </>
  )
}

const empty = (): { seller: SellerAdvice; buyer: BuyerAdvice } => ({
  seller: { places: [], audience: '', timing: '', price: '', pitch: '' },
  buyer: { checks: [], questions: [], price: '' },
})
function add(a: { seller: SellerAdvice; buyer: BuyerAdvice }, l: AdviceLine) {
  const n = { seller: { ...a.seller, places: [...a.seller.places] }, buyer: { ...a.buyer, checks: [...a.buyer.checks], questions: [...a.buyer.questions] } }
  if (l.t === 'place') n.seller.places.push(l.place)
  else if (l.t === 'check') n.buyer.checks.push(l.text)
  else if (l.t === 'question') n.buyer.questions.push(l.text)
  else if (l.t === 'buyer_price') n.buyer.price = l.text
  else if (l.t === 'warning') n.seller.warning = l.text
  else n.seller[l.t] = l.text
  return n
}

export default function TorixAdvice({ objectId, role, initial, title, price, url }: Props) {
  const { t: { torixAdvice: t }, locale } = useCopy()
  const [advice, setAdvice] = useState<{ seller: SellerAdvice | null; buyer: BuyerAdvice } | null>(initial)
  const [busy, setBusy] = useState(false)
  const [searches, setSearches] = useState<string[]>([])
  const [error, setError] = useState<'quota' | 'failed' | null>(null)
  const [copied, setCopied] = useState<number | null>(null)

  if (role === 'buyer') {
    if (!advice?.buyer || (!advice.buyer.checks.length && !advice.buyer.questions.length)) return null
    return (
      <section className="ta" aria-labelledby="ta-buyer">
        <h2 id="ta-buyer" className="ta-title">{t.buyerTitle}</h2>
        <Who t={t} text={t.whoBuyer} />
        <BuyerPart b={advice.buyer} t={t} />
        <p className="ta-note">{t.note}</p>
        <style jsx global>{styles}</style>
      </section>
    )
  }

  async function ask() {
    setBusy(true); setError(null); setSearches([])
    let got = false
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) throw new Error('auth')
      const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/sale-advice`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.access_token}`, apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '', 'Content-Type': 'application/json' },
        body: JSON.stringify({ object_id: objectId, locale }),
      })
      if (!res.ok || !res.body) { setError(res.status === 429 || res.status === 402 || res.status === 403 ? 'quota' : 'failed'); setBusy(false); return }
      // Flux NDJSON : chaque ligne arrive dès que Torix l'a trouvée.
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
      let buf = ''
      let live = empty()
      setAdvice(null)
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        buf += value
        const lines = buf.split('\n')
        buf = lines.pop() ?? ''
        for (const l of lines) {
          if (!l.trim()) continue
          const ev = JSON.parse(l) as { e: string; q?: string; line?: AdviceLine; sources?: AdviceSource[]; advice?: { seller: SellerAdvice; buyer: BuyerAdvice }; code?: string }
          if (ev.e === 'search' && ev.q) setSearches(s => [...s, ev.q as string])
          if (ev.e === 'line' && ev.line) { live = add(live, ev.line); got = true; setAdvice(live) }
          if (ev.e === 'sources' && ev.sources) { live = { ...live, seller: { ...live.seller, sources: ev.sources } }; setAdvice(live) }
          if (ev.e === 'done' && ev.advice) { got = true; setAdvice(ev.advice) }
          if (ev.e === 'error' && !got) setError('failed')
        }
      }
    } catch {
      if (!got) setError('failed')
    }
    if (!got) setAdvice(initial)
    setBusy(false)
  }

  const listing = [title, price, advice?.seller?.pitch, url].filter(Boolean).join('\n')
  async function open(i: number, href: string) {
    try { await navigator.clipboard.writeText(listing); setCopied(i) } catch { setCopied(null) }
    window.open(href, '_blank', 'noopener,noreferrer')
  }

  const s = advice?.seller
  const hasSeller = !!s && (s.places.length > 0 || !!s.audience)
  return (
    <section className="ta" aria-labelledby="ta-seller" aria-busy={busy}>
      <h2 id="ta-seller" className="ta-title">{t.sellerTitle}</h2>
      <Who t={t} busy={busy} text={t.who} />
      {s?.warning && <p className="notice notice-info ta-in"><strong>{t.warning}</strong> — {s.warning}</p>}

      {(busy || searches.length > 0) && (
        <ul className="ta-searches" aria-live="polite">
          {searches.map((q, i) => <li key={i} className="ta-in"><Search size={14} aria-hidden="true" /> {fill(t.searchQ, { q })}</li>)}
          {busy && !s?.places.length && <li className="ta-in ta-wait">{t.thinking}</li>}
        </ul>
      )}

      {s && s.places.length > 0 && (
        <>
          <h3 className="ta-h">{t.places}</h3>
          <p className="ta-hint">{t.placesHint}</p>
          <ul className="ta-places" aria-live="polite">
            {s.places.map((p, i) => (
              <li key={`${p.name}-${i}`} className="ta-place ta-in">
                <PlatformMark p={p.platform} />
                <div className="ta-placeText">
                  <strong>{p.name}</strong>
                  {!p.verified && <span className="ta-tag">{t.searchTag}</span>}
                  {p.why && <p className="ta-why">{p.why}</p>}
                </div>
                <button type="button" className="ghost-btn compact" onClick={() => open(i, p.url)}>
                  {copied === i ? <Copy size={16} aria-hidden="true" /> : <ExternalLink size={16} aria-hidden="true" />}
                  {copied === i ? t.copied : t.copyOpen}
                  <span className="ta-sr"> {fill(t.newWindow, { name: p.name })}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {s?.audience && (<div className="ta-in"><h3 className="ta-h">{t.audience}</h3><p className="ta-p">{s.audience}</p></div>)}
      {s?.price && (<div className="ta-in"><h3 className="ta-h">{t.sellerPrice}</h3><p className="ta-p">{s.price}</p></div>)}
      {s?.timing && (<div className="ta-in"><h3 className="ta-h">{t.timing}</h3><p className="ta-p">{s.timing}</p></div>)}
      {s?.pitch && (<div className="ta-in"><h3 className="ta-h">{t.pitch}</h3><p className="ta-p ta-pitch">« {s.pitch} »</p></div>)}
      {s?.sources && s.sources.length > 0 && (
        <div className="ta-in">
          <h3 className="ta-h">{t.sources}</h3>
          <ul className="ta-sources">
            {s.sources.map((r, i) => (
              <li key={i}>
                <a href={r.url} target="_blank" rel="noopener noreferrer">
                  <span>{r.title}</span> <ExternalLink size={14} aria-hidden="true" />
                  <span className="ta-sr"> {fill(t.newWindow, { name: r.title })}</span>
                </a>
                <span className="ta-host">{(() => { try { return new URL(r.url).hostname.replace(/^www\./, '') } catch { return '' } })()}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {advice?.buyer && (advice.buyer.checks.length > 0 || advice.buyer.questions.length > 0) && !busy && (
        <details className="ta-details">
          <summary>{t.buyerPreview}</summary>
          <BuyerPart b={advice.buyer} t={t} />
        </details>
      )}
      {hasSeller && !busy && <p className="ta-note">{t.note}</p>}

      <div role="alert">{error && <p className="notice notice-error">{error === 'quota' ? t.errors.quota : t.errors.failed}</p>}</div>
      {!busy && (
        <button type="button" className={hasSeller ? 'text-btn' : 'primary-btn'} onClick={ask}>
          {hasSeller ? t.again : t.ask}
        </button>
      )}
      {hasSeller && !busy && <p className="ta-hint">{t.againHint}</p>}
      <style jsx global>{styles}</style>
    </section>
  )
}

const styles = `
  .ta { display: grid; gap: 8px; margin: 18px 0; padding: 18px; border: 1.5px solid var(--border); border-radius: var(--radius-lg); background: var(--beige-2); }
  .ta-title { margin: 0; font-size: var(--text-lg); font-weight: 800; }
  .ta-who { display: flex; gap: 12px; align-items: center; padding: 10px 12px; border-radius: var(--radius-md); background: var(--white); }
  .ta-flame { flex: none; display: inline-flex; width: calc(var(--torix-core) * 3); height: calc(var(--torix-core) * 3); border-radius: var(--radius-full); background: var(--ink); overflow: hidden; }
  .ta-name { margin: 0; font-weight: 800; }
  .ta-tagline { font-weight: 500; color: var(--muted); }
  .ta-sources { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }
  .ta-sources a { display: inline-flex; gap: 4px; align-items: center; color: var(--ink); font-weight: 600; text-decoration: underline; text-underline-offset: 3px; }
  .ta-host { display: block; color: var(--muted); font-size: var(--text-xs); }
  .ta-whoText { margin: 2px 0 0; color: var(--muted); font-size: var(--text-sm); line-height: 1.45; }
  .ta-h { margin: 10px 0 0; font-size: var(--text-base); font-weight: 700; }
  .ta-p, .ta-why { margin: 0; line-height: 1.5; }
  .ta-why { color: var(--muted); font-size: var(--text-sm); }
  .ta-pitch { font-style: italic; }
  .ta-hint, .ta-note { margin: 0; color: var(--muted); font-size: var(--text-sm); }
  .ta-list { margin: 0; padding-left: 20px; line-height: 1.5; }
  .ta-searches { display: grid; gap: 4px; margin: 0; padding: 0; list-style: none; color: var(--muted); font-size: var(--text-sm); }
  .ta-searches li { display: flex; gap: 6px; align-items: center; }
  .ta-wait { animation: ta-pulse 1.4s ease-in-out infinite; }
  .ta-places { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; }
  .ta-place { display: flex; gap: 12px; align-items: center; padding: 10px 12px; border-radius: var(--radius-md); background: var(--white); }
  .ta-placeText { flex: 1; min-width: 0; }
  .ta-mark { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 28px; color: var(--ink); }
  .ta-mark svg { max-width: 44px; max-height: 24px; }
  .ta-mark .wordmark { font-size: 11px; font-weight: 800; color: var(--partner-leboncoin); }
  .ta-place .ghost-btn { flex: none; white-space: nowrap; }
  .ta-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  .ta-tag { display: inline-block; white-space: nowrap; margin-left: 8px; padding: 1px 8px; border-radius: var(--radius-full); background: var(--beige); font-size: var(--text-xs); }
  .ta-details summary { cursor: pointer; font-weight: 700; margin-top: 8px; }
  .ta-in { animation: ta-in 380ms cubic-bezier(0.2, 0.8, 0.2, 1) both; }
  @keyframes ta-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
  @keyframes ta-pulse { 50% { opacity: 0.45; } }
  @media (prefers-reduced-motion: reduce) { .ta-in, .ta-wait { animation: none; } }
  @media (max-width: 560px) { .ta-place { flex-wrap: wrap; } .ta-place .ghost-btn { width: 100%; justify-content: center; } }
`
