// Page Manifeste : /manifeste en français, /en/manifesto en anglais.
import Head from 'next/head'
import Footer from './Footer'
import Header from './Header'
import { COPY, PATHS, SITE_URL, type Lang } from './copy'
import { MANIFESTO, MANIFESTO_PATHS } from './manifesto'
import v from './vitrine.module.css'
import s from './manifeste.module.css'

export default function Manifeste({ lang }: { lang: Lang }) {
  const t = MANIFESTO[lang]
  return (
    <>
      <Head>
        <title>{t.title}</title>
        <meta name="description" content={t.description} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta property="og:type" content="article" />
        <meta property="og:title" content={t.title} />
        <meta property="og:description" content={t.description} />
        <meta property="og:url" content={SITE_URL + MANIFESTO_PATHS[lang]} />
        <meta property="og:locale" content={lang === 'fr' ? 'fr_FR' : 'en_US'} />
        <link rel="canonical" href={SITE_URL + MANIFESTO_PATHS[lang]} />
        <link rel="alternate" hrefLang="fr" href={SITE_URL + MANIFESTO_PATHS.fr} />
        <link rel="alternate" hrefLang="en" href={SITE_URL + MANIFESTO_PATHS.en} />
        <link rel="alternate" hrefLang="x-default" href={SITE_URL + MANIFESTO_PATHS.en} />
      </Head>
      <a className={v.skip} href="#contenu">{COPY[lang].skip}</a>
      <Header t={COPY[lang]} lang={lang} page={MANIFESTO_PATHS} />

      <main id="contenu">
        <article className={v.wrap}>
          <header className={s.opening}>
            <p className={v.label}>{t.byline}</p>
            <h1 className={s.h1}>{t.heading}</h1>
            <div className={s.intro}>{t.intro.map(p => <p key={p}>{p}</p>)}</div>
          </header>
          {t.sections.map(section => (
            <section key={section.heading} className={s.section}>
              <h2 className={s.h2}>{section.heading}</h2>
              <div className={s.body}>
                {section.blocks.map((block, i) => typeof block === 'string'
                  ? <p key={i}>{block}</p>
                  : <dl key={i}>{block.map(e => <div key={e.term}><dt>{e.term}</dt><dd>{e.text}</dd></div>)}</dl>)}
              </div>
            </section>
          ))}
          <div className={`${s.section} ${s.end}`}>
            <div className={s.body}>
              <a className={v.button} href={`${PATHS[lang]}#participer`}>{t.cta}</a>
              <p className={s.signature}>{t.signature}</p>
            </div>
          </div>
        </article>
      </main>
      <Footer lang={lang} />
    </>
  )
}
