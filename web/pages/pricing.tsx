import Head from 'next/head'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import type { GetStaticProps } from 'next'
import HeaderTiroirWeb from '../components/layout/HeaderTiroirWeb'
import FooterTiroirWeb from '../components/layout/FooterTiroirWeb'
import { localeLinks } from '../components/layout/LocaleLinks'
import StoreButtons from '../components/StoreButtons'
import { OFFERS_V4, displayVatRate, withVat } from '../lib/offers'
import { fill, formatEur, useCopy } from '../locales'
import { useBillingCopy } from '../locales/billing'
import { creditsSaleOpen, stripeEnv, type BillingPeriod, type PlanTier } from '../lib/stripeConfig'
import { offerFromQuery, subscribePath } from '../lib/subscribeFlow'
import { fetchPlanQuotas, FALLBACK, type PlanQuotas } from '../lib/planQuotas'

// Grille V4 (page Notion « Page Tarifs — textes V4 »). Tous les prix
// viennent de lib/offers.ts : la page, Torix et les tests lisent la même
// source. Textes dans web/locales (pricing), en cinq langues ; prix au
// format de la langue.
//
// Premium et Pro : le bouton ouvre le tunnel d'abonnement
// (/abonnement?offre=…&periode=…, lib/subscribeFlow.ts), Stripe Checkout
// ensuite. Tant que Stripe n'est pas configuré sur le serveur (paymentOpen,
// lu au build), les boutons affichent « Bientôt disponible ». Le gratuit
// renvoie vers les stores, Business vers une adresse e-mail. Retour d'un
// paiement abandonné : ?offre=…&periode=…&paiement=annule, message neutre
// et offre gardée.
//
// Quotas : ceux RÉELLEMENT appliqués (app_settings, réglés dans le
// back-office), relus au plus toutes les heures (lib/planQuotas.ts). Chaque
// ligne de la page doit correspondre à ce que le code donne : refonte du
// 20/12/2026 (comparaison Premium / Pro, « Ce que vous achetez avec Pro »,
// offre Fondateurs).
const { packs, premium, pro } = OFFERS_V4

const PLAN_CARD: React.CSSProperties = { padding: '28px 24px', display: 'flex', flexDirection: 'column', gap: 18, minWidth: 0 }
const PLAN_NAME: React.CSSProperties = { fontSize: 13, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 8 }
const PRICE: React.CSSProperties = { fontSize: 38, fontWeight: 800, color: 'var(--ink)', lineHeight: 1 }
const PRICE_UNIT: React.CSSProperties = { fontSize: 15, color: 'var(--muted)' }
const PRICE_SUB: React.CSSProperties = { fontSize: 14, color: 'var(--muted)', marginTop: 6 }
const LIST: React.CSSProperties = { listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 10 }
const ITEM: React.CSSProperties = { display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 15, color: 'var(--ink)', lineHeight: 1.35 }

type Props = { paymentOpen: boolean; creditsOpen: boolean; quotas: PlanQuotas }

/** Business et offre Fondateurs : sur facture, pas de paiement en ligne. */
const BUSINESS_CONTACT = 'mailto:hello@tiroir.app?subject=Tiroir%20Business'
const FOUNDERS_CONTACT = 'mailto:hello@tiroir.app?subject=Tiroir%20Pro%20%E2%80%94%20offre%20Fondateurs'

