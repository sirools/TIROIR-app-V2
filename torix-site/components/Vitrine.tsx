// Vitrine publique de Torix, en français (/) et en anglais (/en). Textes :
// copy.ts. Rien ici ne vient du savoir de Torix (knowledge, directions,
// memory, ownership, savoir.md) : ces fiches restent côté serveur sur
// tiroir.app. Seule l'orbe, purement visuelle, est reprise.
import Head from 'next/head'
import TorixOrb from './TorixOrb'
import { COPY, PATHS, SITE_URL, type Lang } from './copy'

// Adresse de contact des demandes de devis. Vide : le bouton n'apparaît pas.
const CONTACT_EMAIL = 'clement.ougier@gmail.com'

const urlFor = (lang: Lang) => SITE_URL + (lang === 'fr' ? '' : PATHS[lang])

export default function Vitrine({ lang }: { lang: Lang }) {
  const t = COPY[lang]
  const other = t.otherLang

  return (
    <>
      <Head>
        <title>{t.title}</title>
        <meta name="description" content={t.description} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta property="og:title" content={t.title} />
        <meta property="og:description" content={t.description} />
        <meta property="og:url" content={urlFor(lang)} />
        <meta property="og:locale" content={lang === 'fr' ? 'fr_FR' : 'en_US'} />
        <link rel="canonical" href={urlFor(lang)} />
        <link rel="alternate" hrefLang="fr" href={urlFor('fr')} />
        <link rel="alternate" hrefLang="en" href={urlFor('en')} />
        <link rel="alternate" hrefLang="x-default" href={urlFor('en')} />
      </Head>

      <main>
        <section className="hero">
          <p className="langs">
            {/* Lien simple : la page se recharge avec la bonne langue dans <html>. */}
            <a href={PATHS[other.lang]} lang={other.lang} hrefLang={other.lang}>{other.label}</a>
          </p>
          <div className="orb-wrap">
            <TorixOrb />
          </div>
          <h1>Torix</h1>
          <p className="lead">{t.lead}</p>
          <p className="soon">{t.soon}</p>
          <p className="intro">{t.intro}</p>
          <a className="button" href={`#${t.offersId}`}>{t.seeOffers}</a>
        </section>

        <section id={t.offersId} className="block">
          <h2>{t.offersTitle}</h2>
          <div className="cards">
            {t.offers.map(o => (
              <article key={o.title} className="card">
                <h3>{o.title}</h3>
                <p>{o.text}</p>
                <p className="format">{o.format}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="block">
          <h2>{t.stepsTitle}</h2>
          <ol className="steps">
            {t.steps.map((s, i) => (
              <li key={s.title}>
                <span className="num">{i + 1}</span>
                <div>
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="block contact">
          <h2>{t.contactTitle}</h2>
          <p>{t.contactText}</p>
          {CONTACT_EMAIL && (
            <a className="button" href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(t.mailSubject)}`}>{t.contactCta}</a>
          )}
        </section>

        <footer>
          Clément Ougier, {t.founder} <a href={t.tiroirUrl}>Tiroir</a>.
        </footer>
      </main>

      <style jsx>{`
        main {
          position: relative;
          background: radial-gradient(ellipse at 50% 0%, #0d1730 0%, #05070f 55%);
          min-height: 100vh;
        }
        .langs { position: absolute; top: 16px; right: 16px; z-index: 1; margin: 0; font-size: 14px; }
        .langs a { display: inline-block; padding: 8px 12px; color: #b9c6e4; text-decoration: underline; text-underline-offset: 3px; }
        .hero {
          min-height: 92vh;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 48px 24px 32px;
          text-align: center;
          overflow: hidden;
        }
        .orb-wrap { --torix-core: clamp(64px, 14vw, 110px); }
        h1 {
          margin: 0;
          font-size: clamp(44px, 9vw, 76px);
          font-weight: 600;
          letter-spacing: 0.02em;
        }
        .lead { margin: 10px 0 0; font-size: clamp(18px, 3.4vw, 22px); color: #b9c6e4; }
        .soon {
          margin: 18px 0 0;
          font-size: 12px;
          letter-spacing: 0.18em;
          text-transform: uppercase;
          color: #6f84b8;
        }
        .intro {
          max-width: 560px;
          margin: 32px 0 0;
          font-size: 17px;
          line-height: 1.6;
          color: #c9d3ea;
        }
        .button {
          display: inline-block;
          margin-top: 28px;
          padding: 13px 26px;
          border-radius: 999px;
          background: #e9eef9;
          color: #05070f;
          font-weight: 600;
          text-decoration: none;
          transition: transform 200ms ease, background 200ms ease;
        }
        .button:hover { background: #ffffff; transform: translateY(-1px); }

        .block { max-width: 1040px; margin: 0 auto; padding: 56px 24px; }
        h2 { margin: 0 0 28px; font-size: clamp(26px, 4vw, 34px); font-weight: 600; text-align: center; }
        h3 { margin: 0 0 8px; font-size: 19px; font-weight: 600; }

        .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 18px; }
        .card {
          padding: 26px;
          border-radius: 18px;
          background: rgba(255, 255, 255, 0.04);
          border: 1px solid rgba(150, 190, 255, 0.14);
        }
        .card p { margin: 0; line-height: 1.55; color: #c9d3ea; }
        .card .format { margin-top: 16px; font-size: 14px; color: #8ea3d1; }

        .steps {
          list-style: none;
          margin: 0 auto;
          padding: 0;
          max-width: 620px;
          display: grid;
          gap: 18px;
        }
        .steps li { display: flex; gap: 18px; align-items: flex-start; }
        .num {
          flex: none;
          width: 36px;
          height: 36px;
          border-radius: 50%;
          display: grid;
          place-items: center;
          font-weight: 600;
          color: #05070f;
          background: radial-gradient(circle at 50% 44%, #ffffff 0%, #cfe3ff 100%);
          box-shadow: 0 0 18px rgba(85, 175, 255, 0.45);
        }
        .steps p { margin: 0; color: #c9d3ea; line-height: 1.5; }

        .contact { text-align: center; }
        .contact p { margin: 0; color: #c9d3ea; }

        footer { padding: 40px 24px 32px; text-align: center; font-size: 13px; color: #5d6b8c; }
      `}</style>
    </>
  )
}
