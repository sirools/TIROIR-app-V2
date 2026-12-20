// pages/ventes/[token].tsx — la salle d'une vente privée. Le lien suffit
// pour la voir (avec son mot de passe s'il en a un) ; il faut un compte
// Tiroir pour enchérir. Le vendeur y retrouve ses outils : le lien à
// envoyer, son prix de réserve, « Retirer » et « Marquer Remis ».
//
// Rien de ce qu'on écrit au vendeur n'apparaît sur cette page : « Contacter
// le vendeur », près du prix, ouvre une conversation PRIVÉE, avec ou sans
// compte (components/messaging/ContactSeller), lue dans /messages. L'ancien
// fil public sous la vente a été retiré.
//
// Sans paiement : à la fin, Tiroir affiche le meilleur enchérisseur,
// vendeur et acheteur s'arrangent. Ce que voit un invité est composé par
// lib/auctionServer.ts : ni emplacement, ni notes, ni prix de réserve.
import { sellerIsPro } from '../../lib/proSalesServer'
import ProSaleNotice from '../../components/sales/ProSaleNotice'
import type { GetServerSidePropsContext } from 'next'
import Head from 'next/head'
import Link from 'next/link'
import { useRouter } from 'next/router'
import { useEffect, useState, type FormEvent } from 'react'
import HeaderApp from '../../components/layout/HeaderApp'
import HeaderTiroirWeb from '../../components/layout/HeaderTiroirWeb'
import FooterTiroirWeb from '../../components/layout/FooterTiroirWeb'
import ContactSeller from '../../components/messaging/ContactSeller'
import { adminSupabase, serverSupabase } from '../../lib/supabase'
import { hasSignedCookie } from '../../lib/shareCookieSignature'
import { auctionsEnabled, timeLeft } from '../../lib/auction'
import { auctionCookieKey, loadAuctionByToken, loadAuctionView, type AuctionView, type Person } from '../../lib/auctionServer'
import { messagingNames, messagingReady, originOf, pseudoOf } from '../../lib/messagingServer'
import { closeAuction } from '../../lib/auctionClose'
import { COPIES, fill, intlLocale, useCopy } from '../../locales'
import { asLocale, localePrefix } from '../../lib/localeRouting'
import { auctionImagePath, oneLineDescription, siteOrigin, type LinkPreview } from '../../lib/linkPreview'
import PreviewTags from '../../components/share/PreviewTags'
import PayBox from '../../components/sales/PayBox'
import ShareOut from '../../components/share/ShareOut'
import PhotoEditor from '../../components/photos/PhotoEditor'
import TorixAdvice from '../../components/sales/TorixAdvice'
import { loadAdvice, type AdviceView } from '../../lib/saleAdviceServer'
import { payBoxData, type PayBoxData } from '../../lib/market/sales'
import { pillClass } from '../../components/sales/statusPill'

type Props = {
  /** Gagnant (ou membre suivant) : payer en ligne, si le vendeur le reçoit. */
  payBox: PayBoxData | null
  advice?: AdviceView | null
  token: string; view: AuctionView | null; gated: boolean; loggedIn: boolean; canContact: boolean
  /** Pseudo du vendeur dans la messagerie (à défaut, son prénom). */
  sellerPseudo: string
  /** Le visiteur connecté n'a pas encore de pseudo. */
  needsPseudo: boolean
  /** Balises d'aperçu (Facebook, messageries). */
  preview?: LinkPreview
  /** Vendeur professionnel : vente sur facture, entre professionnels (lib/proSales.ts). */
  proSale?: boolean
}

