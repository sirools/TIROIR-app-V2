import { useEffect, useState } from 'react'
import { crowdfundingLink, crowdfundingLive } from '../lib/crowdfunding'
import { useCopy } from '../locales'

// Collecte Ulule sur l'accueil : un lien dans le hero et un bandeau défilant
// sous l'en-tête. Visibles à chaque visite pendant la collecte, et seulement
// pendant : l'interrupteur (`CROWDFUNDING.active`) et la date de fin vivent
// dans lib/crowdfunding.ts ; passé la date, rien ne s'affiche.
// Textes : design/i18n/site (home.ululeBanner).

/**
 * Vrai pendant la collecte. Rendu côté serveur selon la date du build (pas
 * de décalage de la page à l'affichage), puis revérifié dans le navigateur :
 * la page peut avoir été générée avant la fin.
 */
function useCampaignLive(): boolean {
  const [live, setLive] = useState(() => crowdfundingLive())
  useEffect(() => { setLive(crowdfundingLive()) }, [])
  return live
}

const Arrow = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

/** Lien du hero, au-dessus du titre. */
export function UluleHeroLink() {
  const { t: { home: { ululeBanner: t } } } = useCopy()
  if (!useCampaignLive()) return null

  return (
    <>
      <a className="ulule-hero" href={crowdfundingLink('hero')} target="_blank" rel="noopener noreferrer">
        <span>{t.hero}</span>
        <span className="sr-only"> {t.newTab}</span>
        <Arrow />
      </a>
      <style jsx>{`
        .ulule-hero {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          margin: 0 8px 12px 0;
          padding: 7px 14px;
          border-radius: 999px;
          background: #FFE4CC;
          color: #7a3a00;
          font-size: 14px;
          font-weight: 700;
          line-height: 1.3;
          text-decoration: none;
          transition: background 0.15s;
        }
        .ulule-hero:hover { background: #FFD6B0; }
        .ulule-hero:focus-visible { outline: 3px solid var(--orange); outline-offset: 2px; }
        .sr-only {
          position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
          overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
        }
      `}</style>
    </>
  )
}

/**
 * Bandeau défilant, pleine largeur, sous l'en-tête. Tout le bandeau est un
 * seul lien ; le texte est doublé pour une boucle sans à-coup (la copie est
 * cachée aux lecteurs d'écran). S'arrête au survol, au focus, avec le bouton
 * pause (WCAG 2.2.2), et ne bouge pas du tout en mouvement réduit.
 */
export function UluleTicker() {
  const { t: { home: { ululeBanner: t } } } = useCopy()
  const [paused, setPaused] = useState(false)
  if (!useCampaignLive()) return null

  // Rendu hors du `return` : styled-jsx n'y pose pas sa classe, d'où les
  // sélecteurs :global(…) sous .ulule-ticker plus bas.
  const items = (copy: boolean) => (
    <span className="ulule-ticker__group" aria-hidden={copy || undefined}>
      {t.ticker.map((line, i) => (
        <span key={i} className="ulule-ticker__item">
          {line}
          <span className="ulule-ticker__dot" aria-hidden="true">✦</span>
        </span>
      ))}
    </span>
  )

  return (
    <aside className={`ulule-ticker${paused ? ' is-paused' : ''}`} aria-label={t.label}>
      <a className="ulule-ticker__link" href={crowdfundingLink('bandeau')} target="_blank" rel="noopener noreferrer">
        <span className="sr-only">{t.ticker.join('. ')} {t.newTab}</span>
        <span className="ulule-ticker__track" aria-hidden="true">
          {items(false)}
          {items(true)}
        </span>
      </a>
      <button
        type="button"
        className="ulule-ticker__pause"
        aria-label={paused ? t.play : t.pause}
        aria-pressed={paused}
        onClick={() => setPaused(p => !p)}
      >
        {paused ? (
          <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" fill="currentColor" /></svg>
        ) : (
          <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h3.5v16H7zM13.5 4H17v16h-3.5z" fill="currentColor" /></svg>
        )}
      </button>

      <style jsx>{`
        .ulule-ticker {
          position: relative;
          display: flex;
          align-items: stretch;
          background: var(--ink);
          color: var(--white);
          font-family: var(--font-body);
        }
        .ulule-ticker__link {
          flex: 1;
          min-width: 0;
          overflow: hidden;
          display: flex;
          align-items: center;
          height: 44px;
          color: var(--white);
          text-decoration: none;
        }
        .ulule-ticker__link:hover :global(.ulule-ticker__item) { text-decoration: underline; text-underline-offset: 3px; }
        .ulule-ticker__link:focus-visible { outline: 3px solid var(--orange); outline-offset: -3px; }
        .ulule-ticker__track {
          display: flex;
          width: max-content;
          animation: ulule-ticker 45s linear infinite;
        }
        .ulule-ticker :global(.ulule-ticker__group) { display: flex; flex: none; }
        .ulule-ticker :global(.ulule-ticker__item) {
          display: inline-flex;
          align-items: center;
          white-space: nowrap;
          font-size: 15px;
          font-weight: 700;
        }
        .ulule-ticker :global(.ulule-ticker__dot) { margin: 0 28px; color: var(--orange); }
        .ulule-ticker:hover .ulule-ticker__track,
        .ulule-ticker:focus-within .ulule-ticker__track,
        .ulule-ticker.is-paused .ulule-ticker__track { animation-play-state: paused; }
        @keyframes ulule-ticker {
          from { transform: translateX(0); }
          to { transform: translateX(-50%); }
        }
        .ulule-ticker__pause {
          flex: none;
          width: 44px;
          display: grid;
          place-items: center;
          border: 0;
          border-left: 1px solid rgba(255, 255, 255, 0.18);
          background: var(--ink);
          color: var(--white);
          cursor: pointer;
        }
        .ulule-ticker__pause:hover { background: #2a2a2a; }
        .ulule-ticker__pause:focus-visible { outline: 3px solid var(--orange); outline-offset: -3px; }

        .sr-only {
          position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
          overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
        }

        /* Mouvement réduit : pas de défilement, la première phrase seule. */
        @media (prefers-reduced-motion: reduce) {
          .ulule-ticker__track { animation: none; width: 100%; padding: 0 16px; }
          .ulule-ticker :global(.ulule-ticker__group) { flex: 1 1 auto; min-width: 0; justify-content: center; }
          .ulule-ticker :global(.ulule-ticker__group[aria-hidden]),
          .ulule-ticker :global(.ulule-ticker__item) + :global(.ulule-ticker__item),
          .ulule-ticker :global(.ulule-ticker__dot),
          .ulule-ticker__pause { display: none; }
          .ulule-ticker :global(.ulule-ticker__item) { white-space: normal; }
          .ulule-ticker__link { height: auto; min-height: 44px; padding: 8px 0; justify-content: center; text-align: center; }
        }
      `}</style>
    </aside>
  )
}
