import { existsSync } from 'fs'
import { join } from 'path'
import { useEffect, useRef, useState } from 'react'
import type { GetServerSideProps } from 'next'
import Head from 'next/head'
import SceneNoel from '../components/noel/SceneNoel'
import { trackClick } from '../components/SiteVisitTracker'
import { CADRES } from '../components/noel/sceneGeometry'
import { CROWDFUNDING } from '../lib/crowdfunding'
import { campaignEnded, cleanPrenom, simulatedNow } from '../lib/merciNoel'
import { labyrintheKeyOk } from '../lib/labyrintheCle'
import { labyrintheOuvert } from '../lib/labyrintheFermeture'
import { CAMPAGNE_TEXTS } from '../locales/campagne.generated'
import p from '../components/noel/merciNoel.module.css'

const t = CAMPAGNE_TEXTS.merciNoel
const PAGE = '/merci-noel'
/** Lien de la cagnotte, tel qu'il se partage (copié, puis ouvert). */
const CAGNOTTE = CROWDFUNDING.url

interface Props {
  prenom: string | null
  ended: boolean
  /** Lien du labyrinthe, clé comprise ; null sans clé valide. */
  labyrinthe: string | null
  lottie: boolean
  origin: string
}

/**
 * tiroir.app/merci-noel : la page vers laquelle Clément envoie chaque
 * contributeur de la collecte Ulule. Hors référencement (noindex, absente
 * du sitemap et de la navigation), sans compte. Le prénom (?prenom=) n'est
 * ni stocké ni mesuré ; la clé (?cle=) ouvre le bouton du labyrinthe.
 */
export default function MerciNoel({ prenom, ended, labyrinthe, lottie, origin }: Props) {
  const [copie, setCopie] = useState<'idle' | 'ok' | 'echec'>('idle')
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const copier = async () => {
    trackClick(PAGE, 'copier-lien')
    let ok = false
    try {
      await navigator.clipboard.writeText(CAGNOTTE)
      ok = true
    } catch {
      // Repli des navigateurs sans API presse-papiers.
      try {
        const area = document.createElement('textarea')
        area.value = CAGNOTTE
        area.setAttribute('readonly', '')
        area.style.position = 'fixed'
        area.style.opacity = '0'
        document.body.appendChild(area)
        area.select()
        ok = document.execCommand('copy')
        area.remove()
      } catch {
        ok = false
      }
    }
    setCopie(ok ? 'ok' : 'echec')
    window.clearTimeout(timer.current)
    if (ok) timer.current = window.setTimeout(() => setCopie('idle'), 3000)
  }

  const titre = prenom ? t.titleWithName.replace('{prenom}', prenom) : t.title
  const total = CADRES.portrait.sapins.length

  return (
    <>
      <Head>
        <title>{t.metaTitle}</title>
        <meta name="description" content={t.metaDescription} />
        <meta name="robots" content="noindex, nofollow" />
        <meta property="og:type" content="website" />
        <meta property="og:locale" content="fr_FR" />
        <meta property="og:site_name" content="Tiroir" />
        <meta property="og:title" content={t.metaTitle} />
        <meta property="og:description" content={t.metaDescription} />
        <meta property="og:url" content={`${origin}${PAGE}`} />
        <meta property="og:image" content={`${origin}/og/merci-noel.jpg`} />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta property="og:image:alt" content={t.ogAlt} />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={t.metaTitle} />
        <meta name="twitter:description" content={t.metaDescription} />
        <meta name="twitter:image" content={`${origin}/og/merci-noel.jpg`} />
      </Head>

      <main className={p.page}>
        <SceneNoel
          lottie={lottie}
          description={t.sceneLabel.replace('{total}', String(total))}
          rejouer={t.replay}
          onRejouer={() => trackClick(PAGE, 'rejouer')}
          titre={
            <>
              <p className={p.surtitre}>{ended ? t.eyebrowEnded : t.eyebrow}</p>
              <h1 id="merci-noel-titre" className={p.titre}>{titre}</h1>
              <p className={p.soustitre}>{t.subtitle}</p>
            </>
          }
        />

        <div className={p.corps}>
          <p className={p.message}>{t.message}</p>

          <div className={p.contrepartie}>
            <p>{t.reward}</p>
            {labyrinthe && (
              <a className={`btn btn-primary ${p.bouton}`} href={labyrinthe} onClick={() => trackClick(PAGE, 'labyrinthe')}>
                {t.rewardButton}
              </a>
            )}
          </div>

          {ended ? (
            <p className={p.fin}>{t.ended}</p>
          ) : (
            <section className={p.partage} aria-labelledby="merci-noel-partage">
              <h2 id="merci-noel-partage">{t.shareTitle}</h2>
              <p>{t.shareText}</p>
              <div className={p.boutons}>
                <button type="button" className={`btn btn-primary ${p.bouton}`} onClick={copier}>
                  {copie === 'ok' ? (
                    <>
                      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                        <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                      {t.copied}
                    </>
                  ) : t.copyButton}
                </button>
                <a
                  className={`btn btn-secondary ${p.bouton}`}
                  href={CAGNOTTE}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackClick(PAGE, 'voir-cagnotte')}
                >
                  {t.viewButton}
                </a>
              </div>
              <p className={p.statut} role="status" aria-live="polite">
                {copie === 'ok' && t.copied}
                {copie === 'echec' && (
                  <>
                    {t.copyFailed} <span className={p.lien}>{CAGNOTTE}</span>
                  </>
                )}
              </p>
            </section>
          )}

          <p className={p.signature}>{t.signature}</p>
        </div>

        <footer className={p.pied}>
          <img src="/logo-tiroir.svg" alt="Tiroir" width={36} height={36} />
          <p>
            {t.footerQuestion} <a href="mailto:hello@tiroir.app">hello@tiroir.app</a>
          </p>
        </footer>
      </main>
    </>
  )
}

