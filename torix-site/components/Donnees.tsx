// Page Données, pour les développeurs : /donnees en français, /en/data en anglais.
import { useState } from 'react'
import Head from 'next/head'
import { GeistMono } from 'geist/font/mono'
import Footer from './Footer'
import Header from './Header'
import { COPY, PATHS, SITE_URL, type Lang } from './copy'
import { DATA, DATA_PATHS, type Field, type Origin } from './data'
import v from './vitrine.module.css'
import s from './data.module.css'

const ORIGINS: Origin[] = ['ai', 'person', 'empty']

export default function Donnees({ lang }: { lang: Lang }) {
  const t = DATA[lang]
  const [approved, setApproved] = useState(false)

  const line = (field: Field, i: number, all: Field[]) => {
    const value = approved ? field.approved : field.proposed
    const origin: Origin = value === null ? 'empty' : approved ? field.by : 'ai'
    return (
      <span key={field.key} className={s.line} data-nested={field.nested || undefined}>
        <span className={s.key}>&quot;{field.key}&quot;</span>: <span className={s.value} data-origin={origin}>{JSON.stringify(value)}</span>
        {i < all.length - 1 ? ',' : ''}
        <span className={s.srOnly}> ({t.record.origins[origin]})</span>
      </span>
    )
  }
  const top = t.record.fields.filter(f => !f.nested)
  const nested = t.record.fields.filter(f => f.nested)

  return (
    <div className={GeistMono.variable}>
      <Head>
        <title>{t.title}</title>
        <meta name="description" content={t.description} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta property="og:title" content={t.title} />
        <meta property="og:description" content={t.description} />
        <meta property="og:url" content={SITE_URL + DATA_PATHS[lang]} />
        <meta property="og:locale" content={lang === 'fr' ? 'fr_FR' : 'en_US'} />
        <link rel="canonical" href={SITE_URL + DATA_PATHS[lang]} />
        <link rel="alternate" hrefLang="fr" href={SITE_URL + DATA_PATHS.fr} />
        <link rel="alternate" hrefLang="en" href={SITE_URL + DATA_PATHS.en} />
        <link rel="alternate" hrefLang="x-default" href={SITE_URL + DATA_PATHS.en} />
      </Head>
      <a className={v.skip} href="#contenu">{COPY[lang].skip}</a>
      <Header t={COPY[lang]} lang={lang} page={DATA_PATHS} />

      <main id="contenu">
        <section className={`${v.wrap} ${s.hero}`}>
          <div>
            <p className={v.label}>{t.label}</p>
            <h1 className={s.h1}>{t.heading}</h1>
            <p className={v.lead}>{t.lead}</p>
            <p className={s.status}>{t.status}</p>
          </div>
          <div className={s.record}>
            <div className={s.switch}>
              <button type="button" aria-pressed={!approved} onClick={() => setApproved(false)}>{t.record.before}</button>
              <button type="button" aria-pressed={approved} onClick={() => setApproved(true)}>{t.record.after}</button>
            </div>
            <pre className={s.code} aria-label={t.record.file} tabIndex={0}>
              <code>
                <span className={s.line}>{'{'}</span>
                {top.map(f => line(f, 0, [f, f]))}
                <span className={s.line}><span className={s.key}>&quot;attributes&quot;</span>: {'{'}</span>
                {nested.map(line)}
                <span className={s.line}>{'}'}</span>
                <span className={s.line}>{'}'}</span>
              </code>
            </pre>
            <ul className={s.legend}>
              {ORIGINS.map(o => <li key={o}><i data-origin={o} />{t.record.origins[o]}</li>)}
            </ul>
            <p className={v.small}>{t.record.note}</p>
          </div>
        </section>

        <section className={`${v.wrap} ${s.section} ${s.split}`}>
          <h2 className={v.h2}>{t.record.heading}</h2>
          <p className={v.claim}>{t.record.text}</p>
        </section>

        <section className={`${v.wrap} ${s.section}`}>
          <h2 className={v.h2}>{t.kinds.heading}</h2>
          <p className={v.intro}>{t.kinds.text}</p>
          <table className={s.table}>
            <thead><tr><td />{t.kinds.cols.map(c => <th key={c} scope="col">{c}</th>)}</tr></thead>
            <tbody>
              {t.kinds.items.map(k => (
                <tr key={k.title}>
                  <th scope="row">{k.title}</th>
                  {[k.format, k.author, k.use].map((text, i) => <td key={i} data-col={t.kinds.cols[i]}>{text}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {[{ heading: t.build.heading, items: t.build.rules }, t.limits].map(block => (
          <section key={block.heading} className={`${v.wrap} ${s.section} ${s.split}`}>
            <h2 className={v.h2}>{block.heading}</h2>
            <dl className={s.list}>
              {block.items.map(i => <div key={i.term}><dt>{i.term}</dt><dd>{i.text}</dd></div>)}
            </dl>
          </section>
        ))}

        <section className={`${v.wrap} ${s.section} ${s.split}`}>
          <h2 className={v.h2}>{t.build.openTitle}</h2>
          <div>
            <p className={s.open}>{t.build.open}</p>
            <a className={v.button} href={`${PATHS[lang]}#participer`}>{t.build.cta}</a>
          </div>
        </section>
      </main>
      <Footer lang={lang} />
    </div>
  )
}
