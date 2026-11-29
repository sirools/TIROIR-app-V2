import { useEffect, useState } from 'react'
import { crowdfundingLink, crowdfundingLive } from '../lib/crowdfunding'
import { useCopy } from '../locales'

// Bandeau Ulule en haut de l'accueil, au-dessus de l'en-tête : il défile
// avec la page (l'en-tête, lui, reste collé en haut). Visible à chaque visite
// pendant la collecte ; rien à retirer après : l'interrupteur
// (`CROWDFUNDING.active`) et la date de fin vivent dans lib/crowdfunding.ts,
// passé la date il ne s'affiche plus. Textes : design/i18n/site (home.ululeBanner).
//
// Rendu côté serveur tant que la collecte est ouverte au moment du build,
// pour ne pas décaler la page à l'affichage ; le navigateur revérifie la
// date, la page pouvant avoir été générée avant la fin.

export default function UluleBanner() {
  const { t: { home: { ululeBanner: t } } } = useCopy()
  const [live, setLive] = useState(() => crowdfundingLive())

  useEffect(() => { setLive(crowdfundingLive()) }, [])

  if (!live) return null

  return (
    <aside className="ulule-banner" aria-label={t.label}>
      <div className="ulule-banner__inner">
        <p className="ulule-banner__copy">
          <strong className="ulule-banner__title">{t.title}</strong>{' '}
          <span className="ulule-banner__text">{t.text}</span>
        </p>
        <a
          className="ulule-banner__cta"
          href={crowdfundingLink('bandeau')}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t.cta}
          <span className="sr-only"> {t.newTab}</span>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </a>
      </div>

      <style jsx>{`
        .ulule-banner {
          background: var(--ink);
          color: var(--white);
          font-family: var(--font-body);
        }
        .ulule-banner__inner {
          max-width: 1200px;
          margin: 0 auto;
          padding: 12px 24px;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 12px 24px;
        }
        .ulule-banner__copy {
          margin: 0;
          font-size: 15px;
          line-height: 1.45;
        }
        .ulule-banner__title {
          font-weight: 800;
          color: var(--white);
        }
        .ulule-banner__text {
          color: var(--beige);
        }
        /* Bouton principal du site (.btn-primary), en plus compact. Texte
           blanc sur orange : 3,1:1, d'où 19 px gras (« grand texte » WCAG AA). */
        .ulule-banner__cta {
          flex: none;
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 9px 18px;
          border-radius: 12px;
          background: var(--orange);
          color: var(--white);
          font-size: 19px;
          font-weight: 800;
          line-height: 1.2;
          text-decoration: none;
          white-space: nowrap;
          transition: background 0.15s;
        }
        .ulule-banner__cta:hover {
          background: var(--orange-700);
        }
        .ulule-banner__cta:focus-visible {
          outline: 3px solid var(--white);
          outline-offset: 3px;
        }
        .sr-only {
          position: absolute;
          width: 1px;
          height: 1px;
          padding: 0;
          margin: -1px;
          overflow: hidden;
          clip: rect(0, 0, 0, 0);
          white-space: nowrap;
          border: 0;
        }

        /* Mobile : texte puis bouton, empilés et serrés. */
        @media (max-width: 720px) {
          .ulule-banner__inner {
            flex-direction: column;
            align-items: stretch;
            gap: 8px;
            padding: 10px 16px 12px;
          }
          .ulule-banner__copy {
            font-size: 14px;
            text-align: center;
          }
          .ulule-banner__cta {
            justify-content: center;
            padding: 8px 16px;
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .ulule-banner__cta { transition: none; }
        }
      `}</style>
    </aside>
  )
}
