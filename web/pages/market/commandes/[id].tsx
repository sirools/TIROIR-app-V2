// pages/market/commandes/[id].tsx — une commande du Market, pour son
// acheteur (payer, confirmer la réception, signaler un problème) ou son
// vendeur (adresse de livraison, déclarer l'expédition). Montants détaillés
// côté de chacun : l'acheteur ne voit pas la commission du vendeur, ni
// l'inverse.
import type { GetServerSidePropsContext } from 'next'
import Link from 'next/link'
import { useRouter } from 'next/router'
import { useState, type FormEvent } from 'react'
import MarketShell, { postJson, uploadPhoto, useMarket } from '../../../components/market/MarketShell'
import { requireMarketPage } from '../../../lib/market/access'
import { CARRIER_MAX, DISPUTE_MAX, TRACKING_MAX, isUuid } from '../../../lib/market/rules'
import { loadOrderView, type OrderView } from '../../../lib/market/server'
import { fill } from '../../../locales'

type Props = { order: OrderView; testMode: boolean; justPaid: boolean }

export async function getServerSideProps(ctx: GetServerSidePropsContext) {
  const g = await requireMarketPage(ctx)
  if (!g.ok) return g.result
  const { admin, user, env } = g.m
  if (!isUuid(ctx.query.id)) return { notFound: true as const }
  const order = await loadOrderView(admin, ctx.query.id, user.id)
  if (!order) return { notFound: true as const }
  return { props: { order, testMode: env.mode === 'test', justPaid: ctx.query.paiement === 'ok' } }
}

const ADDRESS_ORDER = ['name', 'line1', 'line2', 'postal_code', 'city', 'state', 'country']

