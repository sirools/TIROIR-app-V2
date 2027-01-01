// pages/statistiques/[token].tsx — le tableau de bord d'un partage, pour
// son vendeur : visiteurs par jour, provenance, pièce par pièce (vues,
// « j'aime » et qui les a posés, offres), et de quoi vérifier chaque chiffre.
// Ouvert depuis Mes partages (bouton 📊 d'une carte).
//
// Le calcul est dans lib/shareStats.ts ; les chiffres arrivent de
// /api/shares/<jeton>/stats, appelée depuis le navigateur pour pouvoir
// écarter les visites faites depuis CET appareil (son identifiant de
// visiteur n'existe que dans le navigateur).
import type { GetServerSidePropsContext } from 'next'
import Head from 'next/head'
import { useEffect, useState } from 'react'
import HeaderApp from '../../components/layout/HeaderApp'
import FooterTiroirWeb from '../../components/layout/FooterTiroirWeb'
import { visitorIdOnThisDevice } from '../../components/SiteVisitTracker'
import { DailyBars, ObjectsTable, SourceBars } from '../../components/stats/StatsCharts'
import s from '../../components/stats/stats.module.css'
import { requireOwner } from '../../lib/inventoryServer'
import { ownedShare } from '../../lib/shareStatsServer'
import type { ShareStats } from '../../lib/shareStats'
import { localePrefix } from '../../lib/localeRouting'
import { fill, intlLocale, useCopy } from '../../locales'

type Props = { token: string; title: string | null }

export async function getServerSideProps(ctx: GetServerSidePropsContext) {
  const gate = await requireOwner(ctx)
  if ('redirect' in gate) return gate
  const link = await ownedShare(gate.owner.admin, String(ctx.params?.token ?? ''), gate.owner.userId)
  // Le partage d'un autre répond comme un partage introuvable.
  if (!link) return { notFound: true as const }
  return { props: { token: link.token, title: link.title ?? null } }
}

export default function ShareStatsPage({ token, title }: Props) {
  const { t: { shareStats: t, account: { myShares: tm } }, locale } = useCopy()
  const [exclude, setExclude] = useState(true)
  const [stats, setStats] = useState<ShareStats | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const name = title ?? tm.untitled

  useEffect(() => {
    let live = true
    setFailed(false)
    const me = exclude ? visitorIdOnThisDevice() : null
    fetch(`/api/shares/${encodeURIComponent(token)}/stats${me ? `?moi=${encodeURIComponent(me)}` : ''}`, { credentials: 'same-origin' })
      .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<ShareStats> })
      .then(data => { if (live) setStats(data) })
      .catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [token, exclude, attempt])

  const nf = (n: number) => n.toLocaleString(intlLocale(locale))
  const longDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(intlLocale(locale), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

  return (
    <>
      <Head>
        <title>{fill(t.metaTitle, { title: name })}</title>
        <meta name="robots" content="noindex,nofollow" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <HeaderApp />
      <main className={s.page}>
        <a className={s.back} href={`${localePrefix(locale)}/mes-partages`}>‹ {t.back}</a>
        <header className={s.head}>
          <div>
            <p className={s.eyebrow}>{t.eyebrow}</p>
            <h1 className={s.title}>{name}</h1>
            {stats && <p className={s.period}>{fill(t.period, { from: longDay(stats.from), to: longDay(stats.to) })}</p>}
          </div>
          <a className={s.open} href={`${localePrefix(locale)}/s/${token}?gerer=1`} target="_blank" rel="noopener noreferrer">{t.open} ↗</a>
        </header>

        {failed && (
          <p className={s.status} role="alert">
            {t.error} <button type="button" className={s.linkBtn} onClick={() => setAttempt(n => n + 1)}>{t.retry}</button>
          </p>
        )}
        {!stats && !failed && <p className={s.status} aria-live="polite">{t.loading}</p>}

        {stats && (
          <div aria-busy={false}>
            <section className={s.kpis} aria-label={t.eyebrow}>
              <Kpi label={t.kpi.visitors} value={nf(stats.totals.visitors)} hint={t.kpi.visitorsHint} />
              <Kpi label={t.kpi.views} value={nf(stats.totals.views)} hint={t.kpi.viewsHint} />
              <Kpi label={t.kpi.likes} value={nf(stats.totals.likes)} hint={t.kpi.likesHint} />
              <Kpi label={t.kpi.bids} value={nf(stats.totals.bids)}
                hint={fill(stats.totals.bidders === 1 ? t.kpi.biddersOne : t.kpi.biddersOther, { n: nf(stats.totals.bidders) })} />
            </section>

            {stats.totals.views === 0 && <p className={s.status}>{t.empty}</p>}

            <section className={s.card} aria-labelledby="st-daily">
              <h2 id="st-daily" className={s.cardTitle}>{t.daily.title}</h2>
              <p className={s.cardSub}>{t.daily.sub}</p>
              <DailyBars daily={stats.daily} />
            </section>

            <div className={s.twoCols}>
              <section className={s.card} aria-labelledby="st-sources">
                <h2 id="st-sources" className={s.cardTitle}>{t.sources.title}</h2>
                <p className={s.cardSub}>{t.sources.sub}</p>
                <SourceBars sources={stats.sources} />
              </section>

              <section className={`${s.card} ${s.check}`} aria-labelledby="st-check">
                <h2 id="st-check" className={s.cardTitle}>{t.check.title}</h2>
                <p className={s.cardSub}>{t.check.sub}</p>
                <label className={s.toggle}>
                  <input type="checkbox" checked={exclude} onChange={e => { setStats(null); setExclude(e.target.checked) }} />
                  <span>{t.check.exclude}</span>
                </label>
                <ul className={s.checkList}>
                  <li>{fill(t.check.views, { views: nf(stats.totals.views), showcase: nf(stats.totals.showcaseViews), objects: nf(stats.totals.objectViews), auctions: nf(stats.totals.auctionViews) })}</li>
                  <li>{fill(t.check.counter, { counter: nf(stats.totals.linkCounter) })}</li>
                  <li>{t.check.visitors}</li>
                  <li>{fill(t.check.excluded, { mine: nf(stats.excluded.mine), dev: nf(stats.excluded.dev) })}</li>
                  <li>{t.check.likes}</li>
                </ul>
              </section>
            </div>

            <section className={s.card} aria-labelledby="st-objects">
              <h2 id="st-objects" className={s.cardTitle}>{t.objects.title}</h2>
              <p className={s.cardSub}>{t.objects.sub}</p>
              <ObjectsTable objects={stats.objects} />
            </section>
          </div>
        )}
      </main>
      <FooterTiroirWeb />
    </>
  )
}

function Kpi({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className={s.kpi}>
      <p className={s.kpiLabel}>{label}</p>
      <p className={s.kpiValue}>{value}</p>
      <p className={s.kpiHint}>{hint}</p>
    </div>
  )
}
