// Un seul formulaire pour les quatre demandes. Le site l'envoie par e-mail
// (pages/api/contact.ts) et ne garde rien. Si l'envoi échoue, le visiteur
// peut écrire depuis sa messagerie, avec son message déjà rempli.
import { useState, type FormEvent } from 'react'
import { CONTACT_EMAIL, type Copy, type Lang, type PathId } from './copy'
import s from './vitrine.module.css'

export type Choice = { path: PathId; about: string | null }
const ORDER: PathId[] = ['attente', 'residence', 'lab', 'devis']

type Status = { kind: 'idle' | 'sending' | 'sent' } | { kind: 'failed'; mailto: string }
type Props = { t: Copy['join']; lang: Lang; choice: Choice; onChoose: (path: PathId) => void }

export default function JoinForm({ t, lang, choice, onChoose }: Props) {
  const [status, setStatus] = useState<Status>({ kind: 'idle' })
  const path = t.paths[choice.path]
  const sending = status.kind === 'sending'

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (sending) return
    const form = e.currentTarget
    const data = Object.fromEntries(new FormData(form)) as Record<string, string>
    setStatus({ kind: 'sending' })
    const ok = await fetch('/api/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, path: choice.path, about: choice.about, lang }),
    }).then(r => r.ok, () => false)
    if (ok) {
      form.reset()
      setStatus({ kind: 'sent' })
      return
    }
    const body = [choice.about && `${t.about} ${choice.about}`, data.name, data.email, '', data.message]
      .filter(line => typeof line === 'string').join('\r\n')
    setStatus({
      kind: 'failed',
      mailto: `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(path.subject)}&body=${encodeURIComponent(body)}`,
    })
  }

  return (
    <form className={s.form} onSubmit={submit}>
      <fieldset className={s.paths}>
        <legend className={s.srOnly}>{t.legend}</legend>
        {ORDER.map(id => (
          <label key={id} className={s.path}>
            <input type="radio" name="path" value={id} checked={choice.path === id} onChange={() => { if (!sending) setStatus({ kind: 'idle' }); onChoose(id) }} />
            <span>{t.paths[id].tab}</span>
          </label>
        ))}
      </fieldset>
      {choice.about && <p className={s.about}>{t.about} <strong>{choice.about}</strong></p>}
      <div className={s.fields}>
        <label className={s.field}>
          <span>{t.name}</span>
          <input name="name" autoComplete="name" required maxLength={120} />
        </label>
        <label className={s.field}>
          <span>{t.email}</span>
          <input name="email" type="email" autoComplete="email" placeholder={t.emailHint} required maxLength={200} />
        </label>
        <label className={`${s.field} ${s.wide}`}>
          <span>{path.field}</span>
          <textarea name="message" rows={5} required maxLength={1200} />
        </label>
      </div>
      {/* Piège à robots : invisible et hors du parcours au clavier. */}
      <input className={s.srOnly} name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />
      <p className={s.privacy}>{t.privacy}</p>
      <button type="submit" className={s.button} aria-disabled={sending}>{sending ? t.sending : path.cta}</button>
      <p className={s.outcome} data-kind={status.kind} role="status">
        {status.kind === 'sent' && t.sent}
        {status.kind === 'failed' && <>{t.failed} <a href={status.mailto}>{t.failedLink}</a>.</>}
      </p>
    </form>
  )
}
