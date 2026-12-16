import { useEffect, useState } from 'react'
import { trackClick } from '../SiteVisitTracker'
import { useCopy } from '../../locales'
import s from './invitation.module.css'

// Invitation au labyrinthe Torix 360° (© Clément Ougier) sur l'accueil de
// l'espace connecté : le lien personnel du compte, calculé par le serveur
// (lib/labyrintheInvitation.ts). Masquée, elle ne revient pas sur cet
// appareil.
const MASQUEE = 'tiroir.labyrinthe.invitation.masquee'

export default function InvitationLabyrinthe({ lien }: { lien: string }) {
  const { t: { inventory: { home: { labyrinthe: t } } } } = useCopy()
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    try { setVisible(window.localStorage.getItem(MASQUEE) !== '1') } catch { setVisible(true) }
  }, [])

  function masquer() {
    setVisible(false)
    try { window.localStorage.setItem(MASQUEE, '1') } catch { /* stockage indisponible */ }
  }

  if (!visible) return null
  return (
    <section className={s.invitation} aria-labelledby="invitation-labyrinthe">
      <div className={s.texte}>
        <h2 id="invitation-labyrinthe">{t.title}</h2>
        <p>{t.text}</p>
        {/* Lien simple, hors routage des langues : le labyrinthe n'existe qu'à cette adresse. */}
        <a className={s.entrer} href={lien} onClick={() => trackClick('/accueil', 'labyrinthe')}>{t.cta}</a>
      </div>
      <button type="button" className={s.fermer} aria-label={t.close} title={t.close} onClick={masquer}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
    </section>
  )
}
