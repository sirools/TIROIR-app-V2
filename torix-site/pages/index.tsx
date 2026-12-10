// Vitrine publique de Torix. Rien ici ne vient du savoir de Torix
// (knowledge, directions, memory, ownership, savoir.md) : ces fiches restent
// côté serveur sur tiroir.app. Seule l'orbe, purement visuelle, est reprise.
//
// Les offres sont des prestations professionnelles : vouvoiement.
import Head from 'next/head'
import TorixOrb from '../components/TorixOrb'

const SITE_URL = 'https://torixai.app'
const TITLE = 'Torix — cours et workshops d’UX design'
const DESCRIPTION =
  "Cours d'UX design, workshops en espaces de coworking et missions de design produit, par Clément Ougier, fondateur de Tiroir."

// Adresse de contact des demandes de devis. Vide : le bouton n'apparaît pas.
const CONTACT_EMAIL = 'clement.ougier@gmail.com'

type Offer = { title: string; text: string; format: string }

const OFFERS: Offer[] = [
  {
    title: 'Cours d’UX design',
    text: "Les fondamentaux et la pratique de l'UX : comprendre les utilisateurs, structurer un parcours, prototyper, tester.",
    format: 'En individuel ou en petit groupe · sur place ou à distance',
  },
  {
    title: 'Workshops en coworking',
    text: "Des ateliers organisés dans votre espace de coworking, pour vos membres : recherche utilisateur, prototypage, tests d'usage.",
    format: 'Demi-journée ou journée · tarif de groupe',
  },
  {
    title: 'Missions de design produit',
    text: "Conception d'interfaces et de produits, en particulier autour de l'IA, de l'idée jusqu'à la mise en production.",
    format: 'Au forfait ou à la journée',
  },
]

const STEPS = [
  { n: '1', title: 'Échange', text: 'Vous décrivez votre besoin, nous fixons ensemble le format.' },
  { n: '2', title: 'Devis', text: 'Vous recevez un devis détaillé, sans engagement.' },
  { n: '3', title: 'Facture', text: 'Après la prestation, une facture en bonne et due forme.' },
]

export default function Home() {
  return (
    <>
      <Head>
        <title>{TITLE}</title>
        <meta name="description" content={DESCRIPTION} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta property="og:title" content={TITLE} />
        <meta property="og:description" content={DESCRIPTION} />
        <meta property="og:url" content={SITE_URL} />
        <link rel="canonical" href={SITE_URL} />
      </Head>

      <main>
        <section className="hero">
          <div className="orb-wrap">
            <TorixOrb />
          </div>
          <h1>Torix</h1>
          <p className="lead">L&rsquo;intelligence artificielle de Tiroir.</p>
          <p className="soon">En préparation</p>
          <p className="intro">
            En attendant, Torix porte aussi mes offres d&rsquo;UX design : des cours, des
            workshops et des missions, pour les entreprises, les indépendants et les
            espaces de coworking.
          </p>
          <a className="button" href="#offres">Voir les offres</a>
        </section>

        <section id="offres" className="block">
          <h2>Les offres</h2>
          <div className="cards">
            {OFFERS.map(o => (
              <article key={o.title} className="card">
                <h3>{o.title}</h3>
                <p>{o.text}</p>
                <p className="format">{o.format}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="block">
          <h2>Comment ça se passe</h2>
          <ol className="steps">
            {STEPS.map(s => (
              <li key={s.n}>
                <span className="num">{s.n}</span>
                <div>
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="block contact">
          <h2>Parlons de votre projet</h2>
          <p>Toutes les prestations sont sur devis, puis facturées.</p>
          {CONTACT_EMAIL && (
            <a className="button" href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('Demande de devis')}`}>Demander un devis</a>
          )}
        </section>

        <footer>
          Clément Ougier, fondateur de <a href="https://tiroir.app">Tiroir</a>.
        </footer>
      </main>

      <style jsx>{`
        main {
          background: radial-gradient(ellipse at 50% 0%, #0d1730 0%, #05070f 55%);
          min-height: 100vh;
        }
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
