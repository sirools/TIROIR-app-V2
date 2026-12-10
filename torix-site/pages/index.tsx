// Vitrine publique de Torix. Rien ici ne vient du savoir de Torix
// (knowledge, directions, memory, ownership, savoir.md) : ces fiches restent
// côté serveur sur tiroir.app. Seule l'orbe, purement visuelle, est reprise.
import Head from 'next/head'
import TorixOrb from '../components/TorixOrb'

const TITLE = 'Torix'
const DESCRIPTION = "Torix, l'intelligence artificielle de Tiroir."

export default function Home() {
  return (
    <>
      <Head>
        <title>{TITLE}</title>
        <meta name="description" content={DESCRIPTION} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta property="og:title" content={TITLE} />
        <meta property="og:description" content={DESCRIPTION} />
      </Head>

      <main className="page">
        <div className="orb-wrap">
          <TorixOrb />
        </div>

        <h1>Torix</h1>
        <p className="lead">L&rsquo;intelligence artificielle de Tiroir.</p>
        <p className="soon">En préparation.</p>

        <footer>
          Créé par Clément Ougier, fondateur de{' '}
          <a href="https://tiroir.app">Tiroir</a>.
        </footer>
      </main>

      <style jsx>{`
        .page {
          min-height: 100vh;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 48px 24px;
          text-align: center;
          background: radial-gradient(ellipse at 50% 38%, #0d1730 0%, #05070f 62%);
          overflow: hidden;
        }
        .orb-wrap {
          --torix-core: clamp(72px, 16vw, 120px);
          margin-bottom: 8px;
        }
        h1 {
          margin: 0;
          font-size: clamp(44px, 9vw, 76px);
          font-weight: 600;
          letter-spacing: 0.02em;
        }
        .lead {
          margin: 12px 0 0;
          font-size: clamp(18px, 3.4vw, 22px);
          color: #b9c6e4;
        }
        .soon {
          margin: 28px 0 0;
          font-size: 13px;
          letter-spacing: 0.18em;
          text-transform: uppercase;
          color: #6f84b8;
        }
        footer {
          position: absolute;
          bottom: 24px;
          left: 0;
          right: 0;
          font-size: 13px;
          color: #5d6b8c;
        }
      `}</style>
    </>
  )
}