export async function getServerSideProps(ctx: GetServerSidePropsContext) {
  ctx.res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  if (!auctionsEnabled()) return { notFound: true as const }
  const token = String(ctx.params?.token ?? '').trim()
  const admin = adminSupabase()
  const auction = await loadAuctionByToken(admin, token)
  if (!auction) return { notFound: true as const }
  // Première visite après la fin : la vente est close ici si le cron n'est pas encore passé (une seule fois).
  if (!auction.cancelled_at && new Date(auction.ends_at).getTime() <= Date.now()) {
    await closeAuction(admin, auction, originOf(ctx.req)).catch(e => console.error('[enchères] clôture à la visite', e))
  }

  let viewerId: string | null = null
  try {
    const { data } = await serverSupabase(ctx).auth.getUser()
    viewerId = data.user?.id ?? null
  } catch {
    viewerId = null
  }

  const locale = asLocale(ctx.locale)
  const origin = siteOrigin(ctx.req.headers.host)
  const url = `${origin}${localePrefix(locale)}/ventes/${encodeURIComponent(token)}`
  const ta = COPIES[locale].inventory.auction

  // Lien protégé : rien de la vente n'est chargé avant le mot de passe (le vendeur en est dispensé).
  // L'aperçu d'un lien protégé ne montre ni photo ni prix.
  const cookieKey = auctionCookieKey(token)
  if (viewerId !== auction.user_id && auction.password_hash && !hasSignedCookie(cookieKey, ctx.req, auction.password_hash)) {
    const preview: LinkPreview = { url, image: null, description: ta.ogProtected }
    return { props: { token, view: null, gated: true, loggedIn: viewerId !== null, canContact: false, sellerPseudo: '', needsPseudo: false, preview, payBox: null } }
  }
  // Sans les tables de la messagerie en base, la vente s'affiche sans « Contacter le vendeur ».
  const [view, canContact] = await Promise.all([loadAuctionView(admin, auction, viewerId), messagingReady(admin)])
  let sellerPseudo = view.seller.firstName
  let needsPseudo = false
  if (canContact) {
    const [names, mine] = await Promise.all([
      messagingNames(admin, [auction.user_id]),
      viewerId && viewerId !== auction.user_id ? pseudoOf(admin, viewerId) : Promise.resolve('—'),
    ])
    sellerPseudo = names.get(auction.user_id) || sellerPseudo
    needsPseudo = !mine
  }
  // Enchère en cours : prix, nombre d'offres, fin, offre minimale. Jamais le prix de réserve.
  const money = (n: number) => n.toLocaleString(intlLocale(locale), { style: 'currency', currency: view.currency, maximumFractionDigits: n % 1 ? 2 : 0 })
  const top = view.bids.reduce((m, b) => Math.max(m, b.amount), 0)
  const end = new Date(view.endsAt).toLocaleString(intlLocale(locale), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })
  const proSale = await sellerIsPro(admin, auction.user_id)
  const description = view.state === 'open'
    ? fill(ta.ogOpen, {
      price: money(top || view.startPrice),
      bids: view.bids.length ? fill(view.bids.length === 1 ? ta.bidsOne : ta.bidsOther, { n: view.bids.length }) : ta.noBid,
      end, min: money(view.nextBid),
    })
    : proSale ? ta.ogClosedPro : ta.ogClosed
  const preview: LinkPreview = {
    url,
    image: auction.password_hash ? null : `${origin}${auctionImagePath(token)}`,
    description: oneLineDescription(description),
  }
  const payBox = viewerId && viewerId !== auction.user_id && view.state === 'won' ? await payBoxData(admin, { source: 'auction', token }, viewerId) : null
  // Conseils de Torix : sur le premier lot (une vente d'un seul objet, le plus souvent).
  const firstLot = auction.object_ids[0]
  const advice = firstLot ? await loadAdvice(admin, firstLot, viewerId === auction.user_id).catch(() => null) : null
  return { props: { token, view, gated: false, loggedIn: viewerId !== null, canContact, sellerPseudo, needsPseudo, preview, payBox, advice, proSale } }
}

