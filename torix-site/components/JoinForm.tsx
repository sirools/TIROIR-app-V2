// Un seul formulaire pour les quatre demandes. Rien n'est envoyé ni stocké
// par le site : il prépare un e-mail dans la messagerie du visiteur.
import { useState, type FormEvent } from 'react'
import { CONTACT_EMAIL, type Copy, type PathId } from './copy'
import s from './vitrine.module.css'

export type Choice = { path: PathId; about: string | null }
const ORDER: PathId[] = ['attente', 'residence', 'lab', 'devis']

type Props = { t: Copy['join']; choice: Choice; onChoose: (path: PathId) => void }

export default function JoinForm({ t, choice, onChoose }: Props) {
  const [opened, setOpened] = useState(false)
  const path = t.paths[choice.path]

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const lines = [
      choice.about && `${t.about} : ${choice.about}`,
      `${t.name} : ${data.get('name')}`,
      `${t.email} : ${data.get('email')}`,
      '',
      `${path.field} :`,
      String(data.get('message')),
    ].filter(l => l !== null)
    window.location.href = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(path.subject)}&body=${encodeURIComponent(lines.join('\r\n'))}`
    setOpened(true)
  }

  return (
    <form className={s.form} onSubmit={submit}>
      <fieldset className={s.paths}>
        <legend className={s.srOnly}>{t.legend}</legend>
        {ORDER.map(id => (
          <label key={id} className={s.path}>
            <input type="radio" name="path" value={id} checked={choice.path === id} onChange={() => { setOpened(false); onChoose(id) }} />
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
      <p className={s.privacy}>{t.privacy}</p>
      <button type="submit" className={s.button}>{path.cta}</button>
      <p className={s.opened} role="status">
        {opened && <>{t.opened} <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</>}
      </p>
    </form>
  )
}
