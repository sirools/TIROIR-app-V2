// pages/ventes/index.tsx — l'onglet Ventes : les objets du compte déclarés
// « en vente » (annonces Leboncoin préparées sur le site, ou statut posé à
// la main) et ceux qui sont « vendus », avec la date et le prix connus.
// Au-dessus, le tableau du vendeur : offres reçues sur la fiche de vente
// (en attente de réponse), ventes aux enchères en cours, à remettre en main
// propre, terminées ; et les ventes où le compte a enchéri.
// Pour les comptes ouverts au Market (lib/market/access.ts) : « Recevoir les
// paiements en ligne » — activation du compte vendeur Stripe (Express) et son
// état (pas activé / incomplet / en vérification / actif), avec la commission.
import type { GetServerSidePropsContext } from 'next'
import Head from 'next/head'
import Link from 'next/link'
import { useState } from 'react'
import { useRouter } from 'next/router'
import HeaderApp from '../../components/layout/HeaderApp'
import FooterTiroirWeb from '../../components/layout/FooterTiroirWeb'
import { normCurrency } from '../../lib/inventory'
import { loadSales, requireOwner, type SaleRow } from '../../lib/inventoryServer'
import { auctionsEnabled, timeLeft } from '../../lib/auction'
import { listAuctions, type AuctionSummary } from '../../lib/auctionServer'
import { listOfferGroups } from '../../lib/messagingServer'
import { pendingCount, type OfferGroup, type RankedOffer } from '../../lib/offerRanking'
import { fill, intlLocale, useCopy } from '../../locales'
import { marketAllowed } from '../../lib/market/access'
import { marketConfig, marketStripeEnv } from '../../lib/market/config'
import { loadSeller, syncSeller } from '../../lib/market/server'
import { sellerStatus, type SellerStatus } from '../../lib/market/stripe'
import { ordersOf } from '../../lib/market/sales'
import { stripeClient } from '../../lib/stripe/api'
import { MARKETPLACE_FEE_RATE, MARKETPLACE_MAX_EUR, MARKETPLACE_MIN_EUR } from '../../lib/offers'
import { orderAmounts, snapshotOf } from '../../lib/market/fees'
import { taxSummaryFor } from '../../lib/market/dac7Server'
import TaxProfile, { type TaxSummary } from '../../components/sales/TaxProfile'
import { pillClass } from '../../components/sales/statusPill'

/** Bloc « paiement en ligne » : null si le compte n'a pas accès au Market. */
type Payments = { status: SellerStatus; testMode: boolean; example: { price: number; fee: number; net: number } }
type OrderLine = { id: string; title: string; role: 'buyer' | 'seller'; status: string; totalCents: number }
type Props = { sales: SaleRow[]; auctions: AuctionSummary[]; auctionsOn: boolean; offers: OfferGroup[]; payments: Payments | null; orders: OrderLine[]; tax: TaxSummary | null }

/** Informations fiscales (DAC7) : pour un vendeur qui a ouvert les paiements en ligne. */
async function loadTax(admin: Parameters<typeof marketAllowed>[0], userId: string, payments: Payments | null): Promise<TaxSummary | null> {
  const env = marketStripeEnv()
  if (!env || !payments || payments.status === 'none') return null
  const now = new Date()
  const s = await taxSummaryFor(admin, userId, env.mode, now)
  return { status: s.status, kind: s.kind, year: now.getUTCFullYear(), sales: s.year?.sales ?? 0, netCents: s.year?.netCents ?? 0, asked: s.asked }
}

async function loadOrders(admin: Parameters<typeof marketAllowed>[0], userId: string): Promise<OrderLine[]> {
  if (!marketStripeEnv()) return []
  return (await ordersOf(admin, userId)).map(o => ({
    id: o.id, title: o.title ?? 'Tiroir', role: o.buyer_id === userId ? 'buyer' : 'seller', status: o.status,
    totalCents: o.buyer_id === userId ? o.buyer_total_cents ?? o.price_cents + o.shipping_cents : o.price_cents + o.shipping_cents,
  }))
}

