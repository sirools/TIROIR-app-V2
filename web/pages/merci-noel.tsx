import { existsSync } from 'fs'
import path from 'path'
import { useEffect, useRef, useState } from 'react'
import type { GetStaticProps } from 'next'
import Head from 'next/head'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/router'
import SceneNoel, { noelBootScript } from '../components/noel/SceneNoel'
import { trackClick } from '../components/SiteVisitTracker'
import { CROWDFUNDING, crowdfundingLink } from '../lib/crowdfunding'
import { campaignEnded, cleanPrenom, MERCI_NOEL_LOTTIE, MERCI_NOEL_PATH, simulatedNow } from '../lib/merciNoel'
import { useNoelCopy } from '../locales/noel'
import s from '../components/noel/noel.module.css'

const SITE = 'https://www.tiroir.app'
const OG_IMAGE = '/og/merci-noel.jpg'
const CONTACT = 'hello@tiroir.app'

type Props = {
  /** public/lottie/merci-noel.json présent au build : la scène est ce Lottie. */
  lottie: boolean
  /** Cagnotte terminée au moment où la page a été générée. */
  endedAtBuild: boolean
}

/**
 * tiroir.app/merci-noel : la page où Clément envoie chaque contributeur de
 * la cagnotte Ulule. Remercier (par son prénom, ?prenom=), émerveiller (la
 * scène), faire circuler la cagnotte. Hors navigation, hors sitemap,
 * noindex ; aucun compte. Textes : design/i18n/site/fr.json (noel).
 *
 * Le prénom n'est lu que dans le navigateur : jamais stocké, jamais envoyé
 * à la mesure (lib/siteEvents.ts le retire des pages vues).
 */
export default function MerciNoel({ lottie, endedAtBuild }: Props) {
  const { t } = useNoelCopy()
  const router = useRouter()
  const [prenom, setPrenom] = useState<string | null>(null)
  const [ended, setEnded] = useState(endedAtBuild)
  const [copied, setCopied] = useState(false)
  const [manual, setManual] = useState(false)
  const copiedTimer = useRef<number | undefined>(undefined)

  useEffect(() => {
    if (!router.isReady) return
    setPrenom(cleanPrenom(router.query.prenom))
    // ?date=2026-12-22 : relire la page à une autre date (affichage seulement).
    setEnded(campaignEnded(simulatedNow(router.query.date) ?? Date.now()))
  }, [router.isReady, router.query.prenom, router.query.date])

  useEffect(() => () => window.clearTimeout(copiedTimer.current), [])

  async function copyLink() {
    trackClick(MERCI_NOEL_PATH, 'copier-lien')
    const ok = await copyText(CROWDFUNDING.url)
    if (!ok) {
      setManual(true)
      return
    }
    setCopied(true)
    window.clearTimeout(copiedTimer.current)
    copiedTimer.current = window.setTimeout(() => setCopied(false), 3000)
  }

  const title = prenom ? t.titleNamed.replace('{prenom}', prenom) : t.title
  const [before, after] = t.question.split('{email}')

  return (
    <>
      <Head>
        <title>{t.meta.title}</title>
        <meta name="description" content={t.meta.description} />
        <meta name="robots" content="noindex, nofollow" />
        <meta property="og:type" content="website" />
        <meta property="og:locale" content="fr_FR" />
        <meta property="og:site_name" content="Tiroir" />
        <meta property="og:url" content={`${SITE}${MERCI_NOEL_PATH}`} />
        <meta property="og:title" content={t.meta.title} />
        <meta property="og:description" content={t.meta.description} />
        <meta property="og:image" content={`${SITE}${OG_IMAGE}`} />
        <meta property="og:image:type" content="image/jpeg" />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta property="og:image:alt" content={t.meta.imageAlt} />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={t.meta.title} />
        <meta name="twitter:description" content={t.meta.description} />
        <meta name="twitter:image" content={`${SITE}${OG_IMAGE}`} />
        {/* Choisit l'état de départ de la scène avant le premier affichage. */}
        <script dangerouslySetInnerHTML={{ __html: noelBootScript(lottie) }} />
      </Head>

      <div className={s.page}>
        <header className={s.top}>
          <Link href="/" className={s.logo} aria-label={t.home} prefetch={false}>
            <Image src="/logo-tiroir.svg" alt="" width={28} height={28} unoptimized />
            <span aria-hidden="true">Tiroir</span>
          </Link>
        </header>

        <main>
          <SceneNoel
            lottieSrc={lottie ? MERCI_NOEL_LOTTIE : null}
            label={t.scene}
            replay={t.replay}
            replayLabel={t.replayLabel}
          >
            <p className={s.eyebrow}>{ended ? t.eyebrowEnded : t.eyebrowLive}</p>
            <h1 className={s.title}>{title}</h1>
          </SceneNoel>

          <div className={s.content}>
            <p className={s.subtitle}>{t.subtitle}</p>
            <p className={s.message}>{t.message}</p>
            <p className={s.reward}>{t.reward}</p>

            {ended ? (
              <p className={s.ended}>{t.ended}</p>
            ) : (
              <section className={s.share} aria-labelledby="noel-share">
                <h2 id="noel-share" className={s.shareTitle}>{t.share.title}</h2>
                <p className={s.shareText}>{t.share.text}</p>
                <div className={s.actions}>
                  <button type="button" className={s.cta} onClick={copyLink}>
                    {copied ? <CheckIcon /> : <LinkIcon />}
                    {copied ? t.share.copied : t.share.copy}
                  </button>
                  <a
                    className={s.ctaGhost}
                    href={crowdfundingLink('merci-noel')}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={t.share.openLabel}
                    onClick={() => trackClick(MERCI_NOEL_PATH, 'voir-cagnotte')}
                  >
                    {t.share.open}
                  </a>
                </div>
                <p className={s.srOnly} aria-live="polite">{copied ? t.share.copied : ''}</p>
                {manual && <p className={s.manual}>{CROWDFUNDING.url}</p>}
              </section>
            )}

            <p className={s.signature}>{t.signature}</p>
          </div>
        </main>

        <footer className={s.footer}>
          {before}<a href={`mailto:${CONTACT}`}>{CONTACT}</a>{after}
        </footer>
      </div>
    </>
  )
}

/** Copie dans le presse-papiers ; repli pour les navigateurs anciens. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const area = document.createElement('textarea')
      area.value = text
      area.setAttribute('readonly', '')
      area.style.position = 'fixed'
      area.style.opacity = '0'
      document.body.appendChild(area)
      area.select()
      const ok = document.execCommand('copy')
      area.remove()
      return ok
    } catch {
      return false
    }
  }
}

function LinkIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

// Page générée au build (et régénérée toutes les heures : après le
// 21 décembre, le HTML montre directement la fin de campagne). La bascule
// elle-même se fait dans le navigateur, sur la date.
// Français seulement : /en/merci-noel (et /de, /es) renvoie vers la page
// française (middleware.ts, lib/localeRouting.ts : FRENCH_ONLY_PATHS).
export const getStaticProps: GetStaticProps<Props> = async () => {
  const lottie = existsSync(path.join(process.cwd(), 'public', MERCI_NOEL_LOTTIE))
  return { props: { lottie, endedAtBuild: campaignEnded() }, revalidate: 3600 }
}
