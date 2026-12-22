// Conversation › « Joindre une annonce » : les pièces « En vente » du compte,
// à cocher. La liste ne se charge qu'à l'ouverture. Règles : lib/messageListings.ts.
import { useState } from 'react'
import { fill, intlLocale, useCopy } from '../../locales'
import type { Attachable } from '../../lib/messageListings'

const MAX = 5

export default function AttachListings({ chosen, onChange, disabled }: { chosen: string[]; onChange: (ids: string[]) => void; disabled: boolean }) {
  const { t: { messages: { attach: t } }, locale } = useCopy()
  const [open, setOpen] = useState(false)
  const [list, setList] = useState<Attachable[] | null>(null)
  const [failed, setFailed] = useState(false)
  const money = (n: number, currency: string) => n.toLocaleString(intlLocale(locale), { style: 'currency', currency, maximumFractionDigits: n % 1 ? 2 : 0 })

  async function toggle() {
    const next = !open
    setOpen(next)
    if (!next) return
    setFailed(false)
    const res = await fetch('/api/messages/annonces').catch(() => null)
    const data = res?.ok ? await res.json().catch(() => null) as { listings: Attachable[] } | null : null
    if (data) setList(data.listings)
    else setFailed(true)
  }
  const check = (id: string) => onChange(chosen.includes(id) ? chosen.filter(x => x !== id) : [...chosen, id])

  return (
    <div className="attach">
      <button type="button" className="toggle" aria-expanded={open} disabled={disabled} onClick={toggle}>
        {chosen.length ? fill(chosen.length === 1 ? t.chosenOne : t.chosenOther, { n: chosen.length }) : t.button}
      </button>
      {open && (
        <div className="panel">
          {failed && <p className="notice notice-error" role="alert">{t.failed}</p>}
          {!failed && !list && <p className="hint" role="status">{t.loading}</p>}
          {list && list.length === 0 && <p className="hint">{t.empty}</p>}
          {list && list.length > 0 && (
            <>
              <ul>
                {list.map(l => (
                  <li key={l.id}>
                    <label>
                      <input type="checkbox" checked={chosen.includes(l.id)} disabled={disabled || (!chosen.includes(l.id) && chosen.length >= MAX)} onChange={() => check(l.id)} />
                      <span className="photo">{l.photo ? <img src={l.photo} alt="" loading="lazy" /> : <span aria-hidden="true">📦</span>}</span>
                      <span className="title">{l.title}</span>
                      {l.price !== null && <span className="price">{money(l.price, l.currency)}</span>}
                    </label>
                  </li>
                ))}
              </ul>
              <p className="hint">{t.publicHint}</p>
            </>
          )}
        </div>
      )}
      <style jsx>{`
        .attach { margin-top: 10px; }
        .toggle { min-height: 44px; padding: 0 16px; border: 1.5px solid var(--border); border-radius: 10px; background: var(--white); color: var(--ink); font: inherit; font-size: 14px; font-weight: 700; cursor: pointer; }
        .toggle:disabled { opacity: 0.5; cursor: default; }
        .panel { margin-top: 10px; border: 1px solid var(--border-light); border-radius: 12px; padding: 4px 12px 12px; }
        ul { list-style: none; margin: 0; padding: 0; max-height: 300px; overflow-y: auto; }
        li + li { border-top: 1px solid var(--border-light); }
        label { display: flex; align-items: center; gap: 12px; min-height: 60px; cursor: pointer; font-size: 15px; font-weight: 600; }
        input { flex: none; width: 20px; height: 20px; margin: 0; accent-color: var(--orange); }
        .photo { flex: none; display: grid; place-items: center; width: 44px; height: 44px; border-radius: 8px; overflow: hidden; background: var(--beige); }
        .photo img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .title { flex: 1; min-width: 0; overflow-wrap: anywhere; }
        .price { flex: none; font-variant-numeric: tabular-nums; }
        .hint { margin: 10px 0 0; font-size: 13px; line-height: 1.45; color: var(--muted); font-weight: 400; }
        button:focus-visible, input:focus-visible { outline: 2px solid var(--orange); outline-offset: 2px; }
      `}</style>
    </div>
  )
}
