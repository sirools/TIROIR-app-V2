// Les conseils de Torix sur une vente (fonction sale-advice, en flux).
// Vendeur : sur la page, un bloc Tiroir et son bouton « Trouver des
// acheteurs ». Le travail de Torix se fait dans une grande fenêtre à
// étapes (recherche → où publier → conseils) : la page ne s'allonge pas.
// La croix, le fond ou Échap ferment la fenêtre et annulent la recherche
// en cours (quota rendu). Chaque lieu copie l'annonce puis s'ouvre
// (Facebook ne laisse pas un site publier dans un groupe).
// Acheteur : quoi vérifier, quelles questions poser, le prix au regard du marché.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Check, Copy, ExternalLink, Globe, MessagesSquare, Search, Sparkles, X } from 'lucide-react'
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
  const dialog = useRef<HTMLDialogElement>(null)
  const abort = useRef<AbortController | null>(null)
  const saved = useRef(initial)
  // Fermer (croix, fond, Échap) annule la recherche en cours.
  useEffect(() => {
    const d = dialog.current
    if (!d) return
    const onClick = (e: MouseEvent) => { if (e.target === d) d.close() }
    const onClose = () => abort.current?.abort()
    d.addEventListener('click', onClick)
    d.addEventListener('close', onClose)
    return () => { d.removeEventListener('click', onClick); d.removeEventListener('close', onClose) }
  }, [role])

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
    const ac = new AbortController()
    abort.current = ac
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) throw new Error('auth')
      const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/sale-advice`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.access_token}`, apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '', 'Content-Type': 'application/json' },
        body: JSON.stringify({ object_id: objectId, locale }),
        signal: ac.signal,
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
          if (ev.e === 'done' && ev.advice) { got = true; saved.current = { ...ev.advice, updatedAt: new Date().toISOString() } as AdviceView; setAdvice(ev.advice) }
          if (ev.e === 'error' && !got) setError('failed')
        }
      }
    } catch {
      if (!got && !ac.signal.aborted) setError('failed')
    }
    // Annulée : on revient aux dernières idées gardées, s'il y en a.
    if (ac.signal.aborted || !got) setAdvice(saved.current)
    abort.current = null
    setBusy(false)
  }

  function openDialog(search: boolean) {
    dialog.current?.showModal()
    if (search) void ask()
  }

  const listing = [title, price, advice?.seller?.pitch, url].filter(Boolean).join('\n')
  async function open(i: number, href: string) {
    try { await navigator.clipboard.writeText(listing); setCopied(i) } catch { setCopied(null) }
    window.open(href, '_blank', 'noopener,noreferrer')
  }

  const s = advice?.seller
  const hasSeller = !!s && (s.places.length > 0 || !!s.audience)
  const hasSaved = !!saved.current?.seller && (saved.current.seller.places.length > 0 || !!saved.current.seller.audience)
  // Étape en cours : 1 recherche, 2 où publier, 3 conseils, 4 fini.
  const phase = busy ? (s?.audience ? 3 : s?.places.length ? 2 : 1) : hasSeller ? 4 : 0
  return (
    <>
    <section className="ta ta-entry" aria-labelledby="ta-entry">
      <h2 id="ta-entry" className="ta-title">{t.entryTitle}</h2>
      <p className="ta-p">{t.entryText}</p>
      <button type="button" className="primary-btn ta-magic" onClick={() => openDialog(!hasSaved)} aria-haspopup="dialog">
        <Sparkles size={18} aria-hidden="true" /> {t.ask}
      </button>
      {hasSaved && <button type="button" className="text-btn" onClick={() => openDialog(true)} aria-haspopup="dialog">{t.again}</button>}
    </section>

    <dialog ref={dialog} className="ta-dialog" aria-labelledby="ta-seller">
      <div className="ta-panel" aria-busy={busy}>
        <header className="ta-head">
          <TorixFlame busy={busy} size={16} />
          <div className="ta-headText">
            <h2 id="ta-seller" className="ta-title">{t.sellerTitle}</h2>
            <p className="ta-name">{t.whoName} <span className="ta-tagline">· {t.whoTag}</span></p>
          </div>
          <button type="button" className="ta-close" onClick={() => dialog.current?.close()} aria-label={busy ? t.cancel : t.close}><X size={20} aria-hidden="true" /></button>
        </header>
        <ol className="ta-steps" aria-label={t.stepsLabel}>
          {[t.stepSearch, t.stepPlaces, t.stepTips].map((label, i) => {
            const state = phase > i + 1 ? 'done' : phase === i + 1 ? 'now' : 'next'
            return (
              <li key={i} className={`ta-step ta-${state}`} aria-current={state === 'now' ? 'step' : undefined}>
                <span className="ta-dot" aria-hidden="true">{state === 'done' ? <Check size={14} /> : i + 1}</span> {label}
              </li>
            )
          })}
        </ol>
        <div className="ta-body">
      {!busy && !hasSeller && !error && <p className="ta-whoText">{t.who}</p>}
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
        </div>
        <footer className="ta-foot">
          {busy ? <p className="ta-hint">{t.cancelHint}</p> : hasSeller ? <p className="ta-hint">{t.againHint}</p> : <span />}
          <div className="ta-actions">
            {!busy && <button type="button" className="text-btn" onClick={ask}>{hasSeller ? t.again : t.ask}</button>}
            <button type="button" className={busy ? 'ghost-btn' : 'primary-btn'} onClick={() => dialog.current?.close()}>{busy ? t.cancel : t.done}</button>
          </div>
        </footer>
      </div>
    </dialog>
    <style jsx global>{styles}</style>
    </>
  )
}

