import { useState, type FormEvent, type ReactElement } from 'react'
import Head from 'next/head'
import Link from 'next/link'
import { Camera, CalendarCheck, FileDown, FileText, Flame, Lock, ShieldCheck, Boxes, type LucideIcon } from 'lucide-react'
import HeaderTiroirWeb from '../layout/HeaderTiroirWeb'
import FooterTiroirWeb from '../layout/FooterTiroirWeb'
import { localeLinks } from '../layout/LocaleLinks'
import { fill, formatEur, intlLocale } from '../../locales'
import { useAssureursCopy, type AssureursCopy } from '../../locales/assureurs'
import type { Locale } from '../../lib/localeRouting'
import {
  DEMO_FIELDS, DEMO_TO, INSURED_RANGES, INSURERS_PATH, SAMPLE_MACHINES, SAMPLE_PDF_PATH,
  parseDemoRequest, sampleTotal, type DemoErrors, type DemoField,
} from '../../lib/insurers'
import { PRIVACY_EMAIL } from '../legal/contacts'
import h from '../home/home.module.css'
import s from './insurers.module.css'

const REPORT_ICONS: LucideIcon[] = [Camera, CalendarCheck, FileText]
const API_ICONS: LucideIcon[] = [Boxes, FileText, Lock]

/**
 * Page « Tiroir pour les assureurs » (/assureurs) : accroche, histoire,
 * exemple de rapport de sinistre, API (bientôt disponible), tarif sur
 * devis, formulaire de démo. Vouvoiement. Reprend la grille et les styles
 * de la page d'accueil (components/home/home.module.css).
 */
