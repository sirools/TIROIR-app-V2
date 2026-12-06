import { useEffect, useRef, useState } from 'react'
import type { GetServerSideProps } from 'next'
import Head from 'next/head'
import { trackClick } from '../components/SiteVisitTracker'
import { LABYRINTHE_COOKIE, labyrintheCookieValue, labyrintheKeyOk } from '../lib/labyrintheCle'
import { CAMPAGNE_TEXTS } from '../locales/campagne.generated'
import { fill, formatEur } from '../locales'
import { displayVatRate, withVat } from '../lib/offers'
import { subscriptionPlanFor } from '../lib/stripeConfig'
import { subscribePath } from '../lib/subscribeFlow'
import { discounted, PROMO_NOEL, promoFor } from '../lib/promoNoel'
import { pistesDeposees, type Pistes } from '../lib/labyrintheSon'
import { pisteDuMonde, useBandeSon } from '../components/labyrinthe/useBandeSon'
import p from '../components/labyrinthe/labyrinthe.module.css'

const t = CAMPAGNE_TEXTS.labyrinthe
/** Route qui sert les fichiers du jeu au navigateur porteur du cookie. */
const BASE = '/api/labyrinthe/'

/** Le cadeau de Noël de l'écran final (lib/promoNoel.ts), tant qu'il est valable. */
interface Offre {
  texte: string
  liens: { href: string; label: string }[]
}

interface Props {
  offre: Offre | null
  /** Bande son déposée dans le bucket privé (lib/labyrintheSon.ts). */
  pistes: Pistes
  /** Raccourcis de test ?jeu=… : jamais en production (ils sautent la combinaison). */
  raccourcis: boolean
}

/** Œuvre de Clément Ougier : tous droits réservés (labyrinthe/LICENCE.md). */
const AUTEUR = 'Clément Ougier'

/**
 * tiroir.app/labyrinthe?cle=… : le labyrinthe Torix 360°, contrepartie des
 * contributeurs Ulule. Privé et caché : sans la bonne clé, la page répond
 * comme une page introuvable ; noindex, exclue de robots.txt, absente du
 * sitemap et de toute page publique.
 *
 * Le jeu (labyrinthe/jeu/, copié de ~/TORIX360) est chargé tel quel dans
 * le navigateur, après le premier affichage. La porte dorée du dernier
 * monde ne s'ouvre qu'au joueur venu par la bonne suite de fioles
 * (labyrinthe/jeu/chemin.js) ; sinon une énigme s'affiche. Derrière la
 * porte, l'écran final clôt le parcours.
 *
 * Le labyrinthe, ses images et sa bande son sont l'œuvre de Clément
 * Ougier, tous droits réservés : ils ne relèvent pas de la licence MIT du
 * dépôt (labyrinthe/LICENCE.md).
 */
