// Mention d'information de l'espace étudiant : ce qui est collecté, pour
// quoi, et quand tout disparaît. Affichée à l'entrée et dans l'atelier.
import { useStudentsCopy } from '../../locales/students'

/** Mention d'information : données collectées, pour quoi, quand elles disparaissent. */
export default function Notice({ endsAt }: { endsAt?: string }) {
  const { t } = useStudentsCopy()
  return (
    <section className="st-card" aria-labelledby="notice-title">
      <h2 id="notice-title">{t.notice.title}</h2>
      <p>{t.notice.collected}</p>
      <p>{t.notice.purpose}</p>
      <p>{t.notice.teacher}</p>
      <p>
        {t.notice.deletion}
        {endsAt && <> ({new Date(endsAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' })})</>}
      </p>
      <p><strong>{t.notice.rules}</strong></p>
      <p className="st-muted"><a href="/privacy">{t.notice.privacy}</a></p>
    </section>
  )
}