export default function Pricing({ paymentOpen, creditsOpen, quotas = FALLBACK }: Props) {
  const { t: { pricing: t }, locale } = useCopy()
  const { t: { subscribe: ts } } = useBillingCopy()
  const eur = (n: number) => formatEur(n, locale)
  // Prix de la grille HT ; affichés TTC (TVA 20 % si assujetti), HT en dessous.
  const vat = displayVatRate()
  const ttc = (ht: number) => withVat(ht, vat)
  const q = quotas
  const n = q.freeAnalyses
  const qt = t.quotas
  const freeQuotas = [
    fill(qt.objects, { n: q.freeObjects }), fill(qt.analyses, { n: q.freeAnalyses }),
    fill(qt.estimates, { n: q.freeEstimates }), fill(qt.photos, { n: q.freePhotosPerObject }),
  ]
  const premiumQuotas = [
    fill(qt.analyses, { n: q.premiumAnalyses }), fill(qt.estimates, { n: q.premiumEstimates }),
    fill(qt.enhances, { n: q.premiumEnhances }),
  ]
  const proQuotas = [
    fill(qt.analyses, { n: q.proAnalyses }), fill(qt.estimates, { n: q.proEstimates }),
    fill(qt.enhances, { n: q.proEnhances }),
  ]
  // Offre gardée au retour de Stripe (paiement abandonné). Lue dans
  // l'adresse du navigateur : la page est statique, router.query peut
  // rester vide.
  const [period, setPeriod] = useState<BillingPeriod>('monthly')
  const [chosen, setChosen] = useState<PlanTier | null>(null)
  const [cancelled, setCancelled] = useState(false)
  useEffect(() => {
    const query = Object.fromEntries(new URLSearchParams(window.location.search))
    const offer = offerFromQuery(query)
    if (offer) { setChosen(offer.tier); setPeriod(offer.period) }
    if (query.paiement === 'annule') {
      setCancelled(true)
      requestAnimationFrame(() => document.getElementById('formules')?.scrollIntoView())
    }
  }, [])
  const yearly = period === 'yearly'
  return (
    <>
      <Head>
        <title>{t.meta.title}</title>
        <meta
          name="description"
          content={fill(t.meta.description, {
            premium: eur(ttc(premium.monthlyHt)),
            pro: eur(ttc(pro.monthlyHt)),
          })}
        />
        {localeLinks(locale, '/pricing')}
      </Head>

      <HeaderTiroirWeb />

      <main>
        {/* ── Accroche ── */}
        <section className="section" style={{ background: 'var(--beige)', textAlign: 'center', paddingBottom: 48 }}>
          <div className="container" style={{ maxWidth: 640 }}>
            <div style={{ display: 'inline-block', background: '#FFE4CC', color: 'var(--orange)', padding: '5px 14px', borderRadius: 999, fontSize: 13, fontWeight: 700, marginBottom: 16 }}>
              {t.badge}
            </div>
            <h1 className="h1" style={{ marginBottom: 16 }}>{t.title}</h1>
            <p className="p" style={{ fontSize: 18, maxWidth: 520, margin: '0 auto' }}>
              {t.sub}
            </p>
          </div>
        </section>

        {/* ── Formules ── */}
        <section id="formules" className="section" style={{ paddingTop: 48 }}>
          <div className="container">
            {cancelled && (
              <p role="status" style={{ maxWidth: 640, margin: '0 auto 24px', padding: '12px 16px', borderRadius: 12, background: 'var(--beige)', color: 'var(--ink)', fontSize: 15, textAlign: 'center' }}>
                {ts.cancelled}
              </p>
            )}
            <PeriodToggle period={period} onChange={setPeriod} labels={{ monthly: ts.monthly, yearly: ts.yearly, save: t.twoMonthsFree }} />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: 20, maxWidth: 1180, margin: '0 auto', alignItems: 'stretch' }}>

              {/* Free */}
              <div className="card" style={PLAN_CARD}>
                <div>
                  <div style={PLAN_NAME}>Free</div>
                  <div style={PRICE}>{eur(0)}</div>
                  <div style={PRICE_SUB}>{t.free.afterQuota}</div>
                  <div style={PRICE_SUB}>{t.free.tagline}</div>
                </div>
                <FeatureList quotas={freeQuotas} features={t.free.features} />
                <div style={{ marginTop: 'auto' }}>
                  <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 8, textAlign: 'center' }}>{t.free.start}</div>
                  <StoreButtons variant="card" full locale={locale} />
                </div>
              </div>

              {/* Premium */}
              <div className="card" style={{ ...PLAN_CARD, border: '2px solid var(--orange)', ...(chosen === 'premium' ? CHOSEN : {}) }}>
                <div>
                  <div style={{ ...PLAN_NAME, color: 'var(--orange)' }}>Premium</div>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 4, flexWrap: 'wrap' }}>
                    <span style={PRICE}>{eur(ttc(yearly ? premium.yearlyHt : premium.monthlyHt))}</span>
                    <span style={PRICE_UNIT}>{yearly ? ts.perYearUnit : t.perMonth}{vat ? ` ${t.vatIncl}` : ''}</span>
                  </div>
                  {vat > 0 && <div style={PRICE_SUB}>{fill(t.vatExcl, { price: eur(yearly ? premium.yearlyHt : premium.monthlyHt) })}</div>}
                  <YearlyLine yearly={yearly} yearlyPrice={ttc(premium.yearlyHt)} eur={eur} t={t} />
                  <div style={PRICE_SUB}>{t.premium.tagline}</div>
                </div>
                <FeatureList quotas={premiumQuotas} features={t.premium.features} orange />
                <div style={{ marginTop: 'auto' }}>
                  {paymentOpen
                    ? <BuyLink href={subscribePath('premium', period)} label={t.premium.cta} primary />
                    : <SoonButton label={t.premium.cta} soon={t.soon} primary />}
                </div>
              </div>

              {/* Pro */}
              <div className="card" style={{ ...PLAN_CARD, ...(chosen === 'pro' ? CHOSEN : {}) }}>
                <div>
                  <div style={PLAN_NAME}>Pro</div>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 4, flexWrap: 'wrap' }}>
                    <span style={PRICE}>{eur(ttc(yearly ? pro.yearlyHt : pro.monthlyHt))}</span>
                    <span style={PRICE_UNIT}>{yearly ? ts.perYearUnit : t.perMonth}{vat ? ` ${t.vatIncl}` : ''}</span>
                  </div>
                  {vat > 0 && <div style={PRICE_SUB}>{fill(t.vatExcl, { price: eur(yearly ? pro.yearlyHt : pro.monthlyHt) })}</div>}
                  <YearlyLine yearly={yearly} yearlyPrice={ttc(pro.yearlyHt)} eur={eur} t={t} />
                  <div style={PRICE_SUB}>{t.pro.tagline}</div>
                </div>
                <FeatureList quotas={proQuotas} features={t.pro.features} />
                <div style={{ marginTop: 'auto' }}>
                  {paymentOpen
                    ? <BuyLink href={subscribePath('pro', period)} label={t.pro.cta} />
                    : <SoonButton label={t.pro.cta} soon={t.soon} />}
                </div>
              </div>

              {/* Business — sur facture */}
              <div className="card" style={{ ...PLAN_CARD, background: 'var(--ink)', color: 'white' }}>
                <div>
                  <div style={{ ...PLAN_NAME, color: 'rgba(255,255,255,0.7)' }}>Business</div>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 4, flexWrap: 'wrap' }}>
                    <span style={{ ...PRICE, color: 'white' }}>{t.business.quote}</span>
                  </div>
                  <div style={{ ...PRICE_SUB, color: 'rgba(255,255,255,0.7)' }}>{t.business.billing}</div>
                  <div style={{ ...PRICE_SUB, color: 'rgba(255,255,255,0.7)' }}>{t.business.tagline}</div>
                </div>
                <ul style={LIST}>
                  {t.business.features.map(f => (
                    <li key={f} style={{ ...ITEM, color: 'white' }}><CheckIcon dark /> {f}</li>
                  ))}
                </ul>
                <div style={{ marginTop: 'auto' }}>
                  <a
                    href={BUSINESS_CONTACT}
                    style={{
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      padding: '13px 16px', borderRadius: 12, background: 'white',
                      color: 'var(--ink)', fontWeight: 700, fontSize: 15, textDecoration: 'none',
                    }}
                  >
                    {t.business.cta}
                  </a>
                </div>
              </div>

            </div>
            <p style={{ textAlign: 'center', fontSize: 13, color: 'var(--muted)', maxWidth: 640, margin: '24px auto 0' }}>
              {t.note}
            </p>
          </div>
        </section>

        {/* ── Premium ou Pro : la différence ── */}
        <section id="comparer" className="section" style={{ background: 'var(--beige)' }} aria-labelledby="comparer-titre">
          <div className="container" style={{ maxWidth: 960 }}>
            <h2 id="comparer-titre" className="h2" style={{ marginBottom: 12 }}>{t.compare.title}</h2>
            <p className="p" style={{ marginBottom: 28, maxWidth: 720 }}>{t.compare.sub}</p>
            <CompareTable t={t.compare} quotas={q} />
          </div>
        </section>

        {/* ── Ce que vous achetez avec Pro + offre Fondateurs ── */}
        <section id="pro" className="section" aria-labelledby="pro-titre">
          <div className="container" style={{ maxWidth: 960 }}>
            <div className="pricing-pro-grid">
              <div>
                <h2 id="pro-titre" className="h2" style={{ marginBottom: 20 }}>{t.proDetail.title}</h2>
                <ol className="pricing-pro-list">
                  {t.proDetail.items.map(item => (
                    <li key={item}>{fill(item, { month: eur(pro.monthlyHt), year: eur(pro.yearlyHt) })}</li>
                  ))}
                </ol>
                <div style={{ maxWidth: 320, marginTop: 24 }}>
                  {paymentOpen
                    ? <BuyLink href={subscribePath('pro', period)} label={t.pro.cta} primary />
                    : <SoonButton label={t.pro.cta} soon={t.soon} primary />}
                </div>
              </div>
              <aside className="card pricing-founders" aria-labelledby="fondateurs-titre">
                <span className="pricing-founders-badge">{t.founders.badge}</span>
                <h3 id="fondateurs-titre" className="pricing-founders-title">{t.founders.title}</h3>
                <ul style={LIST}>
                  {t.founders.items.map(item => (
                    <li key={item} style={ITEM}><CheckIcon orange /> {item}</li>
                  ))}
                </ul>
                <p style={{ fontSize: 14, color: 'var(--muted)', margin: 0 }}>{t.founders.note}</p>
                <a href={FOUNDERS_CONTACT} className="pricing-founders-cta">{t.founders.cta}</a>
              </aside>
            </div>
          </div>
        </section>

        {/* ── Crédits IA ── */}
        <section className="section" style={{ background: 'var(--beige-2)' }}>
          <div className="container" style={{ maxWidth: 680 }}>
            <h2 className="h2" style={{ marginBottom: 12 }}>{t.credits.title}</h2>
            <p className="p" style={{ marginBottom: 24 }}>
              {t.credits.sub}
            </p>
            <div className="card" style={{ padding: '4px 20px' }}>
              {packs.map((p, i) => (
                <div key={p.credits} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, padding: '16px 0', borderTop: i === 0 ? undefined : '1px solid rgba(0,0,0,0.06)', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 16, color: 'var(--ink)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    {fill(t.credits.unit, { n: p.credits.toLocaleString(locale) })}
                    {p.popular && (
                      <span style={{ background: 'var(--orange)', color: 'white', fontSize: 12, fontWeight: 700, padding: '3px 10px', borderRadius: 999 }}>
                        {t.credits.popular}
                      </span>
                    )}
                  </span>
                  <strong style={{ fontSize: 16, whiteSpace: 'nowrap' }}>{eur(p.priceTtc)}</strong>
                </div>
              ))}
            </div>
            <p style={{ fontSize: 14, color: 'var(--muted)', margin: '16px 0 20px' }}>
              {t.credits.note}
            </p>
            <div style={{ maxWidth: 320 }}>
              {creditsOpen
                ? <BuyLink href="/credits" label={t.credits.cta} primary />
                : <SoonButton label={t.credits.cta} soon={t.soon} primary />}
            </div>
          </div>
        </section>

        {/* ── FAQ ── */}
        <section className="section">
          <div className="container" style={{ maxWidth: 680 }}>
            <h2 className="h2" style={{ marginBottom: 32 }}>{t.faqTitle}</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
              {t.faq.map(({ q, a }, i) => (
                <div key={q} style={{ borderTop: i === 0 ? '1px solid rgba(0,0,0,0.08)' : undefined, borderBottom: '1px solid rgba(0,0,0,0.08)', padding: '20px 0' }}>
                  <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--ink)', marginBottom: 8 }}>{q}</div>
                  <div style={{ fontSize: 15, color: 'var(--muted)', lineHeight: 1.6 }}>{a}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── CTA final ── */}
        <section className="section">
          <div className="container">
            <div className="cta-final">
              <h3 className="h2" style={{ color: 'white' }}>{t.final.title}</h3>
              <p style={{ opacity: 0.85, marginTop: 8 }}>
                {fill(t.final.sub, { n, objects: q.freeObjects })}
              </p>
              <div style={{ display: 'flex', justifyContent: 'center', marginTop: 16 }}>
                <StoreButtons variant="onColor" locale={locale} />
              </div>
            </div>
          </div>
        </section>
      </main>

      <FooterTiroirWeb />
      <style jsx global>{`
        .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
        .pricing-compare-wrap { overflow-x: auto; border-radius: var(--radius-lg); background: var(--white); box-shadow: var(--shadow); }
        .pricing-compare-wrap:focus-visible { outline: 3px solid var(--orange); outline-offset: 3px; }
        .pricing-compare { width: 100%; min-width: 600px; border-collapse: collapse; font-size: 15px; color: var(--ink); }
        .pricing-compare th, .pricing-compare td { padding: 14px 16px; text-align: center; border-bottom: 1px solid var(--border-light); vertical-align: middle; }
        .pricing-compare thead th { font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; color: var(--muted); }
        .pricing-compare thead th.is-pro { color: var(--orange-700); }
        .pricing-compare tbody th { text-align: left; font-weight: 600; }
        .pricing-compare td.is-pro { background: var(--beige); font-weight: 700; }
        .pricing-compare td svg { vertical-align: middle; }
        .pricing-compare tbody tr:last-child th, .pricing-compare tbody tr:last-child td { border-bottom: none; }
        .pricing-pro-grid { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: 40px; align-items: start; }
        @media (max-width: 860px) { .pricing-pro-grid { grid-template-columns: 1fr; } }
        .pricing-pro-list { margin: 0; padding: 0; list-style: none; counter-reset: pro; display: flex; flex-direction: column; gap: 14px; font-size: 16px; line-height: 1.5; color: var(--ink); }
        .pricing-pro-list li { counter-increment: pro; position: relative; padding-left: 36px; }
        .pricing-pro-list li::before { content: counter(pro); position: absolute; left: 0; top: 1px; width: 24px; height: 24px; border-radius: var(--radius-full); background: var(--orange); color: var(--white); font-size: 13px; font-weight: 800; display: flex; align-items: center; justify-content: center; }
        .pricing-founders { padding: 28px 24px; display: flex; flex-direction: column; gap: 16px; border: 2px solid var(--orange); }
        .pricing-founders-badge { align-self: flex-start; background: var(--orange); color: var(--white); font-size: 12px; font-weight: 700; padding: 4px 12px; border-radius: var(--radius-full); }
        .pricing-founders-title { margin: 0; font-size: 22px; font-weight: 800; color: var(--ink); }
        .pricing-founders-cta { display: flex; align-items: center; justify-content: center; padding: 13px 16px; border-radius: 12px; background: var(--ink); color: var(--white); font-weight: 700; font-size: 15px; text-decoration: none; }
        .pricing-founders-cta:focus-visible { outline: 3px solid var(--orange); outline-offset: 3px; }
      `}</style>
    </>
  )
}

