// Fiche d'un objet › « Mes annonces ailleurs » : les liens des annonces
// déposées à la main (lib/listingLinks.ts). Une fois la pièce vendue, le bloc
// rappelle lesquelles retirer.
import { useState, type FormEvent } from 'react'
import { fill, useCopy } from '../../locales'
import { BRIDGE_NAMES } from '../../lib/bridges'
import type { SaleTarget } from '../../lib/bridgeAdvice'
import type { ListingLink } from '../../lib/listingLinks'

export default function ListingLinks({ objectId, initial, gone }: { objectId: string; initial: ListingLink[]; gone: boolean }) {
  const { t: { inventory: { sales: { links: t, leboncoin } } } } = useCopy()
  const [links, setLinks] = useState(initial)
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const nameOf = (p: SaleTarget) => (p === 'leboncoin' ? leboncoin : BRIDGE_NAMES[p])

  async function send(method: 'POST' | 'DELETE', body: Record<string, string>) {
    setBusy(true); setError(null)
    try {
      const res = await fetch('/api/objects/listing-link', {
        method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ objectId, ...body }),
      })
      const data = await res.json().catch(() => ({})) as { links?: ListingLink[]; error?: string }
      if (res.ok && data.links) { setLinks(data.links); if (method === 'POST') setUrl('') }
      else setError(data.error === 'INVALID_LINK' ? t.invalid : t.failed)
    } catch { setError(t.failed) }
    setBusy(false)
  }
  const submit = (e: FormEvent) => { e.preventDefault(); if (url.trim() && !busy) void send('POST', { url }) }

  if (gone && !links.length) return null
  return (
    <section className="links" aria-labelledby="links-title">
      <h2 id="links-title">{t.title}</h2>
      <p className={gone ? 'hint alert' : 'hint'}>{gone ? t.goneHint : t.hint}</p>
      {links.length > 0 && (
        <ul>
          {links.map(l => (
            <li key={l.platform}>
              <a href={l.url} target="_blank" rel="noopener noreferrer">{fill(t.open, { platform: nameOf(l.platform) })}</a>
              <button type="button" className="remove" disabled={busy} aria-label={`${t.remove} : ${nameOf(l.platform)}`} onClick={() => send('DELETE', { platform: l.platform })}>{t.remove}</button>
            </li>
          ))}
        </ul>
      )}
      {!gone && (
        <form onSubmit={submit}>
          <label htmlFor="listing-link">{t.label}</label>
          <div className="row">
            <input id="listing-link" type="text" inputMode="url" autoComplete="off" autoCapitalize="none" placeholder="https://" value={url} onChange={e => setUrl(e.target.value)} />
            <button type="submit" className="save" disabled={busy || !url.trim()}>{t.save}</button>
          </div>
        </form>
      )}
      <div role="alert">{error && <p className="notice notice-error">{error}</p>}</div>
      <style jsx>{`
        .links { background: var(--white); border: 1px solid var(--border-light); border-radius: var(--radius); padding: 16px 18px; margin-bottom: 14px; }
        h2 { font-size: 13px; font-weight: 700; margin: 0 0 8px; }
        .hint { margin: 0 0 12px; font-size: 13px; line-height: 1.5; color: var(--muted); }
        .alert { color: var(--ink); font-weight: 600; }
        ul { list-style: none; margin: 0 0 12px; padding: 0; }
        li { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 44px; border-top: 1px solid var(--border-light); }
        a { font-weight: 600; font-size: 15px; color: var(--ink); overflow-wrap: anywhere; }
        label { display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px; }
        .row { display: flex; flex-wrap: wrap; gap: 10px; }
        input { box-sizing: border-box; flex: 1 1 200px; min-width: 0; min-height: 44px; padding: 0 12px; border-radius: 10px; border: 1.5px solid var(--border); background: var(--white); color: var(--ink); font: inherit; font-size: 16px; }
        button { font: inherit; cursor: pointer; min-height: 44px; }
        .save { padding: 0 20px; border: 0; border-radius: 10px; background: var(--orange); color: var(--white); font-size: 15px; font-weight: 700; }
        .remove { border: 0; background: none; color: var(--muted); font-size: 13px; text-decoration: underline; }
        button:disabled { opacity: 0.5; cursor: default; }
        a:focus-visible, input:focus-visible, button:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
      `}</style>
    </section>
  )
}
