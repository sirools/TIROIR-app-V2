// torixai.app, en français (/) et en anglais (/en). Textes : copy.ts. Rien
// ici ne vient du savoir de Torix (knowledge, directions, memory, ownership,
// savoir.md) : ces fiches restent côté serveur sur tiroir.app.
//
// Ordre du récit, d'après la maquette Framer du fondateur (13/12/2026) :
// promesse, vision, écosystème, programmes, résidence, abonnements, Lab,
// invitation, formulaire.
import { useState } from 'react'
import Head from 'next/head'
import Footer from './Footer'
import Header from './Header'
import JoinForm, { type Choice } from './JoinForm'
import Sphere from './Sphere'
import TorixOrb from './TorixOrb'
import { MANIFESTO, MANIFESTO_PATHS } from './manifesto'
import { TALK, TALK_PATHS } from './talk'
import { DATA, DATA_PATHS } from './data'
import { COPY, PATHS, SITE_URL, type Lang, type PathId } from './copy'
import s from './vitrine.module.css'

const urlFor = (lang: Lang) => SITE_URL + (lang === 'fr' ? '' : PATHS[lang])
const DAYS = Array.from({ length: 14 }, (_, i) => i)
// Un rayon par axe du Lab, du cœur vers le bord du cadre (0 à 100).
const RAYS = [[8, 14], [52, 4], [94, 18], [92, 84], [46, 97], [6, 80]]

