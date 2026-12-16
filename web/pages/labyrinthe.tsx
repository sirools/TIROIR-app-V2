import { useEffect, useRef, useState } from 'react'
import type { GetServerSideProps } from 'next'
import Head from 'next/head'
import { trackClick } from '../components/SiteVisitTracker'
import { LABYRINTHE_COOKIE, labyrintheCookieValue, labyrintheKeyOk } from '../lib/labyrintheCle'
import { invitationsDe, jetonDe, JOUEUR_COOKIE, joueurDuJeton } from '../lib/labyrintheJoueur'
import { dejaAbonne, dejaContributeur, ouvrirParcours } from '../lib/labyrintheParcours'
import { CROWDFUNDING, crowdfundingLink, crowdfundingLive } from '../lib/crowdfunding'
import { CAMPAGNE_TEXTS } from '../locales/campagne.generated'
import { fill, formatEur } from '../locales'
import { displayVatRate, withVat } from '../lib/offers'
import { siteUrl, subscriptionPlanFor } from '../lib/stripeConfig'
import { subscribePath } from '../lib/subscribeFlow'
import { discounted, PROMO_LABYRINTHE, PROMO_NOEL, promoFor } from '../lib/promoNoel'
import { pistesDeposees, type Pistes } from '../lib/labyrintheSon'
import { labyrintheOuvert } from '../lib/labyrintheFermeture'
import { simulatedNow } from '../lib/merciNoel'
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
  /** Entrées à offrir : la récompense de l'inscrit qui paie déjà Tiroir (lib/labyrintheJoueur.ts). */
  invitations: string[]
  /**
   * Portes vers la collecte Ulule, avec son dernier jour : seulement pour un
   * joueur venu par un lien personnel, tant que la collecte est ouverte.
   */
  collecte: { fin: string } | null
  /** Bande son déposée dans le bucket privé (lib/labyrintheSon.ts). */
  pistes: Pistes
  /** Raccourcis de test ?jeu=… : jamais en production (ils sautent la combinaison). */
  raccourcis: boolean
}

/** Après la fin de la collecte Ulule, l'écran de clôture remplace le jeu (lib/labyrintheFermeture.ts). */
type PageProps = (Props & { ferme: false }) | { ferme: true }

export default function PageLabyrinthe(props: PageProps) {
  return props.ferme ? <LabyrintheFerme /> : <Labyrinthe {...props} />
}

/** Le labyrinthe refermé : rien du jeu n'est chargé. */
function LabyrintheFerme() {
  return (
    <>
      <Head>
        <title>{t.metaTitle}</title>
        <meta name="robots" content="noindex, nofollow" />
        <meta name="author" content={AUTEUR} />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
      </Head>
      <style jsx global>{`
        html, html body { margin: 0; height: 100%; background: black; }
      `}</style>
      <div className={p.fin} role="main" aria-labelledby="labyrinthe-ferme">
        <div className={p.finContenu}>
          <h1 id="labyrinthe-ferme">{t.closedTitle}</h1>
          <p>{t.closedText}</p>
          <img src="/logo-tiroir.svg" alt="Tiroir" width={48} height={48} />
          <div className={`${p.liens} ${p.retourFin}`}>
            <a href="/" className={p.lien} onClick={() => trackClick('/labyrinthe', 'retour-site-ferme')}>{t.endBackToSite}</a>
          </div>
          <p className={p.copyrightFin}>{t.copyright}</p>
        </div>
      </div>
    </>
  )
}

