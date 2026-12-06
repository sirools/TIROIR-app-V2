import { useEffect, useRef, useState } from 'react'
import type { GetServerSideProps } from 'next'
import Head from 'next/head'
import { trackClick } from '../components/SiteVisitTracker'
import { LABYRINTHE_COOKIE, labyrintheCookieValue, labyrintheKeyOk } from '../lib/labyrintheCle'
import { CAMPAGNE_TEXTS } from '../locales/campagne.generated'
import p from '../components/labyrinthe/labyrinthe.module.css'

const t = CAMPAGNE_TEXTS.labyrinthe
/** Route qui sert les fichiers du jeu au navigateur porteur du cookie. */
const BASE = '/api/labyrinthe/'

/**
 * tiroir.app/labyrinthe?cle=… : le labyrinthe Torix 360°, contrepartie des
 * contributeurs Ulule. Privé et caché : sans la bonne clé, la page répond
 * comme une page introuvable ; noindex, exclue de robots.txt, absente du
 * sitemap et de toute page publique.
 *
 * Le jeu (labyrinthe/jeu/, copié de ~/TORIX360) est chargé tel quel dans
 * le navigateur, après le premier affichage. À la sortie (le canon ouvert
 * à minuit), l'écran final clôt le parcours.
 */
export default function Labyrinthe() {
  const [sorti, setSorti] = useState(false)
  const titre = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    let annule = false
    const lancer = async () => {
      const { configure } = await import('../labyrinthe/jeu/config.js')
      if (annule) return
      const petit = Math.min(window.screen.width, window.screen.height) < 768
      configure({
        base: BASE,
        taille: petit ? '2048' : '4096',
        onSortie: () => {
          trackClick('/labyrinthe', 'sortie')
          setSorti(true)
        },
      })
      // Le jeu démarre à l'import : il pose son canvas et lit l'interstitiel.
      await import('../labyrinthe/jeu/main.js')
    }
    void lancer()
    return () => { annule = true }
  }, [])

  useEffect(() => {
    if (sorti) titre.current?.focus()
  }, [sorti])

  return (
    <>
      <Head>
        <title>{t.metaTitle}</title>
        <meta name="robots" content="noindex, nofollow" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <link rel="stylesheet" href={`${BASE}main.css`} />
      </Head>
      <style jsx global>{`
        html, html body { margin: 0; height: 100%; overflow: hidden; background: black; overscroll-behavior: none; }
        /* Le canvas du jeu, ajouté à la fin du body : plein écran, quoi que
           contienne la page Next au-dessus. */
        body > canvas { display: block; position: fixed; inset: 0; touch-action: none; }
      `}</style>

      {/* Interstitiel du jeu (index.html d'origine), lu par interstitialComponent.js. */}
      {/* Un clic sur l'interstitiel ne traverse pas jusqu'aux portails (comme
          les panneaux des jeux, jeuOverlay.js). */}
      <div id="interstitial" style={{ display: 'none' }} onClick={e => e.stopPropagation()}>
        <div id="interstitial-content">
          <h2 id="interstitial-title"></h2>
          <p id="interstitial-subtitle"></p>
          <p id="interstitial-click">Cliquez pour continuer</p>
          <button id="interstitial-close">Explorer</button>
        </div>
      </div>

      {sorti && (
        <div className={p.fin} role="dialog" aria-modal="true" aria-labelledby="labyrinthe-fin">
          <div className={p.finContenu}>
            <h1 id="labyrinthe-fin" ref={titre} tabIndex={-1}>{t.endTitle}</h1>
            <p>{t.endText}</p>
            <img src="/logo-tiroir.svg" alt="Tiroir" width={48} height={48} />
          </div>
        </div>
      )}
    </>
  )
}

export const getServerSideProps: GetServerSideProps = async ({ query, res }) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  res.setHeader('Cache-Control', 'private, no-store')
  // Sans clé valide : la même réponse qu'une adresse qui n'existe pas.
  if (!labyrintheKeyOk(query.cle)) return { notFound: true }
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
  res.setHeader(
    'Set-Cookie',
    `${LABYRINTHE_COOKIE}=${labyrintheCookieValue()}; Path=/api/labyrinthe; Max-Age=2592000; HttpOnly; SameSite=Lax${secure}`,
  )
  return { props: {} }
}
