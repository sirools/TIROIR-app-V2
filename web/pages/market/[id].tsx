// pages/market/[id].tsx — une vente du Market. Visible des membres du
// Market (mode ouvert) ou des seuls invités (mode invitation : lien privé
// ?invitation=<jeton>, ou invitation par pseudo). Enchérir exige une carte
// enregistrée (SetupIntent) ; le total à payer en cas de victoire est
// affiché AVANT d'enchérir. Le compte à rebours suit l'heure du serveur ;
// la page se recharge régulièrement tant que la vente est ouverte.
import type { GetServerSidePropsContext } from 'next'
import Link from 'next/link'
import { useRouter } from 'next/router'
import { useEffect, useState, type FormEvent } from 'react'
import MarketShell, { postJson, useDuration, useMarket } from '../../components/market/MarketShell'
import { requireMarketPage } from '../../lib/market/access'
import { eurosToCents, orderAmounts } from '../../lib/market/fees'
import { isUuid } from '../../lib/market/rules'
import { loadListingView, paymentMethodReady, type ListingView } from '../../lib/market/server'
import { paymentMethodOfSetupSession } from '../../lib/market/stripe'
import { stripeClient } from '../../lib/stripe/api'
import { siteUrl } from '../../lib/stripeConfig'
import { fill } from '../../locales'

type Props = { view: ListingView; testMode: boolean; cardSaved: boolean; paymentHours: number }

export async function getServerSideProps(ctx: GetServerSidePropsContext) {
  const g = await requireMarketPage(ctx)
  if (!g.ok) return g.result
  const { admin, user, env, cfg } = g.m
  if (!isUuid(ctx.query.id)) return { notFound: true as const }
  // Retour du Checkout « carte » : la carte est notée tout de suite (le webhook le fait aussi).
  let cardSaved = false
  const sessionId = typeof ctx.query.session_id === 'string' && /^cs_[A-Za-z0-9_]+$/.test(ctx.query.session_id) ? ctx.query.session_id : null
  if (ctx.query.carte === 'ok' && sessionId) {
    try {
      const stripe = stripeClient(env)
      const session = await stripe('GET', `/v1/checkout/sessions/${sessionId}`)
      const meta = (session.metadata ?? {}) as Record<string, unknown>
      if (meta.kind === 'market_setup' && meta.user_id === user.id) {
        const pm = await paymentMethodOfSetupSession(stripe, session)
        if (pm && typeof session.customer === 'string') { await paymentMethodReady(admin, session.customer, pm); cardSaved = true }
      }
    } catch (e) { console.error('[market] retour carte', (e as Error).message) }
  }
  const invitation = typeof ctx.query.invitation === 'string' ? ctx.query.invitation : null
  const view = await loadListingView(admin, ctx.query.id, user.id, cfg, invitation, siteUrl())
  if (!view) return { notFound: true as const }
  return { props: { view, testMode: env.mode === 'test', cardSaved, paymentHours: cfg.paymentHours } }
}

