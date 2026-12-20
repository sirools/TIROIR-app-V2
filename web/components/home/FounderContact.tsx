// « Écrire au fondateur » : une fenêtre (dialog natif : Échap, focus gardé
// dedans) avec un formulaire court ; le message arrive par e-mail chez le
// fondateur (/api/contact/founder). Vouvoiement : s'adresse aux investisseurs.
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import { useRouter } from 'next/router'
import { useCopy } from '../../locales'
import { CONTACT_MESSAGE_MAX } from '../../lib/founderContact'
import s from './home.module.css'

type State = 'idle' | 'busy' | 'sent' | 'name' | 'email' | 'message' | 'rate' | 'send'

export default function FounderContact({ label }: { label: string }) {
  const { t: { home: { market: { contact: t } } } } = useCopy()
  const { locale } = useRouter()
  const dialog = useRef<HTMLDialogElement>(null)
  const openedAt = useRef(0)
  const [state, setState] = useState<State>('idle')
  const [form, setForm] = useState({ name: '', email: '', company: '', message: '', website: '' })
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm(f => ({ ...f, [k]: e.target.value }))

  function open() {
    openedAt.current = Date.now()
    if (state !== 'sent') setState('idle')
    dialog.current?.showModal()
  }
  const close = () => dialog.current?.close()

  // Clic sur le fond noir (hors du panneau) : referme ; la saisie reste.
  useEffect(() => {
    const d = dialog.current
    if (!d) return
    const onClick = (e: MouseEvent) => { if (e.target === d) d.close() }
    d.addEventListener('click', onClick)
    return () => d.removeEventListener('click', onClick)
  }, [])

  async function send(e: FormEvent) {
    e.preventDefault()
    setState('busy')
    try {
      const res = await fetch('/api/contact/founder', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, locale, openedAt: openedAt.current }),
      })
      const body = await res.json().catch(() => ({})) as { error?: State }
      if (res.ok) { setState('sent'); setForm({ name: '', email: '', company: '', message: '', website: '' }); return }
      setState(body.error && body.error in t.errors ? body.error : 'send')
    } catch { setState('send') }
  }

  const error = state in t.errors ? t.errors[state as keyof typeof t.errors] : null
  return (
    <>
      <button type="button" className={s.investorsCta} onClick={open} aria-haspopup="dialog">{label}</button>
      <dialog ref={dialog} className={s.contactDialog} aria-labelledby="founder-contact-title">
        <div className={s.contactPanel}>
        <button type="button" className={s.contactClose} onClick={close} aria-label={t.close}><X size={20} aria-hidden="true" /></button>
        {state === 'sent' ? (
          <div className={s.contactBody} role="status">
            <h2 id="founder-contact-title" className={s.contactTitle}>{t.sentTitle}</h2>
            <p className={s.cardText}>{t.sentText}</p>
            <button type="button" className="primary-btn block" onClick={close}>{t.close}</button>
          </div>
        ) : (
          <form className={s.contactBody} onSubmit={send} noValidate>
            <h2 id="founder-contact-title" className={s.contactTitle}>{t.title}</h2>
            <p className={s.cardText}>{t.intro}</p>
            <label className={s.contactLabel}>
              <span>{t.name}</span>
              <input required maxLength={120} autoComplete="name" value={form.name} onChange={set('name')} aria-invalid={state === 'name'} />
            </label>
            <label className={s.contactLabel}>
              <span>{t.email}</span>
              <input required type="email" maxLength={200} autoComplete="email" value={form.email} onChange={set('email')} aria-invalid={state === 'email'} />
            </label>
            <label className={s.contactLabel}>
              <span>{t.company} <small>{t.optional}</small></span>
              <input maxLength={120} autoComplete="organization" value={form.company} onChange={set('company')} />
            </label>
            <label className={s.contactLabel}>
              <span>{t.message}</span>
              <textarea required rows={6} maxLength={CONTACT_MESSAGE_MAX} value={form.message} onChange={set('message')} placeholder={t.placeholder} aria-invalid={state === 'message'} />
            </label>
            {/* Champ piège pour les robots : invisible et hors du parcours clavier. */}
            <input className={s.contactTrap} tabIndex={-1} autoComplete="off" aria-hidden="true" value={form.website} onChange={set('website')} name="website" />
            <div role="alert">{error && <p className="notice notice-error">{error}</p>}</div>
            <p className={s.contactPrivacy}>{t.privacy}</p>
            <div className={s.contactActions}>
              <button type="button" className="text-btn" onClick={close}>{t.cancel}</button>
              <button type="submit" className="primary-btn" disabled={state === 'busy'} aria-busy={state === 'busy'}>{state === 'busy' ? t.sending : t.send}</button>
            </div>
          </form>
        )}
        </div>
      </dialog>
    </>
  )
}