async function loadPayments(admin: Parameters<typeof marketAllowed>[0], userId: string): Promise<Payments | null> {
  const env = marketStripeEnv()
  if (!env || !(await marketAllowed(admin, userId))) return null
  let seller = await loadSeller(admin, userId, env.mode)
  // Au retour de Stripe (ou tant qu'il n'est pas actif), l'état est relu chez Stripe ;
  // le webhook account.updated le tient aussi à jour.
  if (seller && sellerStatus(seller) !== 'active') {
    try { seller = await syncSeller(admin, stripeClient(env), seller.stripe_account_id) } catch (e) { console.error('[ventes] stripe', (e as Error).message) }
  }
  const a = orderAmounts(300_000, 0, snapshotOf(marketConfig()))
  return {
    status: sellerStatus(seller), testMode: env.mode === 'test',
    example: { price: a.priceCents / 100, fee: (a.sellerFeeHtCents + a.sellerFeeVatCents) / 100, net: a.sellerNetCents / 100 },
  }
}

export async function getServerSideProps(ctx: GetServerSidePropsContext) {
  const gate = await requireOwner(ctx)
  if ('redirect' in gate) return gate
  const on = auctionsEnabled()
  const [sales, listed, offers, payments, orders] = await Promise.all([
    loadSales(gate.owner),
    on ? listAuctions(gate.owner.admin, gate.owner.userId) : Promise.resolve({ auctions: [], ready: false }),
    listOfferGroups(gate.owner.admin, gate.owner.userId).catch(() => []),
    loadPayments(gate.owner.admin, gate.owner.userId).catch(e => { console.error('[ventes] paiements', (e as Error).message); return null }),
    loadOrders(gate.owner.admin, gate.owner.userId).catch(() => []),
  ])
  const tax = await loadTax(gate.owner.admin, gate.owner.userId, payments).catch(e => { console.error('[ventes] DAC7', (e as Error).message); return null })
  // Sans les tables d'enchères en base, l'onglet garde ses annonces et ne montre pas la salle des ventes.
  return { props: { sales, auctions: listed.auctions, auctionsOn: on && listed.ready, offers, payments, orders, tax } }
}

