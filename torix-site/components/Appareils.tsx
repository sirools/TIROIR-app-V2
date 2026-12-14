// Page Appareils : /appareils en français, /en/devices en anglais.
import Head from 'next/head'
import { GeistMono } from 'geist/font/mono'
import Footer from './Footer'
import Header from './Header'
import Phones from './Phones'
import { COPY, PATHS, SITE_URL, type Lang } from './copy'
import { DEVICES, DEVICE_PATHS } from './devices'
import v from './vitrine.module.css'
import s from './devices.module.css'

export default function Appareils({ lang }: { lang: Lang }) {
  const t = DEVICES[lang]
  return (
    <div className={GeistMono.variable}>
      <Head>
        <title>{t.title}</title>
        <meta name="description" content={t.description} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta property="og:title" content={t.title} />
        <meta property="og:description" content={t.description} />
        <meta property="og:url" content={SITE_URL + DEVICE_PATHS[lang]} />
        <meta property="og:locale" content={lang === 'fr' ? 'fr_FR' : 'en_US'} />
        <link rel="canonical" href={SITE_URL + DEVICE_PATHS[lang]} />
        <link rel="alternate" hrefLang="fr" href={SITE_URL + DEVICE_PATHS.fr} />
        <link rel="alternate" hrefLang="en" href={SITE_URL + DEVICE_PATHS.en} />
        <link rel="alternate" hrefLang="x-default" href={SITE_URL + DEVICE_PATHS.en} />
      </Head>
      <a className={v.skip} href="#contenu">{COPY[lang].skip}</a>
      <Header t={COPY[lang]} lang={lang} page={DEVICE_PATHS} />

      <main id="contenu">
        <section className={`${v.wrap} ${s.hero}`}>
          <div>
            <p className={v.label}>{t.label}</p>
            <h1 className={s.h1}>{t.heading}</h1>
            <p className={v.lead}>{t.lead}</p>
            <p className={s.status}>{t.status}</p>
          </div>
          <Phones t={t.demo} />
        </section>

        <section className={`${v.wrap} ${v.section}`}>
          <h2 className={v.h2}>{t.devices.heading}</h2>
          <div className={s.devices}>
            {t.devices.items.map(d => (
              <article key={d.title}>
                <h3 className={v.h3}>{d.title}</h3>
                <p className={v.text}>{d.models}</p>
                <dl>
                  {d.facts.map(f => <div key={f.label}><dt>{f.label}</dt><dd>{f.text}</dd></div>)}
                </dl>
              </article>
            ))}
          </div>
        </section>

        <section className={`${v.wrap} ${v.section}`}>
          <div className={s.how}>
            <h2 className={v.h2}>{t.how.heading}</h2>
            <div className={v.stack}>{t.how.paragraphs.map(p => <p key={p} className={v.text}>{p}</p>)}</div>
          </div>
        </section>

        <section className={v.closing}>
          <div className={v.wrap}>
            <p className={s.promise}>{t.promise.text}</p>
            <a className={v.button} href={`${PATHS[lang]}#participer`}>{t.promise.cta}</a>
            <p>{t.promise.note}</p>
          </div>
        </section>
      </main>
      <Footer lang={lang} />
    </div>
  )
}