export const getServerSideProps: GetServerSideProps<Props> = async ({ query, locale, req, res }) => {
  // Page en français seulement : les autres langues reviennent ici, lien intact.
  if (locale && locale !== 'fr') {
    const qs = new URLSearchParams(
      Object.entries(query).flatMap(([k, v]) => (Array.isArray(v) ? v.map(x => [k, x]) : v != null ? [[k, v]] : [])),
    ).toString()
    return { redirect: { destination: `${PAGE}${qs ? `?${qs}` : ''}`, permanent: false, locale: false } as never }
  }

  // Jamais en cache partagé (le prénom est dans la page), jamais indexée.
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-Robots-Tag', 'noindex, nofollow')

  // Relecture de la fin de campagne (?simuler=2026-12-22) : hors production.
  const now = simulatedNow(query.simuler, process.env.VERCEL_ENV !== 'production') ?? Date.now()
  const cle = Array.isArray(query.cle) ? query.cle[0] : query.cle
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || 'www.tiroir.app'
  const proto = (req.headers['x-forwarded-proto'] as string) || (host.startsWith('localhost') ? 'http' : 'https')

  return {
    props: {
      prenom: cleanPrenom(query.prenom),
      ended: campaignEnded(now),
      // Plus de bouton une fois le labyrinthe refermé (lib/labyrintheFermeture.ts).
      labyrinthe: labyrintheOuvert(now) && labyrintheKeyOk(cle) ? `/labyrinthe?cle=${encodeURIComponent(cle as string)}` : null,
      // Déposer l'export dans public/lottie/merci-noel.json suffit (next.config.js
      // l'embarque dans la fonction de cette page).
      lottie: existsSync(join(process.cwd(), 'public', 'lottie', 'merci-noel.json')),
      origin: `${proto}://${host.split(',')[0].trim()}`,
    },
  }
}