// Lu au build : paiement ouvert si Stripe est configuré sur le serveur.
// Quotas relus dans la base au plus toutes les heures.
export const getStaticProps: GetStaticProps<Props> = async () => {
  const { quotas } = await fetchPlanQuotas()
  return {
    props: { paymentOpen: stripeEnv() !== null, creditsOpen: creditsSaleOpen(), quotas },
    revalidate: 3600,
  }
}

/** Quotas d'abord (en gras), puis ce que la formule ouvre. */
function FeatureList({ quotas, features, orange }: { quotas: string[]; features: readonly string[]; orange?: boolean }) {
  return (
    <ul style={LIST}>
      {quotas.map(f => (
        <li key={f} style={{ ...ITEM, fontWeight: 700 }}><CheckIcon orange={orange} /> {f}</li>
      ))}
      {features.map(f => (
        <li key={f} style={ITEM}><CheckIcon orange={orange} /> {f}</li>
      ))}
    </ul>
  )
}

type CompareCopy = {
  caption: string; feature: string; yes: string; no: string
  rows: readonly { label: string; free: string; premium: string; pro: string }[]
}

/** Tableau Gratuit / Premium / Pro. « yes » et « no » deviennent une icône et un texte lu. */
function CompareTable({ t, quotas }: { t: CompareCopy; quotas: PlanQuotas }) {
  const vars = quotas as unknown as Record<string, number>
  const cell = (v: string) => {
    if (v === 'yes') return <><CheckIcon orange /><span className="sr-only">{t.yes}</span></>
    if (v === 'no') return <><span aria-hidden="true" style={{ color: 'var(--muted)' }}>—</span><span className="sr-only">{t.no}</span></>
    return fill(v, vars)
  }
  return (
    <div className="pricing-compare-wrap" role="region" aria-label={t.caption} tabIndex={0}>
      <table className="pricing-compare">
        <caption className="sr-only">{t.caption}</caption>
        <thead>
          <tr>
            <th scope="col">{t.feature}</th>
            <th scope="col">Free</th>
            <th scope="col">Premium</th>
            <th scope="col" className="is-pro">Pro</th>
          </tr>
        </thead>
        <tbody>
          {t.rows.map(r => (
            <tr key={r.label}>
              <th scope="row">{r.label}</th>
              <td>{cell(r.free)}</td>
              <td>{cell(r.premium)}</td>
              <td className="is-pro">{cell(r.pro)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Sous le prix : l'autre période, ou « deux mois offerts » sur l'annuel. */
function YearlyLine({ yearly, yearlyPrice, eur, t }: {
  yearly: boolean; yearlyPrice: number
  eur: (n: number) => string
  t: { perYear: string; twoMonthsFree: string }
}) {
  return yearly
    ? <div style={{ ...PRICE_SUB, color: 'var(--orange)', fontWeight: 700 }}>{t.twoMonthsFree}</div>
    : <div style={PRICE_SUB}>{fill(t.perYear, { price: eur(yearlyPrice) })}</div>
}

/** Offre retrouvée au retour d'un paiement abandonné. */
const CHOSEN: React.CSSProperties = { outline: '3px solid var(--orange)', outlineOffset: 3 }

function PeriodToggle({ period, onChange, labels }: {
  period: BillingPeriod
  onChange: (p: BillingPeriod) => void
  labels: { monthly: string; yearly: string; save: string }
}) {
  const item = (p: BillingPeriod, label: React.ReactNode) => (
    <button
      type="button"
      role="radio"
      aria-checked={period === p}
      onClick={() => onChange(p)}
      style={{
        padding: '8px 18px', borderRadius: 999, border: 'none', cursor: 'pointer', fontFamily: 'inherit',
        fontSize: 14, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6,
        background: period === p ? 'white' : 'transparent',
        color: 'var(--ink)', boxShadow: period === p ? '0 1px 3px rgba(0,0,0,0.12)' : 'none',
      }}
    >
      {label}
    </button>
  )
  return (
    <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 24 }}>
      <div role="radiogroup" style={{ display: 'inline-flex', gap: 4, padding: 4, borderRadius: 999, background: 'var(--beige-2)' }}>
        {item('monthly', labels.monthly)}
        {item('yearly', <>{labels.yearly} <span style={{ color: 'var(--orange)', fontSize: 12 }}>{labels.save}</span></>)}
      </div>
    </div>
  )
}

/** Bouton d'achat actif : ouvre le tunnel d'abonnement. */
function BuyLink({ href, label, primary }: { href: string; label: string; primary?: boolean }) {
  return (
    <Link
      href={href}
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        width: '100%', padding: '13px 16px', borderRadius: 12, textDecoration: 'none',
        border: primary ? 'none' : '1px solid rgba(0,0,0,0.12)',
        background: primary ? 'var(--orange)' : 'white',
        color: primary ? 'white' : 'var(--ink)', fontWeight: 700, fontSize: 15,
      }}
    >
      {label}
    </Link>
  )
}

/** Bouton d'achat inactif : le paiement n'est pas ouvert (Stripe en mode test). */
function SoonButton({ label, soon, primary }: { label: string; soon: string; primary?: boolean }) {
  return (
    <button
      type="button"
      disabled
      aria-disabled="true"
      aria-label={`${label} — ${soon}`}
      style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2,
        width: '100%', padding: '11px 16px', borderRadius: 12, cursor: 'not-allowed',
        border: primary ? 'none' : '1px solid rgba(0,0,0,0.12)',
        background: primary ? 'var(--orange)' : 'white',
        color: primary ? 'white' : 'var(--ink)',
        opacity: 0.6, fontFamily: 'inherit',
      }}
    >
      <span style={{ fontWeight: 700, fontSize: 15 }}>{label}</span>
      <span style={{ fontSize: 12, fontWeight: 500 }}>{soon}</span>
    </button>
  )
}

function CheckIcon({ orange, dark }: { orange?: boolean; dark?: boolean }) {
  const bg = dark ? 'rgba(255,255,255,0.15)' : orange ? '#FFF0E6' : '#F4F4F2'
  const fg = dark ? 'white' : orange ? 'var(--orange)' : '#888'
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0, marginTop: 2 }}>
      <circle cx="8" cy="8" r="8" fill={bg} />
      <path d="M5 8l2 2 4-4" stroke={fg} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
