// Fiche d'un objet › « Ajouter à un partage » : la pièce rejoint un lien déjà
// envoyé (une vente en cours, par exemple). Règles : lib/shareJoin.ts. Rien
// ne s'affiche si le compte n'a aucun partage où l'ajouter.
import Link from 'next/link'
import { useState } from 'react'
import { fill, useCopy } from '../../locales'
import type { JoinableShare } from '../../lib/shareJoin'

export default function AddToShare({ objectId, shares }: { objectId: string; shares: JoinableShare[] }) {
  const { t: { inventory: { object: t } } } = useCopy()
  const [chosen, setChosen] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [added, setAdded] = useState<JoinableShare | null>(null)
  const nameOf = (s: JoinableShare) => s.title?.trim() || t.shareUntitled

  async function add() {
    const share = shares.find(s => s.id === chosen)
    if (!share || busy) return
    setBusy(true); setFailed(false)
    try {
      const res = await fetch('/api/shares/add', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shareId: share.id, objectId }),
      })
      if (!res.ok) throw new Error('share')
      setAdded(share)
    } catch {
      setFailed(true)
    }
    setBusy(false)
  }

  if (!shares.length && !added) return null
  return (
    <section className="join" aria-labelledby="join-title">
      <h2 id="join-title">{t.shareTitle}</h2>
      {added ? (
        <div role="status">
          <p className="done">{fill(t.shareAdded, { title: nameOf(added) })}</p>
          <p className="hint">{t.shareAuctionHint}</p>
          <Link href={`/s/${added.token}?gerer=1`} legacyBehavior passHref><a className="open">{t.shareOpen}</a></Link>
        </div>
      ) : (
        <>
          <p className="hint">{t.shareHint}</p>
          <div className="row">
            <select aria-labelledby="join-title" value={chosen} disabled={busy} onChange={e => setChosen(e.target.value)}>
              <option value="">{t.shareChoose}</option>
              {shares.map(s => <option key={s.id} value={s.id}>{`${nameOf(s)} (${s.count})`}</option>)}
            </select>
            <button type="button" disabled={!chosen || busy} aria-busy={busy} onClick={add}>{t.shareAdd}</button>
          </div>
          <div role="alert">{failed && <p className="notice notice-error">{t.shareFailed}</p>}</div>
        </>
      )}
      <style jsx>{`
        .join { background: var(--white); border: 1px solid var(--border-light); border-radius: var(--radius); padding: 16px 18px; margin-bottom: 14px; }
        h2 { font-size: 13px; font-weight: 700; margin: 0 0 8px; }
        .hint { margin: 0 0 12px; font-size: 13px; line-height: 1.5; color: var(--muted); }
        .done { margin: 0 0 6px; font-size: 15px; font-weight: 700; }
        .row { display: flex; flex-wrap: wrap; gap: 10px; }
        select { flex: 1 1 200px; min-width: 0; min-height: 44px; padding: 0 12px; border-radius: 10px; border: 1.5px solid var(--border); background: var(--white); color: var(--ink); font: inherit; font-size: 15px; }
        button { min-height: 44px; padding: 0 20px; border: 0; border-radius: 10px; background: var(--orange); color: var(--white); font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; }
        button:disabled { opacity: 0.5; cursor: default; }
        .open { display: inline-flex; align-items: center; min-height: 44px; font-weight: 700; color: var(--ink); }
        select:focus-visible, button:focus-visible, .open:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
      `}</style>
    </section>
  )
}
