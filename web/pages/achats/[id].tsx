// pages/achats/[id].tsx — une vente de Tiroir payée en ligne, vue par
// l'acheteur ou par le vendeur (et personne d'autre : 404).
//   · acheteur : payer (s'il est encore temps), puis « J'ai bien reçu », ou
//     « Signaler un problème » (litige : versement gelé, Tiroir tranche) ;
//   · vendeur  : état, ce qu'il reçoit (prix − 5 % TTC), adresse d'envoi
//     (envoi postal seulement), « J'ai remis l'objet » / « J'ai envoyé le colis »,
//     « Rembourser l'acheteur » tant que rien ne lui a été versé.
// L'argent reste chez Stripe jusqu'à la réception confirmée, ou quelques
// jours après la remise sans litige (lib/market/engine.ts).
import type { GetServerSidePropsContext } from 'next'
import Head from 'next/head'
import Link from 'next/link'
import { useRouter } from 'next/router'
import { useEffect, useRef, useState } from 'react'
import HeaderApp from '../../components/layout/HeaderApp'
import FooterTiroirWeb from '../../components/layout/FooterTiroirWeb'
import PayBox from '../../components/sales/PayBox'
import { requireOwner } from '../../lib/inventoryServer'
import { getSaleOrder, payBoxData, salesPayments, type PayBoxData } from '../../lib/market/sales'
import { amountsOf } from '../../lib/market/engine'
import { invoicesOfOrder } from '../../lib/market/saleInvoiceServer'
import { MARKETPLACE_FEE_RATE } from '../../lib/offers'
import { fill, intlLocale, useCopy } from '../../locales'
import { pillClass } from '../../components/sales/statusPill'

type Address = { name: string | null; lines: string[] }
type Props = {
  id: string
  role: 'buyer' | 'seller'
  title: string
  status: string
  handDelivery: boolean
  priceCents: number
  shippingCents: number
  totalCents: number
  feeCents: number
  netCents: number
  payBy: string
  address: Address | null
  payBox: PayBoxData | null
  releaseDays: number
  testMode: boolean
  justPaid: boolean
  /** Factures et avoirs du vendeur (s'il facture) : liens PDF. */
  invoices: { id: string; kind: 'facture' | 'avoir'; number: string }[]
}

function addressOf(raw: unknown): Address | null {
  const o = raw && typeof raw === 'object' ? raw as Record<string, unknown> : null
  if (!o) return null
  const a = (o.address && typeof o.address === 'object' ? o.address : o) as Record<string, unknown>
  const s = (k: string) => (typeof a[k] === 'string' && a[k] ? a[k] as string : null)
  const lines = [s('line1'), s('line2'), [s('postal_code'), s('city')].filter(Boolean).join(' '), s('country')].filter((x): x is string => !!x)
  return { name: typeof o.name === 'string' ? o.name : null, lines }
}

export async function getServerSideProps(ctx: GetServerSidePropsContext) {
  ctx.res.setHeader('Cache-Control', 'private, no-store')
  const gate = await requireOwner(ctx)
  if ('redirect' in gate) return gate
  const pay = salesPayments()
  const { admin, userId } = gate.owner
  const order = pay ? await getSaleOrder(admin, String(ctx.params?.id ?? '')) : null
  if (!pay || !order || order.source === 'market' || (order.buyer_id !== userId && order.seller_id !== userId)) return { notFound: true as const }
  const role = order.buyer_id === userId ? 'buyer' : 'seller'
  const a = amountsOf(order)
  let address: Address | null = null
  if (role === 'seller' && !order.hand_delivery) {
    const { data } = await admin.from('market_orders').select('shipping_address').eq('id', order.id).maybeSingle()
    address = addressOf(data?.shipping_address)
  }
  const payBox: PayBoxData | null = role === 'buyer' && order.status === 'en_attente_paiement'
    ? await payBoxData(admin, { source: 'order', orderId: order.id }, userId)
    : null
  return {
    props: {
      id: order.id, role, title: order.title ?? 'Tiroir', status: order.status, handDelivery: order.hand_delivery,
      priceCents: a.priceCents, shippingCents: a.shippingCents, totalCents: a.buyerTotalCents,
      feeCents: a.sellerFeeHtCents + a.sellerFeeVatCents, netCents: a.sellerNetCents, payBy: order.pay_by,
      address, payBox, releaseDays: pay.cfg.releaseDays,
      testMode: pay.env.mode === 'test', justPaid: ctx.query.paye === '1',
      invoices: (await invoicesOfOrder(admin, order.id, userId).catch(() => [])).map(i => ({ id: i.id, kind: i.kind, number: i.number })),
    } satisfies Props,
  }
}