function Avatar({ who }: { who: Person }) {
  return who.avatarUrl
    ? <img src={who.avatarUrl} alt="" width={28} height={28} style={{ borderRadius: 999, objectFit: 'cover', flexShrink: 0 }} />
    : (
      <span aria-hidden="true" style={{ width: 28, height: 28, borderRadius: 999, background: 'var(--beige)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, flexShrink: 0 }}>
        {(who.firstName || '?').charAt(0).toUpperCase()}
      </span>
    )
}

export default function AuctionPage({ token, view, gated, loggedIn, canContact, sellerPseudo, needsPseudo, preview, payBox, advice = null, proSale = false }: Props) {
  const router = useRouter()
  const { t: { inventory: { auction: t }, auctions: ta, share, layout, messages: { contact: tm }, photos: tp }, locale } = useCopy()
  const [password, setPassword] = useState('')
  const [passwordWrong, setPasswordWrong] = useState(false)
  const [amount, setAmount] = useState('')
  const [bidError, setBidError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [manageFailed, setManageFailed] = useState(false)
  const [hammerChanged, setHammerChanged] = useState(false)
  const [photo, setPhoto] = useState(0)
  const [now, setNow] = useState<number | null>(null)

  const refresh = () => router.replace(router.asPath, undefined, { scroll: false })
  const open = view?.state === 'open'

  // L'heure tourne côté navigateur ; tant que la vente est ouverte et l'onglet
  // visible, les offres des autres arrivent toutes les vingt secondes.
  useEffect(() => {
    setNow(Date.now())
    if (!open) return
    const tick = setInterval(() => setNow(Date.now()), 30_000)
    const poll = setInterval(() => { if (document.visibilityState === 'visible') void refresh() }, 20_000)
    return () => { clearInterval(tick); clearInterval(poll) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  async function call(body: Record<string, unknown>) {
    const res = await fetch(`/api/auctions/${encodeURIComponent(token)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })
    const data = await res.json().catch(() => ({}))
    return { ok: res.ok, error: (data.error as string | undefined) ?? null }
  }

  async function unlock(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy('password')
    setPasswordWrong(false)
    const r = await call({ action: 'verify', password }).catch(() => ({ ok: false, error: null }))
    setBusy(null)
    if (r.ok) void refresh()
    else setPasswordWrong(true)
  }

  async function bid(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy('bid')
    setBidError(null)
    const r = await call({ action: 'bid', amount }).catch(() => ({ ok: false, error: null }))
    setBusy(null)
    if (r.ok) setAmount('')
    else setBidError((t.bidErrors as Record<string, string>)[r.error ?? ''] ?? t.bidErrors.generic)
    // Réussie ou dépassée : dans les deux cas l'état de la vente a bougé.
    void refresh()
  }

  // Adjuger maintenant au meilleur enchérisseur affiché ; si une enchère est arrivée entre-temps, on recharge.
  async function hammer(bidId: string, confirmText: string) {
    if (busy || !window.confirm(confirmText)) return
    setBusy('hammer')
    setManageFailed(false)
    setHammerChanged(false)
    const r = await call({ action: 'hammer', bidId }).catch(() => ({ ok: false, error: null }))
    setBusy(null)
    if (!r.ok && r.error === 'CHANGED') setHammerChanged(true)
    else if (!r.ok) setManageFailed(true)
    void refresh()
  }

  async function manage(action: 'cancel' | 'handed_over', confirmText: string) {
    if (busy || !window.confirm(confirmText)) return
    setBusy(action)
    setManageFailed(false)
    const r = await call({ action }).catch(() => ({ ok: false, error: null }))
    setBusy(null)
    if (r.ok) void refresh()
    else setManageFailed(true)
  }


  const Header = loggedIn ? HeaderApp : HeaderTiroirWeb
  const loginHref = `/login?next=${encodeURIComponent(`/ventes/${token}`)}`

  if (gated || !view) {
    return (
      <>
        <Head>
          <title>{`${t.passwordTitle} — Tiroir`}</title>
          <meta name="robots" content="noindex,nofollow" />
          <PreviewTags title={`${t.passwordTitle} — Tiroir`} preview={preview} imageAlt="" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
        </Head>
        <div className="root">
          <Header />
          <main className="gate">
            <form className="panel" onSubmit={unlock}>
              <h1>{t.passwordTitle}</h1>
              <p>{t.passwordPrompt}</p>
              <label htmlFor="auction-gate">{t.passwordField}</label>
              <input id="auction-gate" type="password" value={password} onChange={e => setPassword(e.target.value)} autoFocus />
              <div role="alert">{passwordWrong && <p className="notice notice-error">{t.passwordWrong}</p>}</div>
              <button type="submit" className="primary-btn block" disabled={busy !== null || !password}>{t.passwordSubmit}</button>
            </form>
          </main>
          <FooterTiroirWeb />
        </div>
        <style jsx>{`
          * { box-sizing: border-box; }
          .root { min-height: 100vh; background: var(--beige-2); font-family: var(--font-body); color: var(--ink); display: flex; flex-direction: column; }
          .gate { flex: 1; display: flex; align-items: flex-start; justify-content: center; padding: 64px 16px; }
          .panel { width: 100%; max-width: 400px; background: var(--white); border: 1px solid var(--border-light); border-radius: var(--radius); padding: 24px; }
          h1 { font-size: 22px; margin: 0 0 8px; }
          p { margin: 0 0 16px; font-size: 14px; color: var(--muted); line-height: 1.45; }
          label { display: block; font-size: 13px; font-weight: 700; margin-bottom: 6px; }
          input { width: 100%; min-height: 44px; padding: 0 12px; border-radius: 10px; border: 1.5px solid var(--border); font: inherit; font-size: 16px; margin-bottom: 14px; }
          input:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
        `}</style>
      </>
    )
  }

  const money = (n: number) => n.toLocaleString(intlLocale(locale), { style: 'currency', currency: view.currency, maximumFractionDigits: n % 1 ? 2 : 0 })
  const day = (iso: string) => new Date(iso).toLocaleDateString(intlLocale(locale), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
  const attrLabel = (key: string) => (share.attrs as Record<string, string>)[key] ?? key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, ' ')
  const left = now === null ? null : timeLeft(view.endsAt, now)
  // Le meilleur enchérisseur : le plus haut montant, le premier arrivé à égalité (comme topBid).
  const leader = view.bids.reduce<AuctionView['bids'][number] | null>(
    (best, b) => !best || b.amount > best.amount || (b.amount === best.amount && b.at < best.at) ? b : best, null)
  const leftText = left
    ? [left.days ? fill(t.days, { n: left.days }) : '', left.days || left.hours ? fill(t.hours, { n: left.hours }) : '', left.days ? '' : fill(t.minutes, { n: left.minutes })].filter(Boolean).join(' ')
    : ''
  const top = view.bids.length ? Math.max(...view.bids.map(b => b.amount)) : null
  const photos = view.lots.flatMap(l => l.photos.map(src => ({ src, title: l.title })))
  const current = photos[photo] ?? null
  const isSeller = view.viewer === 'seller'
  const leading = view.bids.find(b => b.amount === top)?.mine ?? false
  const iBid = view.bids.some(b => b.mine)

  return (
    <>
      <Head>
        <title>{fill(t.metaTitle, { title: view.title })}</title>
        <meta name="robots" content="noindex,nofollow" />
        <PreviewTags title={view.title} preview={preview} imageAlt={fill(share.meta.ogImageAlt, { title: view.title })} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <div className="root">
        <Header />
        <main className="main">
          {isSeller && <Link href="/ventes" legacyBehavior passHref><a className="back-link">{t.back}</a></Link>}
          <p className="kicker">{t.privateSale} · {fill(t.soldBy, { name: view.seller.firstName })}</p>
          {proSale && <ProSaleNotice />}
          <h1 className="page-title">{view.title}</h1>

          <div className="layout">
            <div className="left">
              <div className="photo">
                {current ? <img src={current.src} alt={fill(t.photoAlt, { n: photo + 1, title: current.title })} /> : <span aria-hidden="true">📦</span>}
              </div>
              {photos.length > 1 && (
                <div className="thumbs">
                  {photos.map((p, i) => (
                    <button key={i} type="button" className={i === photo ? 'on' : ''} aria-pressed={i === photo} aria-label={fill(t.photoAlt, { n: i + 1, title: p.title })} onClick={() => setPhoto(i)}>
                      <img src={p.src} alt="" loading="lazy" />
                    </button>
                  ))}
                </div>
              )}
              {isSeller && view.state !== 'cancelled' && (
                <div className="photo-tools">
                  {view.lots.map(lot => (
                    <PhotoEditor key={lot.id} objectId={lot.id} label={view.lots.length > 1 ? `${tp.edit} · ${lot.title}` : undefined} />
                  ))}
                </div>
              )}

              {view.lots.map(lot => (
                <div key={lot.id} className="block">
                  <h2>{lot.title}{lot.quantity > 1 ? ` ×${lot.quantity}` : ''}</h2>
                  {lot.description && <p className="text">{lot.description}</p>}
                  {Object.keys(lot.attributes).length > 0 && (
                    <dl className="attrs">
                      {Object.entries(lot.attributes).map(([k, v]) => <div key={k} className="row"><dt>{attrLabel(k)}</dt><dd>{v}</dd></div>)}
                    </dl>
                  )}
                </div>
              ))}
            </div>

            <div className="right">
              <div className="block price">
                <span className={`${pillClass(view.state)} state`}>{t.state[view.state]}</span>
                <p className="price-label">{top !== null ? t.currentPrice : t.startPrice}</p>
                <p className="amount">{money(top ?? view.startPrice)}</p>
                <p className="meta">
                  {view.bids.length === 0 ? t.noBid : fill(view.bids.length === 1 ? t.bidsOne : t.bidsOther, { n: view.bids.length })}
                  {open && leftText ? ` · ${fill(t.endsIn, { time: leftText })}` : ''}
                  {!open && view.state !== 'cancelled' ? ` · ${fill(t.endedOn, { date: day(view.endsAt) })}` : ''}
                </p>
                {view.hasReserve && view.bids.length > 0 && open && (
                  <p className={`reserve ${view.reserveMet ? 'met' : ''}`}>{view.reserveMet ? t.reserveMet : t.reserveNotMet}</p>
                )}
                {open && !isSeller && iBid && <p className={`standing ${leading ? 'lead' : ''}`}>{leading ? t.leading : t.outbid}</p>}

                {view.state === 'won' && view.winner && (
                  <div className="result">
                    <p>{view.winner.mine ? fill(t.youWon, { amount: money(view.winner.amount) }) : fill(t.wonBy, { name: view.winner.who.firstName, amount: money(view.winner.amount) })}</p>
                    {(view.winner.mine || isSeller) && <p className="hint">{t.wonHint}</p>}
                    {(view.winner.mine || isSeller) && <Link href="/messages" legacyBehavior passHref><a className="hint">{share.sale.openMessages}</a></Link>}
                    {payBox && <PayBox data={payBox} loginHref={null} />}
                  </div>
                )}
                {view.state === 'handed' && <p className="result">{t.handedText}</p>}
                {view.state === 'unsold' && <p className="result">{t.unsoldText}</p>}
                {view.state === 'cancelled' && <p className="result">{t.cancelledText}</p>}

                {open && <p className="hint">{ta.handInPerson}</p>}
                {open && view.viewer === 'guest' && (
                  <form onSubmit={bid} className="bid">
                    <label htmlFor="auction-bid">{t.yourBid}</label>
                    <div className="bid-row">
                      <div className="money">
                        <input
                          id="auction-bid" type="text" inputMode="decimal" value={amount}
                          placeholder={String(view.nextBid)} aria-describedby="auction-bid-min"
                          onChange={e => setAmount(e.target.value.replace(/[^\d.,\s]/g, ''))}
                        />
                        <span aria-hidden="true">{view.currency === 'EUR' ? '€' : view.currency}</span>
                      </div>
                      <button type="submit" className="primary-btn bid-btn" disabled={busy !== null || !amount.trim()} aria-busy={busy === 'bid'}>{busy === 'bid' ? t.bidding : t.bid}</button>
                    </div>
                    <p className="hint" id="auction-bid-min">{fill(t.minimum, { amount: money(view.nextBid) })}</p>
                    <div role="alert">{bidError && <p className="notice notice-error tool-notice">{bidError}</p>}</div>
                    {bidError === t.bidErrors.PRO_REQUIRED && <ProSaleNotice kind="buyer" />}
                  </form>
                )}
                {open && view.viewer === 'anonymous' && (
                  <div className="signin">
                    <Link href={loginHref} legacyBehavior passHref><a className="primary-btn block">{t.signInToBid}</a></Link>
                    <p className="hint">{t.signInHint} <Link href={`/inscription?next=${encodeURIComponent(`/ventes/${token}`)}`} legacyBehavior passHref><a>{t.createAccount}</a></Link></p>
                  </div>
                )}
                {canContact && !isSeller && view.state !== 'cancelled' && (
                  <ContactSeller token={token} sellerName={sellerPseudo} loggedIn={loggedIn} needsPseudo={loggedIn && needsPseudo} />
                )}
              </div>

              {isSeller && open && preview?.url && (
                <div className="block">
                  <ShareOut url={preview.url} title={view.title} />
                </div>
              )}
              {open && view.lots[0] && (isSeller || advice) && (
                <TorixAdvice
                  objectId={view.lots[0].id} role={isSeller ? 'seller' : 'buyer'} initial={advice}
                  title={view.title} price={money(view.bids.reduce((m, b) => Math.max(m, b.amount), 0) || view.startPrice)}
                  url={preview?.url ?? `/ventes/${token}`}
                />
              )}

              {isSeller && (
                <div className="block">
                  <h2>{t.sellerTools}</h2>
                  <p className="hint">{view.reservePrice !== null ? fill(t.reserveIs, { amount: money(view.reservePrice) }) : t.noReserve}</p>
                  <div className="tools">
                    {view.state === 'won' && view.winner && (
                      <button type="button" className="primary-btn" disabled={busy !== null} onClick={() => manage('handed_over', fill(t.markHandedConfirm, { name: view.winner?.who.firstName ?? '' }))}>
                        {t.markHanded}
                      </button>
                    )}
                    {open && leader && view.reserveMet && (
                      <button type="button" className="primary-btn" disabled={busy !== null}
                        onClick={() => hammer(leader.id, fill(t.hammerConfirm, { name: leader.who.firstName || '—', amount: money(leader.amount) }))}>
                        {fill(t.hammer, { name: leader.who.firstName || '—', amount: money(leader.amount) })}
                      </button>
                    )}
                    {open && view.bids.length === 0 && (
                      <button type="button" className="danger-btn" disabled={busy !== null} onClick={() => manage('cancel', t.withdrawConfirm)}>{t.withdraw}</button>
                    )}
                    {view.state === 'unsold' && (
                      <button type="button" className="danger-btn" disabled={busy !== null} onClick={() => manage('cancel', t.withdrawUnsold)}>{t.withdrawUnsold}</button>
                    )}
                  </div>
                  {open && leader && view.reserveMet && <p className="hint">{t.hammerHint}</p>}
                  <div role="alert">
                    {manageFailed && <p className="notice notice-error tool-notice">{t.manageFailed}</p>}
                    {hammerChanged && <p className="notice notice-error tool-notice">{t.hammerChanged}</p>}
                  </div>
                </div>
              )}

              {isSeller && canContact && (
                <div className="block">
                  <h2>{layout.navMessages}</h2>
                  <p className="hint">{tm.sellerHint}</p>
                  <div className="tools">
                    <Link href="/messages" legacyBehavior passHref><a className="ghost-btn compact">{tm.sellerLink}</a></Link>
                  </div>
                </div>
              )}

              {view.bids.length > 0 && (
                <div className="block">
                  <h2>{t.bidsTitle}</h2>
                  <ol className="bids">
                    {view.bids.map(b => (
                      <li key={b.id}>
                        <Avatar who={b.who} />
                        <span className="who">{b.who.firstName}{b.mine ? ` (${t.you})` : ''}</span>
                        <span className="when">{day(b.at)}</span>
                        <span className="bid-amount">{money(b.amount)}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}

            </div>
          </div>
        </main>
        <FooterTiroirWeb />
      </div>

      <style jsx>{`
        * { box-sizing: border-box; }
        .root { min-height: 100vh; background: var(--beige-2); font-family: var(--font-body); color: var(--ink); display: flex; flex-direction: column; }
        .main { flex: 1; width: 100%; max-width: 1120px; margin: 0 auto; padding: 32px 16px 64px; }
        .back-link { display: inline-block; font-size: 14px; color: var(--muted); text-decoration: none; font-weight: 600; margin-bottom: 16px; }
        .kicker { margin: 0 0 6px; font-size: 13px; font-weight: 600; color: var(--muted); }
        .page-title { font-size: 28px; font-weight: 800; letter-spacing: -0.5px; line-height: 1.2; margin: 0 0 24px; overflow-wrap: anywhere; }
        .layout { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 28px; align-items: start; }
        .photo { aspect-ratio: 4 / 3; background: var(--white); border: 1px solid var(--border-light); border-radius: var(--radius); overflow: hidden; display: flex; align-items: center; justify-content: center; font-size: 48px; margin-bottom: 10px; }
        .photo img { width: 100%; height: 100%; object-fit: contain; display: block; }
        .thumbs { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 4px; margin-bottom: 14px; }
        .thumbs button { flex: none; width: 64px; height: 64px; padding: 0; border: 2px solid transparent; border-radius: 10px; overflow: hidden; background: var(--beige); cursor: pointer; }
        .thumbs button.on { border-color: var(--orange); }
        .thumbs img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .photo-tools { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 14px; }
        .block { background: var(--white); border: 1px solid var(--border-light); border-radius: var(--radius); padding: 16px 18px; margin-bottom: 14px; }
        h2 { font-size: var(--text-md); font-weight: 700; margin: 0 0 10px; }
        .text { margin: 0; font-size: 15px; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; }
        .attrs { margin: 12px 0 0; display: grid; grid-template-columns: auto 1fr; gap: 6px 16px; font-size: 14px; }
        .row { display: contents; }
        dt { color: var(--muted); }
        dd { margin: 0; text-align: right; overflow-wrap: anywhere; }
        .state { margin-bottom: 12px; }
        .price-label { margin: 0; font-size: 13px; font-weight: 600; color: var(--muted); }
        .amount { margin: 2px 0 4px; font-size: 36px; font-weight: 800; letter-spacing: -0.5px; line-height: 1.1; font-variant-numeric: tabular-nums; }
        .meta { margin: 0; font-size: 14px; color: var(--muted); }
        .reserve { margin: 8px 0 0; font-size: 13px; font-weight: 600; color: var(--muted); }
        .reserve.met { color: var(--success); }
        .standing { margin: 8px 0 0; font-size: 14px; font-weight: 700; color: var(--orange-700); }
        .standing.lead { color: var(--success); }
        .result { margin: 14px 0 0; font-size: 15px; font-weight: 600; line-height: 1.45; }
        .result p { margin: 0; }
        .hint { margin: 6px 0 0; font-size: 13px; font-weight: 400; line-height: 1.45; color: var(--muted); }
        .hint a { color: var(--orange-700); font-weight: 600; }
        .bid, .signin { margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--border-light); }
        label { display: block; font-size: 13px; font-weight: 700; margin-bottom: 6px; }
        .bid-row { display: flex; gap: 10px; }
        .money { flex: 1; display: flex; align-items: center; gap: 8px; min-width: 0; }
        .money span { font-weight: 700; }
        input[type='text'], textarea { width: 100%; min-width: 0; min-height: 46px; padding: 10px 12px; border-radius: 10px; border: 1.5px solid var(--border); background: var(--white); color: var(--ink); font: inherit; font-size: 16px; }
        textarea { resize: vertical; line-height: 1.4; }
        .bid-btn { flex-shrink: 0; }
        .tools { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 12px; }
        .tool-notice { margin: 10px 0 0; }
        .bids { display: block; list-style: none; margin: 0; padding: 0; }
        .bids li { display: flex; align-items: center; gap: 10px; padding: 7px 0; font-size: 14px; }
        .bids li + li { border-top: 1px solid var(--border-light); }
        .who { font-weight: 600; margin: 0; font-size: 14px; }
        .when { font-size: 12px; font-weight: 400; color: var(--muted); }
        .bids .when { margin-left: auto; }
        .bid-amount { font-weight: 700; font-variant-numeric: tabular-nums; min-width: 72px; text-align: right; }
        .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
        input:focus-visible, textarea:focus-visible, .thumbs button:focus-visible, a:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
        @media (max-width: 820px) {
          .layout { grid-template-columns: minmax(0, 1fr); gap: 16px; }
          .page-title { font-size: 24px; margin-bottom: 16px; }
        }
      `}</style>
    </>
  )
}
