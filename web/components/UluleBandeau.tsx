import { useEffect, useState } from 'react'
import { CROWDFUNDING, crowdfundingLink, crowdfundingLive } from '../lib/crowdfunding'
import { useCopy } from '../locales'

// Bandeau en haut de page, au-dessus de l'en-tête : visible dès l'arrivée, il
// part avec le défilement. Mêmes textes que le toast de l'accueil
// (UluleInvite) ; adresse et dates viennent de lib/crowdfunding.ts.

/** `medium` : d'où vient le clic, tel qu'Ulule le remonte (utm_medium). */
export default function UluleBandeau({ medium }: { medium: string }) {
  const { t: { home: { ululeInvite: t } } } = useCopy()
  // Présent dans la page générée, pour ne pas décaler le contenu au chargement.
  // Le navigateur vérifie ensuite la date et le retire si la collecte est finie.
  const [live, setLive] = useState<boolean>(CROWDFUNDING.active)
  useEffect(() => setLive(crowdfundingLive()), [])

  if (!live) return null

  return (
    <aside className="ulule-bandeau" aria-label={t.label}>
      <a href={crowdfundingLink(medium)} target="_blank" rel="noopener noreferrer">
        {t.text}
      </a>

      <style jsx>{`
        .ulule-bandeau {
          background: var(--beige);
          border-bottom: 1px solid var(--border);
          text-align: center;
        }
        .ulule-bandeau a {
          display: block;
          padding: 12px 20px;
          font-family: var(--font-body);
          font-size: 14.5px;
          font-weight: 700;
          line-height: 1.4;
          color: var(--ink);
          text-decoration: none;
        }
        .ulule-bandeau a:hover { text-decoration: underline; }
        .ulule-bandeau a:focus-visible { outline: 2px solid var(--orange); outline-offset: -4px; }
      `}</style>
    </aside>
  )
}