export default function ListingPage({ view, testMode, cardSaved, paymentHours }: Props) {
  const router = useRouter()
  const { t, locale, money, date } = useMarket()
  const tl = t.listing
  const duration = useDuration()
  const [offset] = useState(() => Date.parse(view.serverNow) - Date.now())
  const [now, setNow] = useState(() => Date.now() + offset)
  const [photo, setPhoto] = useState(0)
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(cardSaved ? { ok: true, text: tl.cardSaved } : null)
  const [pseudo, setPseudo] = useState('')
  const [copied, setCopied] = useState(false)
  const open = view.status === 'live' && Date.parse(view.endsAt) > now
  const isSeller = view.viewer === 'seller'

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now() + offset), 1000)
    // Rafraîchit enchères et fin (anti-sniping) tant que la vente est ouverte.
    const refresh = view.status === 'live' ? setInterval(() => router.replace(router.asPath, undefined, { scroll: false }), 20_000) : null
    return () => { clearInterval(tick); if (refresh) clearInterval(refresh) }
  }, [offset, view.status, router])

  const top = view.bids[0] ? Math.max(...view.bids.map(b => b.amountCents)) : null
  const bidCents = eurosToCents(amount) ?? view.nextBidCents
  const ifWin = orderAmounts(Math.max(bidCents, view.nextBidCents), view.shippingCents, view.fees)

  async function bid(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true); setMessage(null)
    const r = await postJson(`/api/market/listings/${view.id}`, { action: 'bid', amount })
    if (r.ok) {
      setAmount(''); setMessage({ ok: true, text: tl.bidPlaced })
      await router.replace(router.asPath, undefined, { scroll: false })
    } else {
      const key = (r.data.error ?? 'generic') as keyof typeof tl.errors
      setMessage({ ok: false, text: fill(tl.errors[key] ?? tl.errors.generic, { min: money(view.nextBidCents) }) })
    }
    setBusy(false)
  }
  async function saveCard() {
    setBusy(true)
    const r = await postJson<{ url: string }>('/api/market/card', { listing: view.id, locale })
    if (r.ok && r.data.url) { window.location.href = r.data.url; return }
    setMessage({ ok: false, text: tl.errors.generic }); setBusy(false)
  }
  async function invite(e: FormEvent) {
    e.preventDefault()
    if (!pseudo.trim()) return
    const r = await postJson(`/api/market/listings/${view.id}`, { action: 'invite', pseudo })
    setMessage({ ok: r.ok, text: r.ok ? tl.invite.added : tl.invite.notFound })
    if (r.ok) { setPseudo(''); router.replace(router.asPath, undefined, { scroll: false }) }
  }
  async function cancel() {
    if (!window.confirm(tl.cancelConfirm)) return
    const r = await postJson(`/api/market/listings/${view.id}`, { action: 'cancel' })
    if (r.ok) router.replace(router.asPath)
    else setMessage({ ok: false, text: tl.errors.generic })
  }

  return (
    <MarketShell title={view.title} testMode={testMode} wide>
      <p className="mk-meta">{fill(tl.seller, { name: view.seller })}{view.mode === 'invite' ? ` · ${t.home.invitation}` : ''}</p>
      <h1 className="mk-title">{view.title}</h1>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 3fr) minmax(0, 2fr)', gap: 20 }} className="mk-layout">
        <div>
          {view.photos.length > 0 && (
            <div className="mk-card" style={{ padding: 12 }}>
              <img src={view.photos[photo]} alt="" style={{ width: '100%', borderRadius: 10, display: 'block' }} />
              {view.photos.length > 1 && (
                <div className="mk-photos" style={{ marginTop: 8 }}>
                  {view.photos.map((src, i) => (
                    <button key={i} type="button" onClick={() => setPhoto(i)} aria-pressed={i === photo} style={{ border: 0, padding: 0, background: 'none', cursor: 'pointer', opacity: i === photo ? 1 : 0.6 }}>
                      <img src={src} alt="" style={{ width: 64, height: 64 }} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {view.description && <div className="mk-card"><p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{view.description}</p></div>}
        </div>

        <div>
          <div className="mk-card">
            <span className="mk-badge">{t.status[view.status]}</span>
            <p className="mk-meta">{top !== null ? tl.currentBid : tl.startPrice}</p>
            <p className="mk-amount">{money(top ?? view.startCents)}</p>
            <p className="mk-meta">{view.handDelivery ? tl.handDelivery : fill(tl.shipping, { amount: money(view.shippingCents) })}</p>
            {view.hasReserve && <p className="mk-meta">{view.reserveMet ? tl.reserveMet : tl.reserveNotMet}</p>}
            {isSeller && view.reserveCents !== null && <p className="mk-meta">{fill(tl.yourReserve, { amount: money(view.reserveCents) })}</p>}
            <p className="mk-meta" style={{ marginTop: 8 }}>
              {open ? fill(tl.endsIn, { time: duration(Date.parse(view.endsAt) - now) }) : fill(tl.endsAt, { date: date(view.endsAt) })}
            </p>
            {view.endsAt !== view.originalEndsAt && <p className="mk-meta">{tl.extended}</p>}

            {message && <p className={message.ok ? 'mk-ok' : 'mk-alert'} role="status" style={{ marginTop: 12 }}>{message.text}</p>}

            {open && !isSeller && (view.paymentReady ? (
              <form onSubmit={bid} style={{ marginTop: 12 }}>
                <label htmlFor="mk-bid" className="mk-label">{tl.bidLabel}</label>
                <div className="mk-actions">
                  <input id="mk-bid" type="text" inputMode="decimal" placeholder={String(view.nextBidCents / 100).replace('.', ',')} value={amount} onChange={e => setAmount(e.target.value.replace(/[^\d.,\s]/g, ''))} style={{ flex: 1 }} />
                  <button type="submit" className="mk-primary" disabled={busy}>{tl.bid}</button>
                </div>
                <p className="mk-hint">{fill(tl.nextBid, { amount: money(view.nextBidCents) })}</p>
                <p className="mk-hint">{fill(tl.total, {
                  amount: money(ifWin.priceCents), total: money(ifWin.buyerTotalCents), shipping: money(ifWin.shippingCents),
                  fee: money(ifWin.buyerFeeHtCents + ifWin.buyerFeeVatCents),
                })}</p>
                <p className="mk-hint">{tl.antiSnipe}</p>
              </form>
            ) : (
              <div style={{ marginTop: 12 }}>
                <p className="mk-hint">{fill(tl.cardNeeded, { hours: paymentHours })}</p>
                <button type="button" className="mk-primary" disabled={busy} onClick={saveCard}>{tl.saveCard}</button>
              </div>
            ))}
            {open && isSeller && <p className="mk-hint">{tl.ownListing}</p>}
            {view.orderId && <p style={{ marginTop: 12 }}><Link href={`/market/commandes/${view.orderId}`} legacyBehavior passHref><a className="mk-primary">{tl.viewOrder}</a></Link></p>}
            {(view.canCancel || view.canRelist) && (
              <div className="mk-actions" style={{ marginTop: 12 }}>
                {view.canCancel && <button type="button" className="mk-ghost" onClick={cancel}>{tl.cancel}</button>}
                {view.canRelist && <Link href={`/market/nouvelle?relist=${view.id}`} legacyBehavior passHref><a className="mk-ghost">{tl.relist}</a></Link>}
              </div>
            )}
          </div>

          {isSeller && view.inviteUrl && view.status === 'live' && (
            <div className="mk-card">
              <h2 className="mk-h2" style={{ marginTop: 0 }}>{tl.invite.title}</h2>
              <p className="mk-label">{tl.invite.link}</p>
              <div className="mk-actions">
                <input type="text" readOnly value={view.inviteUrl} style={{ flex: 1 }} onFocus={e => e.currentTarget.select()} />
                <button type="button" className="mk-ghost" onClick={() => { navigator.clipboard?.writeText(view.inviteUrl ?? ''); setCopied(true) }}>{copied ? tl.invite.copied : tl.invite.copy}</button>
              </div>
              <form onSubmit={invite} style={{ marginTop: 12 }}>
                <label htmlFor="mk-pseudo" className="mk-label">{tl.invite.pseudo}</label>
                <div className="mk-actions">
                  <input id="mk-pseudo" type="text" value={pseudo} maxLength={60} onChange={e => setPseudo(e.target.value)} style={{ flex: 1 }} />
                  <button type="submit" className="mk-ghost">{tl.invite.add}</button>
                </div>
              </form>
              {view.invited.length > 0 && <p className="mk-hint">{fill(tl.invite.list, { names: view.invited.join(', ') })}</p>}
            </div>
          )}

          <div className="mk-card">
            <h2 className="mk-h2" style={{ marginTop: 0 }}>{tl.history}</h2>
            {view.bids.length === 0 ? <p className="mk-meta">{tl.noBids}</p> : (
              <table className="mk-table">
                <tbody>
                  {view.bids.map(b => (
                    <tr key={b.id}><td>{b.mine ? tl.you : b.who}</td><td className="mk-meta">{date(b.at)}</td><td>{money(b.amountCents)}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
      <style jsx>{`
        @media (max-width: 760px) { :global(.mk-layout) { grid-template-columns: 1fr !important; } }
      `}</style>
    </MarketShell>
  )
}