export default function Vitrine({ lang }: { lang: Lang }) {
  const t = COPY[lang]
  const [choice, setChoice] = useState<Choice>({ path: 'attente', about: null })
  const [ray, setRay] = useState<number | null>(null)
  /** Lien vers le formulaire, déjà réglé sur la bonne demande. */
  const to = (path: PathId, about: string | null = null) => ({
    href: '#participer',
    onClick: () => setChoice({ path, about }),
  })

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

      <a className={s.skip} href="#contenu">{t.skip}</a>

      <Header t={t} lang={lang} onWaitlist={to('attente').onClick} />

      <main id="contenu">
        <section className={`${s.wrap} ${s.hero}`}>
          <div className={s.heroGrid}>
            <div>
              <p className={s.label}>{t.hero.kicker}</p>
              <h1 className={s.h1} lang="en">{t.hero.title[0]}<br />{t.hero.title[1]}</h1>
              <p className={s.lead}>{t.hero.text}</p>
              <div className={s.ctas}>
                <a {...to('attente')} className={s.button}>{t.hero.cta}</a>
                <a href={TALK_PATHS[lang]} className={s.textLink}>{TALK[lang].nav}</a>
                <a href="#vision" className={s.textLink}>{t.hero.more}</a>
              </div>
            </div>
            <div className={s.globe}><Sphere className={s.canvas} /></div>
          </div>
          <div className={s.heroFoot}>
            <p>{t.hero.left}</p>
            <p>{t.hero.right}</p>
          </div>
        </section>

        <section id="vision" className={`${s.wrap} ${s.section}`}>
          <p className={s.labelMuted}>{t.vision.label}</p>
          <h2 className={s.h2}>{t.vision.title}</h2>
          <div className={s.split}>
            <p className={s.claim}>{t.vision.claim}</p>
            <div className={s.stack}>
              <p className={s.text}>{t.vision.text}</p>
              <a href={MANIFESTO_PATHS[lang]} className={s.textLink}>{MANIFESTO[lang].read}</a>
            </div>
          </div>
          <div className={s.web}>
            <h3 className={s.h2}>{t.vision.webTitle}</h3>
            <div>{t.vision.web.map(p => <p key={p}>{p}</p>)}</div>
          </div>
          <div className={s.web}>
            <h3 className={s.h2}>{t.vision.homeTitle}</h3>
            <div>
              {t.vision.home.map(p => <p key={p}>{p}</p>)}
              <a href={TALK_PATHS[lang]} className={s.textLink}>{TALK[lang].nav}</a>
            </div>
          </div>
        </section>

        <section id="ecosysteme" className={`${s.wrap} ${s.section}`}>
          <p className={s.labelMuted}>{t.ecosystem.label}</p>
          <h2 className={s.h2}>{t.ecosystem.title}</h2>
          <p className={s.intro}>{t.ecosystem.text}</p>
          <div className={s.bento}>
            {t.ecosystem.items.map(c => (
              <a key={c.title} {...to('attente', c.title)} className={`${s.card} ${s.cardLink}`}>
                <p className={s.label}>{c.label}</p>
                <h3 className={s.h3}>{c.title}</h3>
                <p className={s.text}>{c.text}</p>
                <p className={s.cardFoot}><span>{t.ecosystem.status}</span><span className={s.cardCta}>{t.ecosystem.cta}</span></p>
              </a>
            ))}
          </div>
        </section>

        <section id="programmes" className={`${s.wrap} ${s.section}`}>
          <p className={s.labelMuted}>{t.programmes.label}</p>
          <h2 className={s.h2}>{t.programmes.title}</h2>
          <p className={s.intro}>{t.programmes.text}</p>
          <div className={s.two}>
            {t.programmes.items.map(p => (
              <article key={p.title} className={s.card}>
                <p className={s.label}>{p.days}</p>
                <div className={s.days} aria-hidden="true">
                  {DAYS.map(d => <i key={d} data-on={d < p.sure ? 'sure' : d < p.max ? 'maybe' : undefined} />)}
                </div>
                <h3 className={s.h3}>{p.title}</h3>
                <p className={s.text}>{p.text}</p>
                <p className={s.price}>{p.price}</p>
              </article>
            ))}
          </div>
          <p className={s.note}>{t.programmes.note}</p>

          <div className={s.now}>
            <div className={s.nowHead}>
              <h3 className={s.h3}>{t.programmes.nowTitle}</h3>
              <p className={s.text}>{t.programmes.nowText}</p>
            </div>
            <ul className={s.nowList}>
              {t.programmes.nowItems.map(o => (
                <li key={o.title}>
                  <h4>{o.title}</h4>
                  <p className={s.text}>{o.text}</p>
                  <p className={s.small}>{o.label}</p>
                  <a {...to('devis', o.title)} className={s.textLink}>{t.programmes.nowCta}<span className={s.srOnly}> : {o.title}</span></a>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="residence" className={`${s.wrap} ${s.section}`}>
          <p className={s.label}>{t.residency.label}</p>
          <h2 className={s.h2}>{t.residency.title}</h2>
          <div className={s.split}>
            <div className={s.stack}>
              {t.residency.paragraphs.map(p => <p key={p} className={s.text}>{p}</p>)}
              <p className={s.claim}>{t.residency.included}</p>
              <p className={s.text}>{t.residency.caveat}</p>
            </div>
            <div className={`${s.card} ${s.stack}`}>
              <p className={s.labelMuted}>{t.residency.priceLabel}</p>
              <p className={s.bigPrice}>{t.residency.price}</p>
              <p className={s.claim}>{t.residency.session}</p>
              <p className={s.text}>{t.residency.detail}</p>
              <p className={s.small}>{t.residency.small}</p>
              <a {...to('residence')} className={s.button}>{t.residency.cta}</a>
            </div>
          </div>
        </section>

        <section id="abonnements" className={`${s.wrap} ${s.section}`}>
          <p className={s.labelMuted}>{t.plans.label}</p>
          <h2 className={s.h2}>{t.plans.title}</h2>
          <p className={s.intro}>{t.plans.text}</p>
          <div className={s.three}>
            {t.plans.items.map(p => (
              <article key={p.title} className={s.card}>
                <h3 className={s.h3}>{p.title}</h3>
                <p className={s.text}>{p.text}</p>
                <p className={s.cardFoot}>{t.plans.status}</p>
              </article>
            ))}
          </div>
          <a {...to('attente', 'Torix AI')} className={s.button}>{t.plans.cta}</a>
        </section>

        <section id="lab" className={`${s.wrap} ${s.section}`}>
          <div className={s.labGrid}>
            <div className={s.field3d} aria-hidden="true">
              <svg viewBox="0 0 100 100" preserveAspectRatio="none">
                {RAYS.map(([x, y], i) => (
                  <line key={i} x1="50" y1="50" x2={x} y2={y} data-on={ray === i || undefined} vectorEffect="non-scaling-stroke" />
                ))}
              </svg>
              <TorixOrb />
            </div>
            <div>
              <p className={s.labelMuted}>{t.lab.label}</p>
              <h2 className={s.h2}>{t.lab.title}</h2>
              <p className={s.text}>{t.lab.text}</p>
              <p className={`${s.label} ${s.labStatus}`}>{t.lab.status}</p>
              <a href={DATA_PATHS[lang]} className={s.textLink}>{DATA[lang].link}</a>
            </div>
          </div>
          <ul className={`${s.three} ${s.concepts}`}>
            {t.lab.items.map((c, i) => (
              <li key={c} className={s.card} onPointerEnter={() => setRay(i)} onPointerLeave={() => setRay(null)}>
                <p className={s.label}>{t.lab.concept}</p>
                <h3 className={s.h3}>{c}</h3>
              </li>
            ))}
          </ul>
          <a {...to('lab')} className={s.button}>{t.lab.cta}</a>
        </section>

        <section id="terrains" className={`${s.wrap} ${s.section}`}>
          <p className={s.labelMuted}>{t.fields.label}</p>
          <h2 className={s.h2}>{t.fields.title}</h2>
          <p className={s.intro}>{t.fields.text}</p>
          <div className={s.terrains}>
            {t.fields.items.map(f => (
              <article key={f.title}>
                <div>
                  <h3 className={s.h3}>{f.title}</h3>
                  <p className={s.small}>{f.status}</p>
                </div>
                <div>{f.paragraphs.map(p => <p key={p}>{p}</p>)}</div>
              </article>
            ))}
          </div>
        </section>

        <section id="invitation" className={s.closing}>
          <div className={s.wrap}>
            <p className={s.labelMuted}>{t.closing.label}</p>
            <h2 className={s.h2}>{t.closing.title}</h2>
            <p className={s.intro}>{t.closing.text}</p>
            <p>{t.closing.note}</p>
          </div>
        </section>

        <section id="participer" className={`${s.wrap} ${s.section}`}>
          <div className={s.joinGrid}>
            <div>
              <p className={s.labelMuted}>{t.join.label}</p>
              <h2 className={s.h2}>{t.join.title}</h2>
              <p className={s.text}>{t.join.text}</p>
            </div>
            <JoinForm t={t.join} lang={lang} choice={choice} onChoose={path => setChoice({ path, about: null })} />
          </div>
        </section>
      </main>

      <Footer lang={lang} />
    </>
  )
}