export default function OrderPage({ order: o, testMode, justPaid }: Props) {
  const router = useRouter()
  const { t, locale, money, date } = useMarket()
  const to = t.orders
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [carrier, setCarrier] = useState('')
  const [tracking, setTracking] = useState('')
  const [label, setLabel] = useState<File | null>(null)
  const [disputeOpen, setDisputeOpen] = useState(false)
  const [reason, setReason] = useState<'' | 'not_received' | 'not_as_described'>('')
  const [body, setBody] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const isBuyer = o.role === 'buyer'
  const can = (a: string) => o.actions.includes(a)
  const errorText = (key?: string) => (to.errors as Record<string, string>)[key ?? 'generic'] ?? to.errors.generic
  const reload = () => router.replace(router.asPath.split('?')[0], undefined, { scroll: false })

  async function act(payload: Record<string, unknown>) {
    setBusy(true); setError(null)
    const r = await postJson<{ url?: string }>(`/api/market/orders/${o.id}`, payload)
    if (r.ok && r.data.url) { window.location.href = r.data.url; return }
    if (r.ok) await reload()
    else setError(errorText(r.data.error))
    setBusy(false)
  }

  async function ship(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true); setError(null)
    let path: string | null = null
    if (label) {
      path = await uploadPhoto(o.id, 'label', label)
      if (!path) { setError(to.errors.upload); setBusy(false); return }
    }
    setBusy(false)
    await act({ action: 'ship', carrier, tracking, label: path })
  }

  async function dispute(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    if (!reason) { setError(to.errors.reason); return }
    if (!body.trim() || body.length > DISPUTE_MAX) { setError(to.errors.body); return }
    setBusy(true); setError(null)
    const paths: string[] = []
    for (const f of files.slice(0, 8)) {
      const p = await uploadPhoto(o.id, 'dispute', f)
      if (!p) { setError(to.errors.upload); setBusy(false); return }
      paths.push(p)
    }
    setBusy(false)
    await act({ action: 'dispute', reason, body, photos: paths })
  }

  const a = o.amounts
  const address = o.address ? ADDRESS_ORDER.filter(k => o.address?.[k]).map(k => o.address![k]) : null

  return (
    <MarketShell title={o.title} testMode={testMode}>
      <p className="mk-meta"><Link href={`/market/${o.listingId}`}>{o.title}</Link></p>
      <h1 className="mk-title">{o.title}</h1>
      <p><span className="mk-badge">{t.orderStatus[o.status]}</span> <span className="mk-meta">{fill(isBuyer ? to.seller : to.buyer, { name: o.counterpart })}</span></p>

      {justPaid && o.status === 'en_attente_paiement' && <p className="mk-ok" role="status">{to.paymentProcessing}</p>}
      {error && <p className="mk-alert" role="alert">{error}</p>}

      <div className="mk-card">
        {/* Où en est la commande, et ce qu'il reste à faire. */}
        {o.status === 'en_attente_paiement' && isBuyer && <p>{fill(to.payBy, { date: date(o.payBy) })}</p>}
        {o.status === 'paye' && isBuyer && o.shipBy && <p>{fill(to.paidThanks, { date: date(o.shipBy) })}</p>}
        {['paye', 'expedie'].includes(o.status) && isBuyer && <p className="mk-hint">{to.held}</p>}
        {o.status === 'paye' && !isBuyer && o.shipBy && <p>{fill(to.shipBy, { date: date(o.shipBy) })}</p>}
        {o.status === 'expedie' && o.releaseAt && <p>{fill(to.releaseAuto, { date: date(o.releaseAt) })}</p>}
        {o.releasedAt && <p>{fill(to.released, { date: date(o.releasedAt) })}</p>}
        {o.refundedAt && <p>{fill(to.refunded, { date: date(o.refundedAt) })}</p>}

        {o.shipment && (
          <p className="mk-meta">
            {fill(to.tracking, { carrier: o.shipment.carrier === 'main_propre' ? to.ship.hand : o.shipment.carrier, number: o.shipment.tracking ?? '' })}
            {o.shipment.trackingUrl && <> · <a href={o.shipment.trackingUrl} target="_blank" rel="noopener noreferrer">{to.trackingLink}</a></>}
            {o.shipment.labelUrl && <> · <a href={o.shipment.labelUrl} target="_blank" rel="noopener noreferrer">{to.label}</a></>}
          </p>
        )}

        {can('pay') && (
          <button type="button" className="mk-primary" disabled={busy} onClick={() => act({ action: 'pay', locale })} style={{ marginTop: 12 }}>
            {fill(to.pay, { total: money(a.buyerTotalCents) })}
          </button>
        )}
        {can('received') && (
          <button type="button" className="mk-primary" disabled={busy} style={{ marginTop: 12 }}
            onClick={() => { if (window.confirm(to.receivedConfirm)) act({ action: 'received' }) }}>
            {to.received}
          </button>
        )}
      </div>

      {address && (
        <div className="mk-card">
          <h2 className="mk-h2" style={{ marginTop: 0 }}>{to.address}</h2>
          <p style={{ margin: 0, whiteSpace: 'pre-line' }}>{address.join('\n')}</p>
        </div>
      )}

      {can('ship') && (
        <form className="mk-card" onSubmit={ship} noValidate>
          <h2 className="mk-h2" style={{ marginTop: 0 }}>{to.ship.title}</h2>
          {o.handDelivery ? (
            <button type="submit" className="mk-primary" disabled={busy}>{to.ship.hand}</button>
          ) : (
            <>
              <div className="mk-field">
                <label htmlFor="mk-carrier">{to.ship.carrier}</label>
                <input id="mk-carrier" type="text" maxLength={CARRIER_MAX} value={carrier} onChange={e => setCarrier(e.target.value)} />
              </div>
              <div className="mk-field">
                <label htmlFor="mk-tracking">{to.ship.tracking}</label>
                <input id="mk-tracking" type="text" maxLength={TRACKING_MAX} value={tracking} onChange={e => setTracking(e.target.value)} />
              </div>
              <div className="mk-field">
                <label htmlFor="mk-label">{to.ship.label}</label>
                <input id="mk-label" type="file" accept="image/*" onChange={e => setLabel(e.target.files?.[0] ?? null)} />
              </div>
              <button type="submit" className="mk-primary" disabled={busy}>{to.ship.submit}</button>
            </>
          )}
        </form>
      )}

      {o.dispute && (
        <div className="mk-card">
          <p>{o.dispute.decision === 'release' ? to.dispute.decided_release : o.dispute.decision === 'refund' ? to.dispute.decided_refund : fill(to.dispute.opened, { date: date(o.dispute.openedAt) })}</p>
          <p className="mk-meta">{(to.dispute as Record<string, string>)[o.dispute.reason] ?? o.dispute.reason}</p>
          <p style={{ whiteSpace: 'pre-wrap' }}>{o.dispute.body}</p>
          {o.dispute.photos.length > 0 && <div className="mk-photos">{o.dispute.photos.map(src => <a key={src} href={src} target="_blank" rel="noopener noreferrer"><img src={src} alt="" /></a>)}</div>}
        </div>
      )}

      {can('dispute') && !o.dispute && (
        disputeOpen ? (
          <form className="mk-card" onSubmit={dispute} noValidate>
            <h2 className="mk-h2" style={{ marginTop: 0 }}>{to.dispute.open}</h2>
            <fieldset className="mk-field">
              <legend>{to.dispute.reason}</legend>
              <label className="mk-check"><input type="radio" name="reason" checked={reason === 'not_received'} onChange={() => setReason('not_received')} /> {to.dispute.not_received}</label>
              <label className="mk-check"><input type="radio" name="reason" checked={reason === 'not_as_described'} onChange={() => setReason('not_as_described')} /> {to.dispute.not_as_described}</label>
            </fieldset>
            <div className="mk-field">
              <label htmlFor="mk-dbody">{to.dispute.body}</label>
              <textarea id="mk-dbody" maxLength={DISPUTE_MAX} value={body} onChange={e => setBody(e.target.value)} />
            </div>
            <div className="mk-field">
              <label htmlFor="mk-dphotos">{to.dispute.photos}</label>
              <input id="mk-dphotos" type="file" accept="image/*" multiple onChange={e => setFiles(Array.from(e.target.files ?? []).slice(0, 8))} />
            </div>
            <button type="submit" className="mk-primary" disabled={busy}>{to.dispute.submit}</button>
          </form>
        ) : (
          <p><button type="button" className="mk-ghost" onClick={() => setDisputeOpen(true)}>{to.dispute.open}</button></p>
        )
      )}

      <div className="mk-card">
        <table className="mk-table">
          <tbody>
            <tr><td>{to.amounts.price}</td><td>{money(a.priceCents)}</td></tr>
            <tr><td>{to.amounts.shipping}</td><td>{money(a.shippingCents)}</td></tr>
            {isBuyer ? (
              <>
                <tr><td>{to.amounts.buyerFee}</td><td>{money(a.buyerFeeHtCents + a.buyerFeeVatCents)}</td></tr>
                <tr className="mk-total"><td>{to.amounts.total}</td><td>{money(a.buyerTotalCents)}</td></tr>
              </>
            ) : (
              <>
                <tr><td>{to.amounts.sellerFee}</td><td>− {money(a.sellerFeeHtCents + a.sellerFeeVatCents)}</td></tr>
                <tr className="mk-total"><td>{to.amounts.net}</td><td>{money(a.sellerNetCents)}</td></tr>
              </>
            )}
          </tbody>
        </table>
        {o.invoice?.url && <p className="mk-hint"><a href={o.invoice.url} target="_blank" rel="noopener noreferrer">{to.invoice}{o.invoice.number ? ` ${o.invoice.number}` : ''}</a></p>}
      </div>
    </MarketShell>
  )
}
