// Les conseils de Torix sur une vente (fonction sale-advice).
// Vendeur : « Demander conseil à Torix » → où trouver les acheteurs (groupes
// et sites vus par la recherche web, sinon une recherche de groupes
// Facebook), à qui et comment vendre ; chaque lieu copie l'annonce puis
// s'ouvre (Facebook ne laisse pas un site publier dans un groupe).
// Acheteur : quoi vérifier, quelles questions poser, le prix au regard du marché.
import { useState } from 'react'
import { Copy, ExternalLink, Sparkles } from 'lucide-react'
import { fill, useCopy } from '../../locales'
import { supabase } from '../../lib/supabase'
import type { AdviceView, BuyerAdvice, SellerAdvice } from '../../lib/saleAdviceServer'

type Props = {
  objectId: string
  role: 'seller' | 'buyer'
  initial: AdviceView | null
  /** Pour l'annonce copiée : titre, prix lisible, adresse de la vente. */
  title: string
  price: string | null
  url: string
}

function BuyerPart({ b, t }: { b: BuyerAdvice; t: ReturnType<typeof useCopy>['t']['torixAdvice'] }) {
  return (
    <>
      {b.checks.length > 0 && (<><h3 className="ta-h">{t.checks}</h3><ul className="ta-list">{b.checks.map((c, i) => <li key={i}>{c}</li>)}</ul></>)}
      {b.questions.length > 0 && (<><h3 className="ta-h">{t.questions}</h3><ul className="ta-list">{b.questions.map((c, i) => <li key={i}>{c}</li>)}</ul></>)}
      {b.price && (<><h3 className="ta-h">{t.buyerPrice}</h3><p className="ta-p">{b.price}</p></>)}
    </>
  )
}

export default function TorixAdvice({ objectId, role, initial, title, price, url }: Props) {
  const { t: { torixAdvice: t }, locale } = useCopy()
  const [advice, setAdvice] = useState<{ seller: SellerAdvice | null; buyer: BuyerAdvice } | null>(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<'quota' | 'failed' | null>(null)
  const [copied, setCopied] = useState<number | null>(null)

  if (role === 'buyer') {
    if (!advice?.buyer || (!advice.buyer.checks.length && !advice.buyer.questions.length)) return null
    return (
      <section className="ta" aria-labelledby="ta-buyer">
        <h2 id="ta-buyer" className="ta-title"><Sparkles size={18} aria-hidden="true" /> {t.buyerTitle}</h2>
        <BuyerPart b={advice.buyer} t={t} />
        <p className="ta-note">{t.note}</p>
        <style jsx>{styles}</style>
      </section>
    )
  }

  async function ask() {
    setBusy(true); setError(null)
    const { data, error: e } = await supabase.functions.invoke('sale-advice', { body: { object_id: objectId, locale } })
    if (e || !data?.seller) {
      const status = (e as { context?: Response } | null)?.context?.status
      setError(status === 429 || status === 402 || status === 403 ? 'quota' : 'failed')
    } else setAdvice({ seller: data.seller, buyer: data.buyer })
    setBusy(false)
  }

  const listing = [title, price, advice?.seller?.pitch, url].filter(Boolean).join('\n')
  async function open(i: number, href: string) {
    try { await navigator.clipboard.writeText(listing); setCopied(i) } catch { setCopied(null) }
    window.open(href, '_blank', 'noopener,noreferrer')
  }

  const s = advice?.seller
  return (
    <section className="ta" aria-labelledby="ta-seller">
      <h2 id="ta-seller" className="ta-title"><Sparkles size={18} aria-hidden="true" /> {t.sellerTitle}</h2>
      {!s && <p className="ta-p">{t.intro}</p>}
      {s && (
        <>
          {s.places.length > 0 && (
            <>
              <h3 className="ta-h">{t.places}</h3>
              <p className="ta-hint">{t.placesHint}</p>
              <ul className="ta-places">
                {s.places.map((p, i) => (
                  <li key={i} className="ta-place">
                    <div>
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
          {s.audience && (<><h3 className="ta-h">{t.audience}</h3><p className="ta-p">{s.audience}</p></>)}
          {s.price && (<><h3 className="ta-h">{t.sellerPrice}</h3><p className="ta-p">{s.price}</p></>)}
          {s.timing && (<><h3 className="ta-h">{t.timing}</h3><p className="ta-p">{s.timing}</p></>)}
          {s.pitch && (<><h3 className="ta-h">{t.pitch}</h3><p className="ta-p ta-pitch">« {s.pitch} »</p></>)}
          {advice?.buyer && (advice.buyer.checks.length > 0 || advice.buyer.questions.length > 0) && (
            <details className="ta-details">
              <summary>{t.buyerPreview}</summary>
              <BuyerPart b={advice.buyer} t={t} />
            </details>
          )}
          <p className="ta-note">{t.note}</p>
        </>
      )}
      <div role="alert">{error && <p className="notice notice-error">{error === 'quota' ? t.errors.quota : t.errors.failed}</p>}</div>
      <button type="button" className={s ? 'text-btn' : 'primary-btn'} onClick={ask} disabled={busy} aria-busy={busy}>
        {busy ? t.thinking : s ? t.again : t.ask}
      </button>
      {s && <p className="ta-hint">{t.againHint}</p>}
      <style jsx>{styles}</style>
    </section>
  )
}

const styles = `
  .ta { display: grid; gap: 8px; margin: 18px 0; padding: 18px; border: 1.5px solid var(--border); border-radius: var(--radius-lg); background: var(--beige-2); }
  .ta-title { display: flex; align-items: center; gap: 8px; margin: 0; font-size: var(--text-lg); font-weight: 800; }
  .ta-h { margin: 10px 0 0; font-size: var(--text-base); font-weight: 700; }
  .ta-p, .ta-why { margin: 0; line-height: 1.5; }
  .ta-why { color: var(--muted); font-size: var(--text-sm); }
  .ta-pitch { font-style: italic; }
  .ta-hint, .ta-note { margin: 0; color: var(--muted); font-size: var(--text-sm); }
  .ta-list { margin: 0; padding-left: 20px; line-height: 1.5; }
  .ta-places { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; }
  .ta-place { display: flex; gap: 12px; align-items: center; justify-content: space-between; padding: 10px 12px; border-radius: var(--radius-md); background: var(--white); }
  .ta-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  .ta-place :global(button) { flex: none; white-space: nowrap; }
  .ta-tag { display: inline-block; white-space: nowrap; margin-left: 8px; padding: 1px 8px; border-radius: var(--radius-full); background: var(--beige); font-size: var(--text-xs); }
  .ta-details summary { cursor: pointer; font-weight: 700; margin-top: 8px; }
  @media (max-width: 560px) { .ta-place { flex-direction: column; align-items: stretch; } }
`
