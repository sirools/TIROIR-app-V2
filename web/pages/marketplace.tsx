import Head from 'next/head'
import Link from 'next/link'
import { HandCoins, Leaf, ShieldCheck, Camera, Tag, HeartHandshake } from 'lucide-react'
import HeaderTiroirWeb from '../components/layout/HeaderTiroirWeb'
import FooterTiroirWeb from '../components/layout/FooterTiroirWeb'
import { localeLinks } from '../components/layout/LocaleLinks'
import { CircularEconomy } from '../components/home/Market'
import { CHARITY } from '../lib/charity'
import { useCopy } from '../locales'
import s from '../components/marketplace/marketplace.module.css'

// Tiroir Marketplace : la page de la marque (20/12/2026), plus loin que le
// bloc de l'accueil. Le fil : l'économie circulaire, et une association par
// métier soutenue par un don facultatif de l'acheteur (lib/charity.ts).
//
// Honnêteté : le don n'est pas encore ouvert (CHARITY.liveForBuyers) et
// l'accord de l'association n'est pas signé ; la page le dit (« partenariat
// proposé », « ouvert dès l'accord signé ») et ne présente personne comme
// partenaire. Pas de logo d'association sans son autorisation : nom et lien.
// Textes : design/i18n/site/<langue>.json, section « marketplacePage ».

const CONTACT = 'mailto:hello@tiroir.app?subject=Tiroir%20Marketplace'
const CHARITY_CONTACT = 'mailto:hello@tiroir.app?subject=Tiroir%20Marketplace%20%E2%80%94%20une%20association'
const STEP_ICONS = [Camera, Tag, ShieldCheck]
const CARD_ICONS = [HeartHandshake, Leaf, HandCoins]

export default function Marketplace() {
  const { t: { marketplacePage: t, home: { market } }, locale } = useCopy()
  return (
    <>
      <Head>
        <title>{t.meta.title}</title>
        <meta name="description" content={t.meta.description} />
        {localeLinks(locale, '/marketplace')}
      </Head>

      <HeaderTiroirWeb />

      <main className={s.page}>
        {/* ── Accroche ── */}
        <section className={s.hero} aria-labelledby="mp-titre">
          <div className={s.wrap}>
            <div className={s.heroGrid}>
              <div>
                <p className={s.eyebrow}>{t.eyebrow} <span className={s.beta}>{t.beta}</span></p>
                <h1 id="mp-titre" className={s.h1}>{t.title}</h1>
                <p className={s.lead}>{t.sub}</p>
                <div className={s.ctas}>
                  <a href={CONTACT} className={s.ctaPrimary}>{t.cta}</a>
                  <Link href="/pricing" className={s.ctaSecondary}>{t.ctaSecondary}</Link>
                </div>
              </div>
              <CircularEconomy label={market.animLabel} />
            </div>
          </div>
        </section>

        {/* ── Comment ça marche ── */}
        <section className={s.section} aria-labelledby="mp-comment">
          <div className={s.wrap}>
            <h2 id="mp-comment" className={s.h2}>{t.how.title}</h2>
            <ol className={s.steps}>
              {t.how.steps.map((step, i) => {
                const Icon = STEP_ICONS[i] ?? Tag
                return (
                  <li key={step.title} className={s.card}>
                    <span className={s.icon}><Icon size={22} aria-hidden="true" /></span>
                    <h3 className={s.cardTitle}>{step.title}</h3>
                    <p className={s.cardText}>{step.text}</p>
                  </li>
                )
              })}
            </ol>
          </div>
        </section>

        {/* ── Économie circulaire et associations ── */}
        <section className={`${s.section} ${s.tinted}`} aria-labelledby="mp-circulaire">
          <div className={s.wrap}>
            <div className={s.narrow}>
              <h2 id="mp-circulaire" className={s.h2}>{t.circular.title}</h2>
              <p className={s.lead}>{t.circular.text}</p>
            </div>

            <h3 className={s.h3}>{t.charities.title}</h3>
            <p className={`${s.lead} ${s.narrow}`}>{t.charities.sub}</p>
            <ul className={s.charities}>
              {t.charities.cards.map((c, i) => {
                const Icon = CARD_ICONS[i] ?? HeartHandshake
                const href = i === 0 ? CHARITY.url : i === t.charities.cards.length - 1 ? CHARITY_CONTACT : null
                return (
                  <li key={c.target} className={s.card}>
                    <span className={s.icon}><Icon size={22} aria-hidden="true" /></span>
                    <p className={s.target}>{c.target}</p>
                    <h4 className={s.cardTitle}>{c.name}</h4>
                    <p className={s.cardText}>{c.text}</p>
                    {c.status && <p className={s.status}>{c.status}</p>}
                    {href && c.link && (
                      <a
                        href={href}
                        className={s.cardLink}
                        {...(href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                      >
                        {c.link} ›
                      </a>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        </section>

        {/* ── Particuliers et professionnels ── */}
        <section className={s.section} aria-labelledby="mp-voies">
          <div className={s.wrap}>
            <h2 id="mp-voies" className={s.h2}>{t.paths.title}</h2>
            <div className={s.paths}>
              {t.paths.items.map(p => (
                <div key={p.title} className={s.card}>
                  <h3 className={s.cardTitle}>{p.title}</h3>
                  <p className={s.cardText}>{p.text}</p>
                </div>
              ))}
            </div>
            <Link href="/pricing#pro" className={s.cardLink}>{t.paths.proLink} ›</Link>
          </div>
        </section>

        {/* ── Fin ── */}
        <section className={s.section}>
          <div className={s.wrap}>
            <div className={s.final}>
              <h2 className={s.finalTitle}>{t.final.title}</h2>
              <p className={s.finalText}>{t.final.sub}</p>
              <a href={CONTACT} className={s.ctaOnDark}>{t.cta}</a>
            </div>
          </div>
        </section>
      </main>

      <FooterTiroirWeb />
    </>
  )
}