export default function Labyrinthe({ offre, pistes, raccourcis }: Props) {
  const [sorti, setSorti] = useState(false)
  const [indice, setIndice] = useState<'ouverte' | 'close' | null>(null)
  const titre = useRef<HTMLHeadingElement>(null)
  const son = useBandeSon(pistes)
  const jouer = useRef(son.jouer)
  jouer.current = son.jouer

  useEffect(() => {
    let annule = false
    const lancer = async () => {
      const { configure } = await import('../labyrinthe/jeu/config.js')
      if (annule) return
      const petit = Math.min(window.screen.width, window.screen.height) < 768
      configure({
        base: BASE,
        taille: petit ? '2048' : '4096',
        raccourcis,
        onPorte: () => setIndice('ouverte'),
        onPorteClose: () => setIndice('close'),
        onMonde: (i: number) => jouer.current(pisteDuMonde(i)),
        onSortie: () => {
          trackClick('/labyrinthe', 'sortie')
          jouer.current('fin')
          setSorti(true)
        },
      })
      // Signature de l'auteur, pour qui ouvre la console.
      console.info(`%cLabyrinthe Torix 360° — © 2025–2026 ${AUTEUR}. Œuvre originale, tous droits réservés.`, 'font-weight:bold')
      // Le jeu démarre à l'import : il pose son canvas et lit l'interstitiel.
      await import('../labyrinthe/jeu/main.js')
    }
    void lancer()
    return () => { annule = true }
  }, [raccourcis])

  useEffect(() => {
    if (sorti) titre.current?.focus()
  }, [sorti])

  // L'indice de la porte (ou l'énigme) s'efface de lui-même.
  useEffect(() => {
    if (!indice) return
    const id = window.setTimeout(() => setIndice(null), indice === 'close' ? 12000 : 7000)
    return () => window.clearTimeout(id)
  }, [indice])

  return (
    <>
      <Head>
        <title>{t.metaTitle}</title>
        <meta name="robots" content="noindex, nofollow" />
        <meta name="author" content={AUTEUR} />
        <meta name="copyright" content={t.copyright} />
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

      <p className={p.indice} role="status" aria-live="polite">
        {indice && !sorti ? (indice === 'ouverte' ? t.doorHint : t.doorClosed) : ''}
      </p>

      {son.disponible && (
        <button
          type="button"
          className={p.son}
          aria-pressed={son.actif}
          aria-label={son.actif ? t.soundOn : t.soundOff}
          title={son.actif ? t.soundOn : t.soundOff}
          onClick={e => { e.stopPropagation(); son.basculer() }}
        >
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" />
            {son.actif
              ? <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />
              : <path d="M17 9l5 6M22 9l-5 6" />}
          </svg>
        </button>
      )}

      {!sorti && <p className={p.copyright}>{t.copyright}</p>}

      {sorti && (
        <div className={p.fin} role="dialog" aria-modal="true" aria-labelledby="labyrinthe-fin">
          <div className={p.finContenu}>
            <h1 id="labyrinthe-fin" ref={titre} tabIndex={-1}>{t.endTitle}</h1>
            <p>{t.endText}</p>
            <img src="/logo-tiroir.svg" alt="Tiroir" width={48} height={48} />
            {offre && (
              <section className={p.cadeau} aria-labelledby="labyrinthe-cadeau">
                <h2 id="labyrinthe-cadeau">{t.offerTitle}</h2>
                <p>{offre.texte}</p>
                <div className={p.liens}>
                  {offre.liens.map((l, i) => (
                    <a
                      key={l.href}
                      href={l.href}
                      className={i === 0 ? p.lienPrincipal : p.lien}
                      onClick={() => trackClick('/labyrinthe', i === 0 ? 'premium-annuel' : 'premium-mensuel')}
                    >
                      {l.label}
                    </a>
                  ))}
                </div>
              </section>
            )}
            <p className={p.copyrightFin}>{t.copyright}</p>
          </div>
        </div>
      )}
    </>
  )
}

/** Les deux liens vers Premium, code compris, avec le prix TTC réduit. */
function offreNoel(now = Date.now()): Offre | null {
  const promo = promoFor(PROMO_NOEL.code, 'premium', now)
  if (!promo) return null
  const vat = displayVatRate()
  const ligne = (period: 'yearly' | 'monthly', modele: string) => {
    const plan = subscriptionPlanFor('premium', period)
    if (!plan) return null
    const full = withVat(plan.amount / 100, vat)
    return {
      href: subscribePath('premium', period, promo.code),
      label: fill(modele, { price: formatEur(discounted(full, promo), 'fr'), full: formatEur(full, 'fr') }),
    }
  }
  const liens = [ligne('yearly', t.offerYearly), ligne('monthly', t.offerMonthly)].filter((l): l is Offre['liens'][number] => !!l)
  if (!liens.length) return null
  const date = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' })
    .format(promo.until - 1)
  return { texte: fill(t.offerText, { percent: String(promo.percentOff), code: promo.code, date }), liens }
}

export const getServerSideProps: GetServerSideProps<Props> = async ({ query, res }) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  res.setHeader('Cache-Control', 'private, no-store')
  // Sans clé valide : la même réponse qu'une adresse qui n'existe pas.
  if (!labyrintheKeyOk(query.cle)) return { notFound: true }
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
  res.setHeader(
    'Set-Cookie',
    `${LABYRINTHE_COOKIE}=${labyrintheCookieValue()}; Path=/api/labyrinthe; Max-Age=2592000; HttpOnly; SameSite=Lax${secure}`,
  )
  return {
    props: {
      offre: offreNoel(),
      pistes: await pistesDeposees(),
      raccourcis: process.env.VERCEL_ENV !== 'production',
    },
  }
}