export default function InsurersPage() {
  const { t, locale } = useAssureursCopy()

  return (
    <>
      <Head>
        <title>{t.meta.title}</title>
        <meta name="description" content={t.meta.description} />
        {localeLinks(locale, INSURERS_PATH)}
        <meta property="og:title" content={t.meta.title} />
        <meta property="og:description" content={t.meta.description} />
      </Head>

      <HeaderTiroirWeb />

      <div className={h.page}>
        <main>
          {/* 1. Accroche */}
          <section className={`${h.hero} ${s.hero}`} aria-labelledby="assureurs-title">
            <div className={h.wrap}>
              <span className={h.badge}>{t.hero.badge}</span>
              <h1 id="assureurs-title" className={`${h.heroTitle} ${s.heroTitle}`}>{t.hero.titre}</h1>
              <p className={`${h.heroSub} ${s.heroSub}`}>{t.hero.sub}</p>
              <div className={s.actions}>
                <a href="#demo" className={s.cta}>{t.hero.cta}</a>
                <a href="#rapport" className={s.ghost}>{t.hero.secondaire}</a>
              </div>
            </div>
          </section>

          {/* 2. L'histoire */}
          <section className={`${h.section} ${s.story}`} aria-labelledby="assureurs-histoire">
            <div className={h.wrap}>
              <div className={s.narrow}>
              <p className={h.eyebrow}>{t.histoire.eyebrow}</p>
              <h2 id="assureurs-histoire" className={`${h.h2} ${s.h2}`}>{t.histoire.titre}</h2>
              <div className={s.storyBody}>
                <span className={s.storyIcon} aria-hidden="true"><Flame size={22} /></span>
                <div>
                  {t.histoire.paragraphes.map(p => <p key={p} className={s.storyText}>{p}</p>)}
                  <p className={s.storyPunch}>{t.histoire.chute}</p>
                </div>
              </div>
            </div>
            </div>
          </section>

          {/* 3. Le rapport de sinistre */}
          <section id="rapport" className={`${h.section} ${h.alt} ${s.anchor}`} aria-labelledby="assureurs-rapport">
            <div className={h.wrap}>
              <div className={h.head}>
                <p className={h.eyebrow}>{t.rapport.eyebrow}</p>
                <h2 id="assureurs-rapport" className={`${h.h2} ${s.h2}`}>{t.rapport.titre}</h2>
                <p className={h.lead}>{t.rapport.sub}</p>
              </div>
              <SampleReport t={t} locale={locale} />
              <ul className={s.points}>
                {t.rapport.points.map((p, i) => {
                  const Icon = REPORT_ICONS[i] ?? FileText
                  return (
                    <li key={p.titre} className={s.point}>
                      <span className={s.icon} aria-hidden="true"><Icon size={20} /></span>
                      <div>
                        <h3 className={h.cardTitle}>{p.titre}</h3>
                        <p className={h.cardText}>{p.texte}</p>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </div>
          </section>

          {/* 4. L'API assureurs — pas encore en ligne */}
          <section className={h.section} aria-labelledby="assureurs-api">
            <div className={h.wrap}>
              <div className={h.head}>
                <p className={h.eyebrow}>{t.api.eyebrow}</p>
                <span className={s.soon}>{t.api.badge}</span>
                <h2 id="assureurs-api" className={`${h.h2} ${s.h2}`}>{t.api.titre}</h2>
                <p className={h.lead}>{t.api.sub}</p>
              </div>
              <ul className={s.cards}>
                {t.api.points.map((p, i) => {
                  const Icon = API_ICONS[i] ?? Boxes
                  return (
                    <li key={p.titre} className={`${h.card} ${s.apiCard}`}>
                      <span className={s.icon} aria-hidden="true"><Icon size={20} /></span>
                      <h3 className={h.cardTitle}>{p.titre}</h3>
                      <p className={h.cardText}>{p.texte}</p>
                    </li>
                  )
                })}
              </ul>
              <div className={s.consent}>
                <h3 className={s.consentTitle}>
                  <ShieldCheck size={22} aria-hidden="true" />
                  {t.api.consentement.titre}
                </h3>
                <ul className={s.consentList}>
                  {t.api.consentement.points.map(p => <li key={p}>{p}</li>)}
                </ul>
              </div>
            </div>
          </section>

          {/* 5. Tarif */}
          <section className={`${h.section} ${h.alt}`} aria-labelledby="assureurs-tarif">
            <div className={h.wrap}>
              <div className={s.narrow}>
              <p className={h.eyebrow}>{t.tarif.eyebrow}</p>
              <h2 id="assureurs-tarif" className={`${h.h2} ${s.h2}`}>{t.tarif.titre}</h2>
              <p className={h.lead}>{t.tarif.texte}</p>
            </div>
            </div>
          </section>

          {/* 6. Appel à l'action */}
          <section id="demo" className={`${h.section} ${s.anchor}`} aria-labelledby="assureurs-demo">
            <div className={`${h.wrap} ${s.demoGrid}`}>
              <div>
                <p className={h.eyebrow}>{t.demo.eyebrow}</p>
                <h2 id="assureurs-demo" className={`${h.h2} ${s.h2}`}>{t.demo.titre}</h2>
                <p className={h.lead}>{t.demo.sub}</p>
              </div>
              <DemoForm t={t} locale={locale} />
            </div>
          </section>
        </main>
      </div>

      <FooterTiroirWeb />
    </>
  )
}

/** L'exemple reconstitué : données fictives (lib/insurers.ts), annoncées comme telles. */
function SampleReport({ t, locale }: { t: AssureursCopy; locale: Locale }) {
  const r = t.rapport
  const date = (iso: string) =>
    new Date(`${iso}T12:00:00Z`).toLocaleDateString(intlLocale(locale), { timeZone: 'UTC' })
  return (
    <article className={s.report} aria-labelledby="rapport-doc">
      <p className={s.warning} role="note">
        {r.avertissement}
      </p>
      <header className={s.reportHead}>
        <div>
          <h3 id="rapport-doc" className={s.reportTitle}>
            {r.titreDoc} <span className={s.tag}>{r.exemple}</span>
          </h3>
          <dl className={s.meta}>
            <div><dt>{r.assure}</dt><dd>{r.assureValeur}</dd></div>
            <div><dt>{r.sinistre}</dt><dd>{r.sinistreValeur}</dd></div>
            <div><dt>{r.objets}</dt><dd>{SAMPLE_MACHINES.length}</dd></div>
          </dl>
        </div>
        <a className={s.pdf} href={`${SAMPLE_PDF_PATH}?lang=${locale}`} target="_blank" rel="noopener">
          <FileDown size={18} aria-hidden="true" />
          {r.pdf}
        </a>
      </header>

      <table className={s.table}>
        <thead>
          <tr>
            <th scope="col" className={s.colPhoto}>{r.colonnes.photo}</th>
            <th scope="col">{r.colonnes.objet}</th>
            <th scope="col">{r.colonnes.etat}</th>
            <th scope="col" className={s.num}>{r.colonnes.valeur}</th>
            <th scope="col" className={s.num}>{r.colonnes.enregistre}</th>
          </tr>
        </thead>
        <tbody>
          {SAMPLE_MACHINES.map(m => {
            const c = r.machines[m.key]
            return (
              <tr key={m.key}>
                <td className={s.colPhoto}>
                  <span className={s.photo} role="img" aria-label={r.photo} title={r.photo}>
                    <Camera size={20} aria-hidden="true" />
                  </span>
                </td>
                <th scope="row">
                  <span className={s.item}>
                    <span className={s.itemName}>{c.nom}</span>
                    <span className={s.itemCat}>{c.categorie}</span>
                  </span>
                </th>
                <td data-label={r.colonnes.etat}>{c.etat}</td>
                <td data-label={r.colonnes.valeur} className={`${s.num} ${s.value}`}>{formatEur(m.value, locale)}</td>
                <td data-label={r.colonnes.enregistre} className={s.num}>{date(m.recordedOn)}</td>
              </tr>
            )
          })}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colSpan={3} className={s.totalLabel}>{r.total}</th>
            <td colSpan={2} className={`${s.num} ${s.total}`}>{formatEur(sampleTotal(), locale)}</td>
          </tr>
        </tfoot>
      </table>

      <p className={s.mention}>{r.mention}</p>
      <p className={s.generated}>{r.genere}</p>
    </article>
  )
}

type Status = 'idle' | 'sending' | 'sent' | 'error'

const EMPTY = Object.fromEntries(Object.keys(DEMO_FIELDS).map(k => [k, ''])) as Record<DemoField, string>

/** Formulaire « Demander une démo » : les seuls champs demandés, envoyés à hello@tiroir.app. */
function DemoForm({ t, locale }: { t: AssureursCopy; locale: Locale }) {
  const d = t.demo
  const [values, setValues] = useState(EMPTY)
  const [errors, setErrors] = useState<DemoErrors>({})
  const [status, setStatus] = useState<Status>('idle')
  const [trap, setTrap] = useState('')

  const set = (k: DemoField) => (e: { target: { value: string } }) => {
    setValues(v => ({ ...v, [k]: e.target.value }))
    if (errors[k]) setErrors(({ [k]: _, ...rest }) => rest)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const parsed = parseDemoRequest(values)
    if (!parsed.ok) {
      setErrors(parsed.errors)
      const first = Object.keys(DEMO_FIELDS).find(k => k in parsed.errors)
      if (first) document.getElementById(`demo-${first}`)?.focus()
      return
    }
    setStatus('sending')
    try {
      const res = await fetch('/api/assureurs/demo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...parsed.data, locale, site: trap }),
      })
      if (res.ok) {
        setStatus('sent')
        return
      }
      const body = await res.json().catch(() => null)
      if (res.status === 400 && body?.fields) {
        setErrors(body.fields)
        setStatus('idle')
        return
      }
      setStatus('error')
    } catch {
      setStatus('error')
    }
  }

  if (status === 'sent') {
    return (
      <div className={s.form} role="status">
        <p className={s.sentTitle}>{d.succesTitre}</p>
        <p className={h.cardText}>{d.succes}</p>
      </div>
    )
  }

  const field = (k: DemoField, input: ReactElement, optional = false) => (
    <div className={s.field}>
      <label htmlFor={`demo-${k}`}>
        {d.champs[k]}
        {optional && <span className={s.optional}> ({d.facultatif})</span>}
      </label>
      {input}
      {errors[k] && (
        <span id={`demo-${k}-err`} className={s.fieldError}>{d[errors[k]!]}</span>
      )}
    </div>
  )
  const common = (k: DemoField) => ({
    id: `demo-${k}`,
    name: k,
    value: values[k],
    onChange: set(k),
    maxLength: DEMO_FIELDS[k],
    'aria-invalid': errors[k] ? true : undefined,
    'aria-describedby': errors[k] ? `demo-${k}-err` : undefined,
  })
  const hasErrors = Object.keys(errors).length > 0

  return (
    <form className={s.form} onSubmit={submit} noValidate>
      <div className={s.row}>
        {field('nom', <input {...common('nom')} type="text" autoComplete="name" required />)}
        {field('societe', <input {...common('societe')} type="text" autoComplete="organization" required />)}
      </div>
      <div className={s.row}>
        {field('fonction', <input {...common('fonction')} type="text" autoComplete="organization-title" required />)}
        {field('email', <input {...common('email')} type="email" autoComplete="email" inputMode="email" required />)}
      </div>
      {field('assures', (
        <select {...common('assures')} required>
          <option value="" disabled>{d.choisir}</option>
          {INSURED_RANGES.map(r => <option key={r} value={r}>{d.tranches[r]}</option>)}
        </select>
      ))}
      {field('message', <textarea {...common('message')} rows={4} />, true)}

      {/* Champ piège : invisible pour un humain, rempli par les robots. */}
      <div className={s.trap} aria-hidden="true">
        <label htmlFor="demo-site">Site</label>
        <input id="demo-site" name="site" type="text" tabIndex={-1} autoComplete="off" value={trap} onChange={e => setTrap(e.target.value)} />
      </div>

      {hasErrors && <p className={s.formError} role="alert">{d.invalide}</p>}
      {status === 'error' && (
        <p className={s.formError} role="alert">
          {fill(d.erreur, { email: DEMO_TO })}
        </p>
      )}

      <button type="submit" className={s.cta} disabled={status === 'sending'}>
        {status === 'sending' ? d.envoi : d.envoyer}
      </button>

      <p className={s.notice}>
        {fill(d.mention, { email: DEMO_TO, privacy: PRIVACY_EMAIL })}{' '}
        <Link href="/privacy">{d.confidentialite}</Link>
      </p>
    </form>
  )
}