const styles = `
  .ta-dialog {
    position: fixed; inset: 0; z-index: 100; width: 100vw; height: 100dvh; max-width: none; max-height: none;
    margin: 0; padding: 16px; border: 0; box-sizing: border-box;
    background: color-mix(in srgb, var(--ink) 60%, transparent); color: var(--ink); font-family: var(--font-body);
  }
  .ta-dialog[open] { display: flex; align-items: center; justify-content: center; }
  .ta-dialog:not([open]) { display: none; }
  .ta-dialog::backdrop { background: transparent; }
  .ta-panel {
    display: grid; grid-template-rows: auto auto 1fr auto; width: min(100%, 760px); height: min(100%, 860px);
    border-radius: var(--radius-lg); background: var(--white); box-shadow: var(--shadow); overflow: hidden;
    animation: ta-in 260ms cubic-bezier(0.2, 0.8, 0.2, 1) both;
  }
  .ta-head { display: flex; gap: 12px; align-items: center; padding: 14px 16px 14px 20px; border-bottom: 1px solid var(--border); }
  .ta-headText { flex: 1; min-width: 0; }
  .ta-close { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; padding: 0; border: 0; border-radius: var(--radius-full); background: var(--surface-subtle); color: var(--ink); cursor: pointer; }
  .ta-close:hover { background: var(--beige); }
  .ta-close:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
  .ta-steps { display: flex; gap: 8px; margin: 0; padding: 12px 20px; list-style: none; border-bottom: 1px solid var(--border); background: var(--beige-2); }
  .ta-step { display: flex; flex: 1; gap: 8px; align-items: center; font-size: var(--text-sm); color: var(--muted); }
  .ta-dot { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 24px; height: 24px; border-radius: var(--radius-full); border: 1.5px solid var(--border); background: var(--white); font-size: var(--text-xs); font-weight: 700; }
  .ta-now { color: var(--ink); font-weight: 700; }
  .ta-now .ta-dot { border-color: var(--orange); color: var(--orange); animation: ta-pulse 1.4s ease-in-out infinite; }
  .ta-done .ta-dot { border-color: var(--ink); background: var(--ink); color: var(--white); }
  .ta-body { display: grid; align-content: start; gap: 8px; padding: 16px 20px; overflow-y: auto; }
  .ta-foot { display: flex; gap: 12px; align-items: center; justify-content: space-between; padding: 12px 20px; border-top: 1px solid var(--border); }
  .ta-foot .ta-hint { flex: 1; }
  .ta-actions { display: flex; gap: 8px; align-items: center; flex: none; }
  .ta-entry .ta-magic { justify-self: start; display: inline-flex; gap: 8px; align-items: center; }
  @media (max-width: 560px) { .ta-dialog { padding: 0; } .ta-panel { width: 100%; height: 100%; border-radius: 0; } .ta-step { font-size: var(--text-xs); } .ta-foot { flex-direction: column; align-items: stretch; } }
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