/** Les six mondes du labyrinthe (labyrinthe/jeu/progression.js). */
const MONDES = 6
/** Nombre de fioles gardées dans le fil d'Ariane. */
const FIL = 4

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
function Labyrinthe({ offre, invitations, collecte, pistes, raccourcis }: Props) {
  const [sorti, setSorti] = useState(false)
  /** Ce que dit la porte en s'ouvrant : l'énigme du bonus, ou son message caché (chemin de fioles trouvé). */
  const [indice, setIndice] = useState<'ouverte' | 'secret' | null>(null)
  const [monde, setMonde] = useState(0)
  const [abandon, setAbandon] = useState(false)
  const [copie, setCopie] = useState<number | null>(null)
  /**
   * Le cadeau derrière la porte : un an de Premium, code personnel du compte
   * connecté (/api/labyrinthe/cadeau). Sans compte : se connecter d'abord.
   * Sans coupon configuré ou en panne : le code NOEL24, comme avant.
   */
  const [cadeau, setCadeau] = useState<
    { etat: 'attente' } | { etat: 'code'; code: string; lien: string } | { etat: 'connexion' } | { etat: 'aucun' }
  >({ etat: 'attente' })
  /** Fil d'Ariane : les dernières fioles traversées (leur monde), et leurs couleurs (labyrinthe/jeu/fioles.js). */
  const [fil, setFil] = useState<number[]>([])
  const [fioles, setFioles] = useState<{ couleurs: number[]; noms: string[] }>({ couleurs: [], noms: [] })
  const titre = useRef<HTMLHeadingElement>(null)
  /** La cagnotte, avec la porte d'où part le clic (lue dans l'export Ulule). */
  const cagnotte = (porte: string) => crowdfundingLink(`labyrinthe-${porte}`)
  /** Sortie ou abandon du joueur (accès personnel) : noté côté serveur, sans bloquer. */
  const noter = (quoi: 'sortie' | 'abandon') => {
    void fetch(`${BASE}parcours`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ quoi }), keepalive: true,
    }).catch(() => {})
  }
  const son = useBandeSon(pistes)
  const jouer = useRef(son.jouer)
  jouer.current = son.jouer

  useEffect(() => {
    let annule = false
    const lancer = async () => {
      const { configure } = await import('../labyrinthe/jeu/config.js')
      const { charger, cleDe, enregistrer } = await import('../labyrinthe/jeu/progression.js')
      if (annule) return
      // La progression est gardée dans ce navigateur : le joueur reprend où il était.
      const cle = cleDe(new URLSearchParams(window.location.search).get('j'))
      const reprise = charger(window.localStorage, cle)
      const { COULEURS, NOMS } = await import('../labyrinthe/jeu/fioles.js')
      if (annule) return
      setFioles({ couleurs: COULEURS, noms: NOMS })
      setFil(reprise ? reprise.passages.slice(-FIL) : [])
      const petit = Math.min(window.screen.width, window.screen.height) < 768
      configure({
        base: BASE,
        taille: petit ? '2048' : '4096',
        raccourcis,
        reprise,
        onProgression: (etat: { passages: number[] }) => {
          enregistrer(window.localStorage, cle, etat)
          setFil(etat.passages.slice(-FIL))
        },
        onPorte: (secret: boolean) => setIndice(secret ? 'secret' : 'ouverte'),
        onMonde: (i: number) => { setMonde(i); jouer.current(pisteDuMonde(i)) },
        onSortie: () => {
          trackClick('/labyrinthe', 'sortie')
          noter('sortie')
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

  // Derrière la porte : le code personnel (pas pour qui paie déjà Tiroir, qui reçoit des entrées à offrir).
  useEffect(() => {
    if (!sorti || !offre) return
    let annule = false
    fetch(`${BASE}cadeau`, { method: 'POST' })
      .then(async r => {
        const json = await r.json().catch(() => ({}))
        if (annule) return
        if (r.ok && json.code && json.lien) setCadeau({ etat: 'code', code: json.code, lien: json.lien })
        else setCadeau(r.status === 401 ? { etat: 'connexion' } : { etat: 'aucun' })
      })
      .catch(() => { if (!annule) setCadeau({ etat: 'aucun' }) })
    return () => { annule = true }
  }, [sorti, offre])

  // L'indice de la porte (et l'énigme ou le message caché) s'efface de lui-même.
  useEffect(() => {
    if (!indice) return
    const id = window.setTimeout(() => setIndice(null), 12000)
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
          {collecte && (
            <p className={p.collecte}>
              {fill(t.collecteInterstitial, { date: collecte.fin })}{' '}
              <a
                href={cagnotte(`monde-${monde + 1}`)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={e => { e.stopPropagation(); trackClick('/labyrinthe', 'ulule-monde') }}
              >
                {t.collecteLink}
              </a>
            </p>
          )}
        </div>
      </div>

      <p className={p.indice} role="status" aria-live="polite">
        {indice && !sorti ? `${t.doorHint} ${indice === 'secret' ? t.doorSecret : t.doorRiddle}` : ''}
      </p>

      {collecte && !sorti && (
        <button type="button" className={p.abandon} onClick={e => { e.stopPropagation(); setAbandon(true) }}>
          {t.giveUp}
        </button>
      )}

      {abandon && collecte && !sorti && (
        <div className={`${p.fin} ${p.abandonEcran}`} role="dialog" aria-modal="true" aria-labelledby="labyrinthe-abandon" onClick={e => e.stopPropagation()}>
          <div className={p.finContenu}>
            <h2 id="labyrinthe-abandon" className={p.abandonTitre}>{t.giveUpTitle}</h2>
            <p>{fill(t.giveUpText, { date: collecte.fin })}</p>
            <div className={p.liens}>
              <a
                href={cagnotte('abandon')}
                target="_blank"
                rel="noopener noreferrer"
                className={p.lienPrincipal}
                onClick={() => { trackClick('/labyrinthe', 'ulule-abandon'); noter('abandon') }}
              >
                {t.collecteLink}
              </a>
              <button type="button" className={p.lien} autoFocus onClick={() => setAbandon(false)}>{t.giveUpBack}</button>
            </div>
          </div>
        </div>
      )}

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

      {/* Retour vers le site : toujours à portée pendant le jeu, à gauche du bouton du son. */}
      {!sorti && (
        <a
          href="/"
          className={`${p.retour}${son.disponible ? ` ${p.retourAvecSon}` : ''}`}
          onClick={e => { e.stopPropagation(); trackClick('/labyrinthe', 'retour-site') }}
        >
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M15 5l-7 7 7 7" />
          </svg>
          {t.backToSite}
        </a>
      )}

      {/* Repère : dans quel monde on se trouve, sur les six. */}
      {!sorti && (
        <p className={p.repere}>
          <span className={p.repereTexte}>{fill(t.worldOf, { n: String(monde + 1), total: String(MONDES) })}</span>
          {fil.length > 0 && (
            <span
              className={p.fil}
              role="img"
              aria-label={fill(t.trail, { liste: fil.map(i => fioles.noms[i]).join(', ') })}
            >
              {fil.map((i, k) => (
                <span key={k} style={{ background: `#${(fioles.couleurs[i] ?? 0xffffff).toString(16).padStart(6, '0')}` }} />
              ))}
            </span>
          )}
        </p>
      )}

      {!sorti && <p className={p.copyright}>{t.copyright}</p>}

      {sorti && (
        <div className={p.fin} role="dialog" aria-modal="true" aria-labelledby="labyrinthe-fin">
          <div className={p.finContenu}>
            <h1 id="labyrinthe-fin" ref={titre} tabIndex={-1}>{t.endTitle}</h1>
            <p>{t.endText}</p>
            <img src="/logo-tiroir.svg" alt="Tiroir" width={48} height={48} />
            {offre && cadeau.etat === 'attente' && <p role="status">{t.giftLoading}</p>}
            {offre && cadeau.etat === 'code' && (
              <section className={p.cadeau} aria-labelledby="labyrinthe-cadeau">
                <h2 id="labyrinthe-cadeau">{t.giftTitle}</h2>
                <p>{fill(t.giftText, { code: cadeau.code, date: DATE_CADEAU })}</p>
                <div className={p.liens}>
                  <a href={cadeau.lien} className={p.lienPrincipal} onClick={() => trackClick('/labyrinthe', 'cadeau-premium')}>
                    {t.giftCta}
                  </a>
                </div>
              </section>
            )}
            {offre && cadeau.etat === 'connexion' && (
              <section className={p.cadeau} aria-labelledby="labyrinthe-cadeau">
                <h2 id="labyrinthe-cadeau">{t.giftTitle}</h2>
                <p>{t.giftLogin}</p>
                <div className={p.liens}>
                  {/* Au retour, la progression gardée ramène devant la porte (progression.js). */}
                  <a
                    href={`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`}
                    className={p.lienPrincipal}
                    onClick={() => trackClick('/labyrinthe', 'cadeau-connexion')}
                  >
                    {t.giftLoginCta}
                  </a>
                </div>
              </section>
            )}
            {offre && cadeau.etat === 'aucun' && (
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
            {collecte && (
              <section className={p.cadeau} aria-labelledby="labyrinthe-collecte">
                <p id="labyrinthe-collecte">{fill(t.endCollecte, { date: collecte.fin })}</p>
                <div className={p.liens}>
                  <a
                    href={cagnotte('sortie')}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={p.lien}
                    onClick={() => trackClick('/labyrinthe', 'ulule-sortie')}
                  >
                    {t.collecteLink}
                  </a>
                </div>
              </section>
            )}
            {invitations.length > 0 && (
              <section className={p.cadeau} aria-labelledby="labyrinthe-parrainage">
                <h2 id="labyrinthe-parrainage">{t.inviteTitle}</h2>
                <p>{t.inviteText}</p>
                <ul className={p.invitations}>
                  {invitations.map((lien, i) => (
                    <li key={lien}>
                      <label htmlFor={`labyrinthe-entree-${i}`}>{fill(t.inviteLabel, { n: String(i + 1) })}</label>
                      <input id={`labyrinthe-entree-${i}`} readOnly value={lien} onFocus={e => e.currentTarget.select()} />
                      <button
                        type="button"
                        className={p.lien}
                        onClick={() => {
                          void navigator.clipboard?.writeText(lien).then(() => setCopie(i)).catch(() => {})
                          trackClick('/labyrinthe', 'invitation-copiee')
                        }}
                      >
                        <span aria-live="polite">{copie === i ? t.inviteCopied : t.inviteCopy}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <div className={`${p.liens} ${p.retourFin}`}>
              <a href="/" className={p.lien} onClick={() => trackClick('/labyrinthe', 'retour-site-fin')}>{t.endBackToSite}</a>
            </div>
            <p className={p.copyrightFin}>{t.copyright}</p>
          </div>
        </div>
      )}
    </>
  )
}

/** Fin de validité du code personnel, pour l'écran final. */
const DATE_CADEAU = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' })
  .format(PROMO_LABYRINTHE.until - 1)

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

export const getServerSideProps: GetServerSideProps<PageProps> = async ({ query, res }) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  res.setHeader('Cache-Control', 'private, no-store')
  // Deux façons d'entrer : le lien personnel d'un joueur (?j=, inscrit ou
  // invité) ou la clé partagée des contributeurs Ulule (?cle=). Sinon, ou
  // si le lien a été coupé : la même réponse qu'une adresse qui n'existe pas.
  const joueur = joueurDuJeton(query.j)
  if (!joueur && !labyrintheKeyOk(query.cle)) return { notFound: true }
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
  const cookie = (nom: string, valeur: string | null) =>
    `${nom}=${valeur ?? ''}; Path=/api/labyrinthe; Max-Age=${valeur ? 2592000 : 0}; HttpOnly; SameSite=Lax${secure}`
  // Fermé à la fin de la collecte Ulule (lib/labyrintheFermeture.ts) : l'écran
  // de clôture, et plus de cookie pour les fichiers du jeu. Relecture hors
  // production : ?simuler=2026-12-22.
  const now = simulatedNow(query.simuler, process.env.VERCEL_ENV !== 'production') ?? Date.now()
  if (!labyrintheOuvert(now)) {
    res.setHeader('Set-Cookie', [cookie(LABYRINTHE_COOKIE, null), cookie(JOUEUR_COOKIE, null)])
    return { props: { ferme: true } }
  }
  if (joueur && (await ouvrirParcours(joueur)).revoque) return { notFound: true }
  res.setHeader('Set-Cookie', [
    cookie(LABYRINTHE_COOKIE, labyrintheCookieValue()),
    // Le joueur, pour noter sa sortie ou son abandon ; effacé pour un contributeur.
    cookie(JOUEUR_COOKIE, joueur ? jetonDe(joueur.sujet) : null),
  ])
  // L'inscrit qui paie déjà Tiroir n'a que faire du code : il reçoit des entrées à offrir.
  const abonne = joueur?.genre === 'inscrit' && await dejaAbonne(joueur.compte)
  const finCollecte = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', timeZone: 'Europe/Paris' })
    .format(new Date(CROWDFUNDING.endDate))
  return {
    props: {
      ferme: false,
      offre: abonne ? null : offreNoel(),
      invitations: abonne && joueur ? invitationsDe(joueur.compte).map(chemin => `${siteUrl()}${chemin}`) : [],
      // Pas de porte vers la collecte pour qui l'a déjà soutenue (contributeur inscrit).
      collecte: joueur && crowdfundingLive() && !(joueur.genre === 'inscrit' && await dejaContributeur(joueur.compte))
        ? { fin: finCollecte } : null,
      pistes: await pistesDeposees(),
      raccourcis: process.env.VERCEL_ENV !== 'production',
    },
  }
}