export default function SalesPage({ sales, auctions, auctionsOn, offers, payments, orders, tax }: Props) {
  const { t: { inventory: { sales: t, auction: ta }, auctions: { board: tb }, sales: tp }, locale } = useCopy()
  const amountOf = (n: number, currency: string) =>
    n.toLocaleString(intlLocale(locale), { style: 'currency', currency, maximumFractionDigits: n % 1 ? 2 : 0 })
  const money = (n: number, o: SaleRow) =>
    n.toLocaleString(intlLocale(locale), { style: 'currency', currency: normCurrency(o.value_currency), maximumFractionDigits: n % 1 ? 2 : 0 })
  const day = (iso: string) => new Date(iso).toLocaleDateString(intlLocale(locale), { day: 'numeric', month: 'long', year: 'numeric' })
  const platform = (o: SaleRow) => (o.listing_platform === 'leboncoin' ? t.leboncoin : o.listing_platform)

  /** Ce qu'on sait d'une vente, en une ligne : date, plateforme, prix. */
  function facts(o: SaleRow): string {
    const out: string[] = []
    const where = platform(o)
    if (o.status === 'sold') {
      if (o.sold_at) out.push(fill(t.soldOn, { date: day(o.sold_at) }))
      if (o.sold_price !== null) out.push(fill(t.soldFor, { price: money(o.sold_price, o) }))
    } else {
      if (o.listed_at) out.push(`${fill(t.listedOn, { date: day(o.listed_at) })}${where ? ` ${fill(t.onPlatform, { platform: where })}` : ''}`)
      const asked = o.sale_price_lot ?? (o.sale_price !== null ? o.sale_price * (o.quantity ?? 1) : null)
      if (asked !== null) out.push(fill(t.asking, { price: money(asked, o) }))
    }
    return out.join(' · ')
  }

  /** Une vente en une ligne : prix, offres, temps restant ou date de fin. */
  function auctionFacts(a: AuctionSummary): string {
    const price = a.price.toLocaleString(intlLocale(locale), { style: 'currency', currency: a.currency, maximumFractionDigits: a.price % 1 ? 2 : 0 })
    const left = a.state === 'open' ? timeLeft(a.endsAt) : null
    const leftText = left
      ? [left.days ? fill(ta.days, { n: left.days }) : '', fill(ta.hours, { n: left.hours }), left.days ? '' : fill(ta.minutes, { n: left.minutes })].filter(Boolean).join(' ')
      : ''
    return [
      price,
      a.hasBids ? fill(a.bidCount === 1 ? ta.bidsOne : ta.bidsOther, { n: a.bidCount }) : ta.noBid,
      left ? fill(ta.endsIn, { time: leftText }) : a.state !== 'cancelled' ? fill(ta.endedOn, { date: day(a.endsAt) }) : '',
      a.role === 'bidder' && a.state === 'open' ? (a.leading ? ta.leading : ta.outbid) : '',
    ].filter(Boolean).join(' · ')
  }

  const router = useRouter()
  const [acceptBusy, setAcceptBusy] = useState<string | null>(null)
  const [acceptError, setAcceptError] = useState<string | null>(null)
  /** Accepte la meilleure offre d'un objet ; les autres acheteurs reçoivent un message poli (serveur). */
  async function acceptBest(g: OfferGroup, o: RankedOffer) {
    const others = g.offers.length - 1
    if (!window.confirm(fill(others > 0 ? tb.acceptConfirmOthers : tb.acceptConfirm, { name: o.from, amount: amountOf(o.amount, o.currency), n: others }))) return
    setAcceptBusy(o.offerId); setAcceptError(null)
    try {
      const res = await fetch(`/api/messages/${o.threadId}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'offer', answer: 'accept', offerId: o.offerId, locale }),
      })
      if (res.ok) { await router.replace(router.asPath, undefined, { scroll: false }); return }
      setAcceptError(g.objectId)
    } catch { setAcceptError(g.objectId) }
    finally { setAcceptBusy(null) }
  }
  /** « 40 € → toi 70 € → 55 € » */
  const historyOf = (o: RankedOffer) => o.history.map(h => `${h.by === 'seller' ? `${tb.historyYou} ` : ''}${amountOf(h.amount, h.currency)}`).join(' → ')

  const [payBusy, setPayBusy] = useState(false)
  const [payError, setPayError] = useState(false)
  async function goStripe(action: 'onboard' | 'dashboard') {
    setPayBusy(true); setPayError(false)
    try {
      const res = await fetch('/api/market/seller', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, locale, back: 'ventes' }) })
      const data = await res.json().catch(() => ({})) as { url?: string }
      if (res.ok && data.url) { window.location.href = data.url; return }
    } catch { /* réseau */ }
    setPayError(true); setPayBusy(false)
  }
  const eur = (n: number) => amountOf(n, 'EUR')

  const groups = [
    { key: 'for_sale', title: t.forSale, items: sales.filter(o => o.status === 'for_sale') },
    { key: 'sold', title: t.sold, items: sales.filter(o => o.status === 'sold') },
  ].filter(g => g.items.length > 0)

  return (
    <>
      <Head>
        <title>{t.metaTitle}</title>
        <meta name="robots" content="noindex,nofollow" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <div className="root">
        <HeaderApp />
        <main className="main">
          <h1 className="page-title">{t.title}</h1>
          <p className="intro">{t.intro}</p>

          {payments && (
            <section className="pay" aria-labelledby="pay-title">
              <div className="pay-head">
                <h2 id="pay-title">{tb.payTitle}</h2>
                <span className={pillClass(payments.status)}>{tb.payStatus[payments.status]}</span>
              </div>
              <p className="pay-hint">{tb.payStatusHint[payments.status]}</p>
              <p className="pay-text">{fill(tb.payIntro, { min: eur(MARKETPLACE_MIN_EUR), max: eur(MARKETPLACE_MAX_EUR) })}</p>
              <p className="pay-example">{fill(tb.payExample, {
                price: eur(payments.example.price),
                rate: `${(MARKETPLACE_FEE_RATE * 100).toLocaleString(intlLocale(locale))} %`,
                fee: eur(payments.example.fee), net: eur(payments.example.net),
              })}</p>
              <p className="pay-note">{tb.payExampleNote}</p>
              <p className="pay-note"><Link href="/conditions-ventes" legacyBehavior passHref><a>{tb.payTerms}</a></Link></p>
              {payments.testMode && <p className="pay-note">{tb.payTest}</p>}
              {payError && <p className="notice notice-error" role="alert">{tb.payError}</p>}
              <div className="pay-actions">
                {payments.status !== 'active' && payments.status !== 'review' && (
                  <button type="button" className="primary-btn" disabled={payBusy} onClick={() => goStripe('onboard')}>
                    {payments.status === 'none' ? tb.payStart : tb.payResume}
                  </button>
                )}
                {payments.status !== 'none' && (
                  <button type="button" className="ghost-btn" disabled={payBusy} onClick={() => goStripe('dashboard')}>{tb.payDashboard}</button>
                )}
              </div>
            </section>
          )}

          {tax && <TaxProfile summary={tax} />}

          {orders.length > 0 && (
            <div className="group" id="commandes">
              <h2>{tp.board.title} <span>{orders.length}</span></h2>
              <ul className="list">
                {orders.map(o => (
                  <li key={o.id}>
                    <Link href={`/achats/${o.id}`} legacyBehavior passHref>
                      <a className="row">
                        <span className="text">
                          <span className="title">{o.title}</span>
                          <span className="facts">{o.role === 'buyer' ? tp.board.buying : tp.board.selling} · {amountOf(o.totalCents / 100, 'EUR')}</span>
                        </span>
                        <span className={pillClass(o.status)}>{((o.role === 'buyer' ? tp.order.statusBuyer : tp.order.statusSeller) as Record<string, string>)[o.status] ?? o.status}</span>
                      </a>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {offers.length > 0 && (
            <div className="group">
              <h2>{tb.offers} <span>{pendingCount(offers)}</span></h2>
              <p className="section-intro">{tb.offersIntro}</p>
              {offers.map(g => (
                <div className="offer-group" key={g.objectId}>
                  <h3 className="offer-title">
                    {g.title}
                    <span>{fill(g.offers.length === 1 ? tb.offerCountOne : tb.offerCountOther, { n: g.offers.length })}</span>
                  </h3>
                  <ol className="list">
                    {g.offers.map(o => (
                      <li key={o.threadId} className={o.rank === 1 ? 'offer best' : 'offer'}>
                        <span className="rank" aria-label={fill(tb.rankLabel, { n: o.rank })}>{o.rank}</span>
                        <span className="text">
                          <span className="title">
                            {fill(tb.offerLine, { name: o.from, amount: amountOf(o.amount, o.currency) })}
                            {o.rank === 1 && g.offers.length > 1 && <em className="best-tag">{tb.bestOffer}</em>}
                          </span>
                          <span className="facts">{day(o.at)}{o.history.length > 1 ? ` · ${tb.historyLabel} : ${historyOf(o)}` : ''}</span>
                        </span>
                        <span className="offer-actions">
                          {o.rank === 1 && (
                            <button type="button" className="primary-btn small" disabled={acceptBusy !== null} onClick={() => acceptBest(g, o)}>
                              {fill(tb.acceptBest, { amount: amountOf(o.amount, o.currency) })}
                            </button>
                          )}
                          <Link href={`/messages/${o.threadId}`} className="ghost-btn small">{tb.openOffer}</Link>
                        </span>
                      </li>
                    ))}
                  </ol>
                  {acceptError === g.objectId && <p className="offer-error" role="alert">{tb.acceptFailed}</p>}
                </div>
              ))}
            </div>
          )}

          {auctionsOn && (
            <div className="group">
              <h2>{ta.sectionTitle}</h2>
              <p className="section-intro">{ta.sectionIntro}</p>
              {auctions.length === 0 ? (
                <p className="none">{ta.noneYet}</p>
              ) : (
                [
                  { key: 'live', title: tb.live, items: auctions.filter(a => a.role === 'seller' && a.state === 'open') },
                  { key: 'hand', title: tb.toHandOver, items: auctions.filter(a => a.role === 'seller' && a.state === 'won') },
                  { key: 'ended', title: tb.ended, items: auctions.filter(a => a.role === 'seller' && !['open', 'won'].includes(a.state)) },
                  { key: 'bidder', title: ta.joined, items: auctions.filter(a => a.role === 'bidder') },
                ].filter(g => g.items.length > 0).map(g => (
                  <div key={g.key} className="sub">
                    <h3>{g.title}</h3>
                    <ul className="list">
                      {g.items.map(a => (
                        <li key={`${g.key}-${a.token}`}>
                          <Link href={`/ventes/${a.token}`} legacyBehavior passHref>
                            <a className="row">
                              <span className="text">
                                <span className="title">{a.title}</span>
                                <span className="facts">{auctionFacts(a)}{g.key === 'hand' ? ` · ${tb.handOverHint}` : ''}</span>
                              </span>
                              <span className={pillClass(a.state)}>{ta.state[a.state]}</span>
                            </a>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))
              )}
            </div>
          )}

          {sales.length === 0 && orders.length === 0 && offers.length === 0 && auctions.length === 0 && (
            <div className="empty">
              <p className="empty-title">{t.empty}</p>
              <p>{t.emptyHint}</p>
              <Link href="/mes-collections" legacyBehavior passHref><a className="ghost-btn">{t.goCollections}</a></Link>
            </div>
          )}

          {groups.map(g => (
            <div key={g.key} className="group">
              <h2>{g.title} <span>{g.items.length}</span></h2>
              <ul className="list">
                {g.items.map(o => (
                  <li key={o.id}>
                    <Link href={`/mes-collections/objets/${o.id}`} legacyBehavior passHref>
                      <a className="row">
                        <span className="thumb">
                          {o.thumb ? <img src={o.thumb} alt="" loading="lazy" /> : <span aria-hidden="true">📦</span>}
                        </span>
                        <span className="text">
                          <span className="title">{o.title}{(o.quantity ?? 1) > 1 ? ` ×${o.quantity}` : ''}</span>
                          <span className="facts">{facts(o)}</span>
                        </span>
                      </a>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </main>
        <FooterTiroirWeb />
      </div>
      <style jsx>{`
        * { box-sizing: border-box; }
        .root { min-height: 100vh; background: var(--beige-2); font-family: var(--font-body); color: var(--ink); display: flex; flex-direction: column; }
        .main { flex: 1; width: 100%; max-width: 860px; margin: 0 auto; padding: 40px 16px 64px; }
        .page-title { font-size: var(--text-xxl); font-weight: 800; letter-spacing: -0.5px; line-height: 1.15; margin: 0 0 8px; }
        .intro { font-size: 15px; color: var(--muted); margin: 0 0 28px; }
        .empty { background: var(--white); border: 1px solid var(--border-light); border-radius: var(--radius); padding: 24px; font-size: 15px; line-height: 1.5; color: var(--muted); }
        .empty p { margin: 0 0 12px; max-width: 60ch; }
        .empty-title { color: var(--ink); font-weight: 700; }
        .group { margin-bottom: 28px; }
        .pay { background: var(--white); border: 1px solid var(--border-light); border-radius: var(--radius); padding: 18px 20px; margin-bottom: 28px; }
        .pay-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
        .pay-head h2 { margin: 0; }
        .pay p { margin: 8px 0 0; font-size: 14px; line-height: 1.5; max-width: 70ch; }
        .pay-hint { font-weight: 600; }
        .pay-text, .pay-note { color: var(--muted); }
        .pay-note { font-size: 13px !important; }
        .pay-example { font-weight: 700; font-variant-numeric: tabular-nums; }
        .pay-actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 14px; }
        h2 { font-size: var(--text-md); font-weight: 700; margin: 0 0 12px; display: flex; align-items: baseline; gap: 8px; }
        h2 span { font-size: 13px; font-weight: 400; color: var(--muted); }
        /* display : la remise à zéro du site met les listes en ligne. */
        .list { display: block; list-style: none; margin: 0; padding: 0; background: var(--white); border: 1px solid var(--border-light); border-radius: var(--radius); overflow: hidden; }
        .list li + li { border-top: 1px solid var(--border-light); }
        .row { display: flex; align-items: center; gap: 14px; padding: 10px 14px; text-decoration: none; color: inherit; }
        .row:hover { background: var(--surface-subtle); }
        .row:focus-visible { outline: 2px solid var(--orange); outline-offset: -2px; }
        .thumb { width: 56px; height: 56px; border-radius: 10px; overflow: hidden; background: var(--beige); flex-shrink: 0; display: flex; align-items: center; justify-content: center; font-size: 22px; }
        .thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
        .title { font-size: 15px; font-weight: 600; overflow-wrap: anywhere; }
        .facts { font-size: 13px; color: var(--muted); }
        .section-intro { margin: -6px 0 14px; font-size: 14px; color: var(--muted); }
        .none { margin: 0; padding: 16px 18px; background: var(--white); border: 1px solid var(--border-light); border-radius: var(--radius); font-size: 14px; line-height: 1.45; color: var(--muted); }
        .sub { margin-bottom: 16px; }
        h3 { font-size: 13px; font-weight: 700; color: var(--muted); margin: 0 0 8px; }
        .text { flex: 1; }
        .offer-group + .offer-group { margin-top: 18px; }
        .offer-title { display: flex; align-items: baseline; gap: 8px; font-size: 15px; color: var(--ink); }
        .offer-title span { font-size: 13px; font-weight: 400; color: var(--muted); }
        .offer { display: flex; align-items: center; gap: 12px; padding: 10px 14px; }
        .offer.best { background: var(--surface-subtle); }
        .rank { width: 28px; height: 28px; border-radius: 50%; background: var(--beige); color: var(--ink); font-weight: 700; font-size: 13px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; font-variant-numeric: tabular-nums; }
        .best .rank { background: var(--orange); color: var(--white); }
        .best-tag { font-style: normal; font-size: 12px; font-weight: 600; color: var(--orange); margin-left: 8px; }
        .offer-actions { display: flex; gap: 8px; flex-shrink: 0; flex-wrap: wrap; justify-content: flex-end; }
        .offer-actions :global(.small) { padding: 7px 12px; font-size: 13px; text-decoration: none; }
        .offer-error { margin: 8px 0 0; font-size: 13px; color: var(--error); }
        @media (max-width: 560px) {
          .offer { flex-wrap: wrap; }
          .offer .text { flex: 1 1 calc(100% - 40px); }
          .offer-actions { width: 100%; padding-left: 40px; justify-content: flex-start; }
        }
      `}</style>
    </>
  )
}
