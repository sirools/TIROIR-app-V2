// Messages › les contacts : une tête ronde par personne (sa photo de profil,
// ou son initiale), les favoris d'abord, et « Écrire à quelqu'un » par son
// pseudo exact. Règles : lib/contacts.ts.
import { useRouter } from 'next/router'
import { useEffect, useState, type FormEvent } from 'react'
import { fill, useCopy } from '../../locales'
import type { Contact } from '../../lib/contacts'

export default function Contacts({ contacts: initial, canFavorite }: { contacts: Contact[]; canFavorite: boolean }) {
  const router = useRouter()
  const { t: { messages: { contacts: t } }, locale } = useCopy()
  const [contacts, setContacts] = useState(initial)
  useEffect(() => setContacts(initial), [initial])
  const [pseudo, setPseudo] = useState('')
  // Arrivée depuis le back-office (/messages?a=…) : le champ est rempli, rien ne part sans un clic.
  useEffect(() => { if (typeof router.query.a === 'string') setPseudo(router.query.a.slice(0, 36)) }, [router.query.a])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function post(body: Record<string, unknown>): Promise<{ status: number; threadId?: string; error?: string }> {
    const res = await fetch('/api/messages/contacts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
    if (!res) return { status: 0 }
    return { status: res.status, ...(await res.json().catch(() => ({}))) }
  }

  async function open(target: { threadId: string } | { pseudo: string }) {
    if (busy) return
    setBusy(true); setError(null)
    const r = await post({ action: 'open', locale, ...target })
    if (r.threadId) { await router.push(`/messages/${r.threadId}`); return }
    setError(r.error === 'NOT_FOUND' ? t.notFound : r.error === 'SELF' ? t.self : t.failed)
    setBusy(false)
  }

  async function toggle(c: Contact) {
    const next = !c.favorite
    const apply = (value: boolean) => setContacts(list => {
      const out = list.map(x => (x.threadId === c.threadId ? { ...x, favorite: value } : x))
      return [...out.filter(x => x.favorite), ...out.filter(x => !x.favorite)]
    })
    setError(null); apply(next)
    const r = await post({ action: 'favorite', threadId: c.threadId, favorite: next })
    if (r.status !== 200) { apply(!next); setError(t.failed) }
  }

  const submit = (e: FormEvent) => { e.preventDefault(); if (pseudo.trim()) void open({ pseudo: pseudo.trim() }) }

  return (
    <section className="contacts" aria-labelledby="contacts-title">
      <h2 id="contacts-title">{t.title}</h2>
      {contacts.length > 0 && (
        <ul>
          {contacts.map(c => (
            <li key={c.threadId}>
              <button type="button" className="person" disabled={busy} aria-label={fill(t.write, { name: c.name })} onClick={() => open({ threadId: c.threadId })}>
                {c.avatarUrl
                  ? <img src={c.avatarUrl} alt="" width={60} height={60} />
                  : <span className="initial" aria-hidden="true">{c.name.charAt(0).toUpperCase()}</span>}
                <span className="name">{c.name}</span>
              </button>
              {canFavorite && (
                <button type="button" className={c.favorite ? 'star on' : 'star'} aria-pressed={c.favorite} aria-label={fill(t.favorite, { name: c.name })} onClick={() => toggle(c)}>
                  <span aria-hidden="true">{c.favorite ? '★' : '☆'}</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={submit}>
        <label htmlFor="contact-pseudo">{t.newLabel}</label>
        <div className="row">
          <input id="contact-pseudo" value={pseudo} maxLength={36} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder={t.placeholder} onChange={e => setPseudo(e.target.value)} />
          <button type="submit" className="write" disabled={busy || !pseudo.trim()}>{t.newButton}</button>
        </div>
      </form>
      <div role="alert">{error && <p className="notice notice-error">{error}</p>}</div>
      <style jsx>{`
        .contacts { background: var(--white); border: 1px solid var(--border-light); border-radius: var(--radius); padding: 16px 18px; margin-bottom: 18px; }
        h2 { margin: 0 0 12px; font-size: 15px; font-weight: 700; }
        ul { list-style: none; display: flex; gap: 14px; margin: 0 0 14px; padding: 4px 2px 6px; overflow-x: auto; }
        li { position: relative; flex: none; width: 76px; }
        button { font: inherit; cursor: pointer; }
        .person { display: flex; flex-direction: column; align-items: center; gap: 6px; width: 100%; padding: 0; border: 0; background: none; color: inherit; }
        .person img, .initial { width: 60px; height: 60px; border-radius: 50%; object-fit: cover; }
        .initial { display: grid; place-items: center; background: var(--orange); color: var(--white); font-size: 24px; font-weight: 700; }
        .name { max-width: 100%; font-size: 13px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .star { position: absolute; top: -8px; right: -8px; width: 44px; height: 44px; padding: 0; border: 0; background: none; color: var(--muted); }
        .star span { display: grid; place-items: center; width: 24px; height: 24px; margin: 0 auto; border: 1px solid var(--border-light); border-radius: 50%; background: var(--white); font-size: 14px; line-height: 1; }
        .star.on { color: var(--orange); }
        label { display: block; margin-bottom: 6px; font-size: 13px; font-weight: 600; }
        .row { display: flex; flex-wrap: wrap; gap: 10px; }
        input { box-sizing: border-box; flex: 1 1 180px; min-width: 0; min-height: 44px; padding: 0 12px; border: 1.5px solid var(--border); border-radius: 10px; background: var(--white); color: var(--ink); font: inherit; font-size: 16px; }
        .write { min-height: 44px; padding: 0 20px; border: 0; border-radius: 10px; background: var(--orange); color: var(--white); font-size: 15px; font-weight: 700; }
        .write:disabled { opacity: 0.5; cursor: default; }
        button:focus-visible, input:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
      `}</style>
    </section>
  )
}