export default function OrderPage(p: Props) {
  const { t: { sales: t }, locale } = useCopy()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const eur = (cents: number) => (cents / 100).toLocaleString(intlLocale(locale), { style: 'currency', currency: 'EUR', maximumFractionDigits: cents % 100 ? 2 : 0 })
  const date = (iso: string) => new Date(iso).toLocaleString(intlLocale(locale), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
  const status = (p.role === 'buyer' ? t.order.statusBuyer : t.order.statusSeller) as Record<string, string>

  // Retour de Stripe : le webhook enregistre le paiement en quelques secondes.
  // Dix essais au plus (30 s), puis la page reste telle quelle.
  const tries = useRef(0)
  useEffect(() => {
    if (!p.justPaid || p.status !== 'en_attente_paiement' || tries.current >= 10) return
    const timer = setTimeout(() => { tries.current += 1; void router.replace(router.asPath) }, 3000)
    return () => clearTimeout(timer)
  }, [p.justPaid, p.status, router])

  const [reporting, setReporting] = useState(false)
  const [reason, setReason] = useState<'not_received' | 'not_as_described' | ''>('')
  const [text, setText] = useState('')

  async function act(action: 'handed' | 'received' | 'refund' | 'dispute') {
    if (action === 'received' && !window.confirm(t.order.receivedConfirm)) return
    if (action === 'refund' && !window.confirm(t.order.refundConfirm)) return
    setBusy(true); setError(null)
    const payload = action === 'dispute' ? { action, reason, body: text } : { action }
    const res = await fetch(`/api/sales/orders/${p.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }).catch(() => null)
    if (res?.ok) { setReporting(false); void router.replace(router.asPath); setBusy(false); return }
    const code = res ? ((await res.json().catch(() => ({}))) as { error?: string }).error : undefined
    setError((code && (t.errors as Record<string, string>)[code]) || t.errors.generic); setBusy(false)
  }

  return (
    <>
      <Head>
        <title>{t.order.metaTitle}</title>
        <meta name="robots" content="noindex,nofollow" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <div className="root">
        <HeaderApp />
        <main className="main">
          <Link href="/ventes#commandes" legacyBehavior passHref><a className="back-link">{t.order.back}</a></Link>
          <p className="kicker">{p.role === 'buyer' ? t.order.title : t.order.titleSeller}</p>
          <h1>{p.title}</h1>
          <p className={`${pillClass(p.status)} order-pill`}>{status[p.status] ?? p.status}</p>

          {p.justPaid && p.status === 'en_attente_paiement' && <p className="notice notice-info" role="status" aria-busy="true">{t.order.thanks}</p>}

          <div className="card">
            <dl>
              <div><dt>{t.order.price}</dt><dd>{eur(p.priceCents)}</dd></div>
              {p.shippingCents > 0 && <div><dt>{t.order.shipping}</dt><dd>{eur(p.shippingCents)}</dd></div>}
              {p.role === 'buyer' && <div className="strong"><dt>{t.order.total}</dt><dd>{eur(p.totalCents)}</dd></div>}
            </dl>
            <p className="muted">{p.handDelivery ? t.order.hand : t.order.post}</p>
            {p.role === 'seller' && (
              <p className="breakdown">{fill(t.order.breakdown, {
                price: eur(p.priceCents + p.shippingCents), rate: `${(MARKETPLACE_FEE_RATE * 100).toLocaleString(intlLocale(locale))} %`,
                fee: eur(p.feeCents), net: eur(p.netCents),
              })}</p>
            )}
          </div>

          {p.invoices.length > 0 && (
            <div className="card invoices">
              <p className="label">{t.order.invoices.title}</p>
              <ul>
                {p.invoices.map(i => (
                  <li key={i.id}>
                    <a href={`/api/sales/invoices/${i.id}/facture.pdf`} target="_blank" rel="noreferrer">
                      📄 {fill(i.kind === 'avoir' ? t.order.invoices.credit : t.order.invoices.download, { number: i.number })}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {p.role === 'seller' && p.address && (
            <div className="card">
              <p className="label">{t.order.address}</p>
              <address>{p.address.name && <>{p.address.name}<br /></>}{p.address.lines.map(l => <span key={l}>{l}<br /></span>)}</address>
            </div>
          )}

          {p.status === 'expire' && <p className="note">{t.order.expiredText}</p>}
          {p.role === 'seller' && p.status === 'en_attente_paiement' && <p className="note">{fill(t.order.waitingBuyer, { date: date(p.payBy) })}</p>}
          {p.role === 'buyer' && p.payBox && p.status === 'en_attente_paiement' && <PayBox data={p.payBox} loginHref={null} />}
          {p.role === 'buyer' && ['paye', 'expedie'].includes(p.status) && <p className="note">{t.order.heldBuyer}</p>}
          {p.role === 'seller' && ['paye', 'expedie', 'recu'].includes(p.status) && <p className="note">{fill(t.order.heldSeller, { days: p.releaseDays })}</p>}
          {p.status === 'litige' && <p className="note">{p.role === 'buyer' ? t.order.disputeBuyer : t.order.disputeSeller}</p>}
          {p.status === 'rembourse' && <p className="note">{p.role === 'buyer' ? t.order.refundedBuyer : t.order.refundedSeller}</p>}

          {reporting && (
            <form className="card report" onSubmit={e => { e.preventDefault(); void act('dispute') }}>
              <fieldset>
                <legend className="label">{t.order.reportReason}</legend>
                {(['not_received', 'not_as_described'] as const).map(r => (
                  <label key={r} className="radio">
                    <input type="radio" name="reason" value={r} checked={reason === r} onChange={() => setReason(r)} />
                    {r === 'not_received' ? t.order.reasonNotReceived : t.order.reasonNotAsDescribed}
                  </label>
                ))}
              </fieldset>
              <textarea value={text} onChange={e => setText(e.target.value)} maxLength={4000} rows={5} placeholder={t.order.reportPlaceholder} aria-label={t.order.reportPlaceholder} />
              <div className="actions">
                <button type="submit" className="primary-btn" disabled={busy || !reason || !text.trim()}>{t.order.reportSend}</button>
                <button type="button" className="text-btn" disabled={busy} onClick={() => setReporting(false)}>{t.order.reportCancel}</button>
              </div>
            </form>
          )}

          {error && <p className="notice notice-error" role="alert">{error}</p>}
          <div className="actions">
            {p.role === 'seller' && p.status === 'paye' && (
              <button type="button" className="primary-btn" disabled={busy} onClick={() => act('handed')}>{p.handDelivery ? t.order.handed : t.order.shipped}</button>
            )}
            {p.role === 'buyer' && ['paye', 'expedie'].includes(p.status) && (
              <button type="button" className="primary-btn" disabled={busy} onClick={() => act('received')}>{t.order.received}</button>
            )}
            {p.role === 'buyer' && ['paye', 'expedie'].includes(p.status) && !reporting && (
              <button type="button" className="ghost-btn" disabled={busy} onClick={() => setReporting(true)}>{t.order.report}</button>
            )}
            {p.role === 'seller' && ['paye', 'expedie', 'litige'].includes(p.status) && (
              <button type="button" className="danger-btn" disabled={busy} onClick={() => act('refund')}>{t.order.refund}</button>
            )}
            <Link href="/messages" legacyBehavior passHref><a className="ghost-btn">{t.order.messages}</a></Link>
          </div>
          {p.role === 'seller' && (
            // Information fiscale à chaque transaction (CGI art. 242 bis).
            <p className="muted">{t.order.taxNote} <Link href="/conditions-ventes" legacyBehavior passHref><a>{t.termsLink}</a></Link>.</p>
          )}
          {p.testMode && <p className="muted">{t.order.testMode}</p>}
        </main>
        <FooterTiroirWeb />
      </div>
      <style jsx>{`
        * { box-sizing: border-box; }
        .root { min-height: 100vh; background: var(--beige-2); font-family: var(--font-body); color: var(--ink); display: flex; flex-direction: column; }
        .main { flex: 1; width: 100%; max-width: 640px; margin: 0 auto; padding: 40px 16px 64px; }
        .kicker { margin: 0 0 4px; font-size: 13px; font-weight: 700; color: var(--muted); text-transform: uppercase; letter-spacing: .04em; }
        h1 { font-size: var(--text-xxl); font-weight: 800; letter-spacing: -0.4px; line-height: 1.2; margin: 0 0 10px; overflow-wrap: anywhere; }
        .order-pill { margin: 0 0 18px; }
        .card { background: var(--white); border: 1px solid var(--border-light); border-radius: var(--radius); padding: 16px 18px; margin-bottom: 14px; }
        .invoices ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
        .invoices a { display: inline-flex; align-items: center; min-height: 44px; font-weight: 600; }
        dl { margin: 0; }
        dl div { display: flex; justify-content: space-between; gap: 12px; padding: 4px 0; font-size: 15px; font-variant-numeric: tabular-nums; }
        dt { color: var(--muted); }
        dd { margin: 0; font-weight: 600; }
        .strong dt, .strong dd { color: var(--ink); font-weight: 800; }
        .muted { margin: 8px 0 0; font-size: 13px; color: var(--muted); }
        .breakdown { margin: 10px 0 0; font-weight: 700; font-size: 14px; font-variant-numeric: tabular-nums; }
        .label { margin: 0 0 6px; font-weight: 700; font-size: 14px; }
        address { font-style: normal; font-size: 15px; line-height: 1.5; }
        .note { margin: 0 0 14px; font-size: 14px; line-height: 1.5; color: var(--muted); }
        .actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 8px; }
        .report fieldset { border: 0; padding: 0; margin: 0 0 10px; }
        .radio { display: flex; align-items: center; gap: 8px; min-height: 44px; font-size: 15px; cursor: pointer; }
        textarea { width: 100%; padding: 10px 12px; border: 1.5px solid var(--border); border-radius: 10px; font: inherit; font-size: 15px; resize: vertical; }
        textarea:focus-visible { outline: 2px solid var(--ink); outline-offset: 1px; }
      `}</style>
    </>
  )
}
