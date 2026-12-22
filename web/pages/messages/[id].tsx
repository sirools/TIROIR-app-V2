// pages/messages/[id].tsx — une conversation privée : le rappel de la vente
// en tête (photo, titre, prix), le fil dans l'ordre, le champ de réponse.
//
// Qui peut l'ouvrir : un participant, et lui seul.
//   · un compte connecté qui a sa place dans le fil ;
//   · un invité, par le lien signé de son e-mail (?k=…, 7 jours, de
//     l'époque en cours) : le lien confirme son adresse, remet ses
//     messages en attente, puis reste dans un cookie propre à ce fil —
//     l'adresse de la page redevient nue.
// Chacun peut supprimer la conversation de sa messagerie ; un invité peut
// bloquer tous ses anciens liens et en recevoir un neuf.
// Pour tout autre visiteur, même avec l'adresse exacte : 404 s'il est
// connecté, écran « lien plus valable » sinon. Rien du fil n'est chargé.
//
// Les textes sont affichés comme du texte (React échappe) ; aucune adresse
// e-mail n'arrive dans la page.
import PayBox from '../../components/sales/PayBox'
import { payBoxData, type PayBoxData } from '../../lib/market/sales'
import type { GetServerSidePropsContext } from 'next'
import Head from 'next/head'
import Link from 'next/link'
import { useRouter } from 'next/router'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { serialize } from 'cookie'
import HeaderApp from '../../components/layout/HeaderApp'
import HeaderTiroirWeb from '../../components/layout/HeaderTiroirWeb'
import FooterTiroirWeb from '../../components/layout/FooterTiroirWeb'
import { adminSupabase, serverSupabase } from '../../lib/supabase'
import { asLocale, localePrefix } from '../../lib/localeRouting'
import { BODY_MAX, viewerParticipant } from '../../lib/messaging'
import { parseOffer } from '../../lib/saleSheet'
import { GUEST_LINK_TTL_MS, guestCookieName, readGuestToken } from '../../lib/messagingCrypto'
import { deliverPending, guestFromCookie, loadThread, loadThreadView, originOf, type ThreadView } from '../../lib/messagingServer'
import AttachListings from '../../components/messaging/AttachListings'
import ListingCards from '../../components/messaging/ListingCards'
import PartnerButton from '../../components/share/PartnerButton'
import { smsShareUrl, whatsappShareUrl } from '../../components/share/partners'
import { fill, intlLocale, useCopy } from '../../locales'

type Props = { view: ThreadView | null; loggedIn: boolean; justSent: boolean; loginHref: string; fromShare: boolean; origin: string; payBox: PayBoxData | null }

export async function getServerSideProps(ctx: GetServerSidePropsContext) {
  ctx.res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  ctx.res.setHeader('Cache-Control', 'private, no-store')
  // Le lien d'un invité ne doit pas partir vers un autre site dans l'en-tête Referer.
  ctx.res.setHeader('Referrer-Policy', 'no-referrer')
  const threadId = String(ctx.params?.id ?? '').trim()
  const prefix = localePrefix(asLocale(ctx.locale))
  const path = `/messages/${threadId}`
  const admin = adminSupabase()

  let userId: string | null = null
  try {
    const { data } = await serverSupabase(ctx).auth.getUser()
    userId = data.user?.id ?? null
  } catch {
    userId = null
  }

  // Arrivée par le lien d'un e-mail : confirmer, remettre, poser le cookie, nettoyer l'adresse.
  const key = typeof ctx.query.k === 'string' ? ctx.query.k : null
  if (key) {
    const pass = readGuestToken(threadId, key)
    const loaded = pass ? await loadThread(admin, threadId) : null
    const guest = loaded && viewerParticipant(loaded.participants, { userId: null, guest: pass })
    if (loaded && guest) {
      const delivered = await deliverPending(admin, originOf(ctx.req), loaded.thread, loaded.participants, guest)
      ctx.res.setHeader('Set-Cookie', serialize(guestCookieName(threadId), key, {
        // Pas de drapeau Secure sur la préprod du NAS, servie en http.
        httpOnly: true, sameSite: 'lax', secure: originOf(ctx.req).startsWith('https://'), path: '/', maxAge: Math.floor(GUEST_LINK_TTL_MS / 1000),
      }))
      return { redirect: { destination: `${prefix}${path}${delivered ? '?envoye=1' : ''}`, permanent: false } }
    }
  }

  const viewer = { userId, guest: guestFromCookie(ctx.req, threadId) }
  const view = viewer.userId || viewer.guest ? await loadThreadView(admin, threadId, viewer) : null
  // Connecté mais pas participant : le fil n'existe pas pour lui.
  if (!view && userId) return { notFound: true as const }
  // Offre acceptée : l'acheteur (avec un compte) peut payer en ligne si le vendeur le permet.
  const acceptedOffer = view?.role === 'buyer' && userId ? view.offers.find(o => o.status === 'accepted') : undefined
  const payBox = acceptedOffer ? await payBoxData(admin, { source: 'offer', offerId: acceptedOffer.id }, userId) : null
  return {
    props: {
      view, loggedIn: userId !== null, justSent: ctx.query.envoye === '1', payBox,
      loginHref: `/login?next=${encodeURIComponent(path)}`,
      // Lien partagé par SMS : la personne n'est pas connectée, son lien n'a pas « expiré ».
      fromShare: ctx.query.m === '1', origin: originOf(ctx.req),
    },
  }
}

export default function ThreadPage({ view, loggedIn, justSent, loginHref, fromShare, origin, payBox }: Props) {
  const router = useRouter()
  const { t: { messages: { thread: t, contact: tc, attach: ta } }, locale } = useCopy()
  const [body, setBody] = useState('')
  const [attached, setAttached] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reported, setReported] = useState(view?.reported ?? false)
  const [notice, setNotice] = useState<'cleared' | 'revoked' | null>(null)
  const [countering, setCountering] = useState(false)
  const [counterAmount, setCounterAmount] = useState('')
  const [answerWarning, setAnswerWarning] = useState(false)
  const end = useRef<HTMLDivElement>(null)
  const count = view?.messages.length ?? 0

  const refresh = () => router.replace(`/messages/${view?.id ?? ''}`, undefined, { scroll: false })

  // Pas de temps réel : le fil se relit toutes les quinze secondes, onglet visible.
  useEffect(() => {
    // Après « Supprimer » ou « Bloquer mes anciens liens », on ne relit plus : l'accès vient d'être retiré.
    if (!view || notice) return
    const poll = setInterval(() => { if (document.visibilityState === 'visible') void refresh() }, 15_000)
    return () => clearInterval(poll)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view?.id, notice])

  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }) }, [count])

  const Header = loggedIn ? HeaderApp : HeaderTiroirWeb

  if (!view) {
    return (
      <>
        <Head>
          <title>{`${fromShare ? t.nudgeGateTitle : t.expiredTitle} — Tiroir`}</title>
          <meta name="robots" content="noindex,nofollow" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
        </Head>
        <div className="root">
          <Header />
          <main className="gate">
            <div className="panel">
              <h1>{fromShare ? t.nudgeGateTitle : t.expiredTitle}</h1>
              <p>{fromShare ? t.nudgeGateText : t.expiredText}</p>
              <Link href={loginHref} legacyBehavior passHref><a className="primary">{t.signIn}</a></Link>
            </div>
          </main>
          <FooterTiroirWeb />
        </div>
        <style jsx>{`
          * { box-sizing: border-box; }
          .root { min-height: 100vh; background: var(--beige-2); font-family: var(--font-body); color: var(--ink); display: flex; flex-direction: column; }
          .gate { flex: 1; display: flex; align-items: flex-start; justify-content: center; padding: 64px 16px; }
          .panel { width: 100%; max-width: 420px; background: var(--white); border: 1px solid var(--border-light); border-radius: var(--radius); padding: 24px; }
          h1 { font-size: 22px; margin: 0 0 8px; }
          p { margin: 0 0 16px; font-size: 15px; color: var(--muted); line-height: 1.45; }
          .primary { display: inline-flex; align-items: center; min-height: 46px; padding: 0 20px; border-radius: 10px; background: var(--orange); color: var(--white); font-size: 15px; font-weight: 700; text-decoration: none; }
          a:focus-visible { outline: 2px solid var(--orange); outline-offset: 2px; }
        `}</style>
      </>
    )
  }

  async function call(payload: Record<string, unknown>) {
    const res = await fetch(`/api/messages/${encodeURIComponent(view!.id)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    })
    const data = await res.json().catch(() => ({}))
    return { ok: res.ok, error: (data.error as string | undefined) ?? null }
  }

  async function send(e: FormEvent) {
    e.preventDefault()
    if (busy || (!body.trim() && !attached.length)) return
    setBusy(true)
    setError(null)
    const r = await call({ action: 'send', body, ...(attached.length ? { listings: attached } : {}) }).catch(() => ({ ok: false, error: null }))
    setBusy(false)
    if (r.ok) {
      setBody('')
      setAttached([])
      void refresh()
    } else setError(r.error === 'RATE_LIMITED' ? t.rateLimited : r.error === 'INVALID_LISTING' ? ta.invalid : t.failed)
  }

  /** Répondre à l'offre de l'autre (accepter, refuser, contre-proposer), ou marquer l'objet vendu. */
  async function answer(answer: 'accept' | 'decline' | 'counter' | 'sold' | 'release', offerId: string, confirmText?: string) {
    if (busy || (confirmText && !window.confirm(confirmText))) return
    setBusy(true)
    setError(null)
    setAnswerWarning(false)
    const res = await fetch(`/api/messages/${encodeURIComponent(view!.id)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'offer', answer, offerId, amount: answer === 'counter' ? counterAmount : undefined, locale }),
    }).catch(() => null)
    const data = res ? await res.json().catch(() => ({})) as Record<string, unknown> : {}
    setBusy(false)
    if (res?.ok) {
      setCountering(false)
      setCounterAmount('')
      if (data.notified === false) setAnswerWarning(true)
      void refresh()
    } else {
      setError((t.offerErrors as Record<string, string>)[String(data.error ?? '')] ?? t.offerErrors.generic)
      void refresh()
    }
  }

  async function clearConversation() {
    if (busy || !window.confirm(t.clearConfirm)) return
    setBusy(true)
    const r = await call({ action: 'clear' }).catch(() => ({ ok: false, error: null }))
    setBusy(false)
    if (!r.ok) return setError(t.failed)
    if (loggedIn) void router.push('/messages')
    else setNotice('cleared')
  }

  async function revokeLinks() {
    if (busy || !window.confirm(t.revokeConfirm)) return
    setBusy(true)
    const r = await call({ action: 'revoke_links' }).catch(() => ({ ok: false, error: null }))
    setBusy(false)
    if (r.ok) setNotice('revoked')
    else setError(t.failed)
  }

  async function reportThread() {
    if (busy || !window.confirm(t.reportConfirm)) return
    const r = await call({ action: 'report' }).catch(() => ({ ok: false, error: null }))
    if (r.ok) setReported(true)
    else setError(t.failed)
  }

  const day = (iso: string) => new Date(iso).toLocaleDateString(intlLocale(locale), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
  const listing = view.listing
  // Un lien vers le fil, sans rien de la conversation : seuls ses participants connectés peuvent l'ouvrir.
  const nudgeUrl = `${origin}${localePrefix(locale)}/messages/${view.id}?m=1`
  // La proposition en cours : la plus récente encore ouverte ; ou celle qui a été acceptée (réservation).
  const offer = view.offers.find(o => o.status === 'open') ?? null
  const accepted = view.offers.find(o => o.status === 'accepted') ?? null
  const counterValue = parseOffer(counterAmount)
  const money = (n: number, currency: string) => n.toLocaleString(intlLocale(locale), { style: 'currency', currency, maximumFractionDigits: n % 1 ? 2 : 0 })

  return (
    <>
      <Head>
        <title>{fill(t.metaTitle, { name: view.other.name })}</title>
        <meta name="robots" content="noindex,nofollow" />
        <meta name="referrer" content="no-referrer" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <div className="root">
        <Header />
        <main className="main">
          {loggedIn && <Link href="/messages" legacyBehavior passHref><a className="back-link">{t.back}</a></Link>}
          <h1>{fill(t.with, { name: view.other.name })}</h1>

          {listing && (
            <Link href={listing.href} legacyBehavior passHref>
              <a className="listing">
                <span className="photo">{listing.photo ? <img src={listing.photo} alt="" /> : <span aria-hidden="true">📦</span>}</span>
                <span className="listing-body">
                  <span className="listing-title">{listing.title}</span>
                  {listing.price !== null && <span className="listing-price">{t.price} · {money(listing.price, listing.currency)}</span>}
                </span>
                <span className="listing-link">{t.viewListing}</span>
              </a>
            </Link>
          )}

          {accepted ? (
            <div className="offer">
              <p className="offer-amount">
                {view.objectStatus === 'sold'
                  ? fill(t.sold, { amount: money(accepted.amount, accepted.currency) })
                  : fill(view.role === 'seller' ? t.acceptedTheirs : t.acceptedMine, { amount: money(accepted.amount, accepted.currency), name: view.other.name })}
              </p>
              {view.objectStatus !== 'sold' && !payBox && <p className="hint">{t.reservedHint}</p>}
              {payBox && <PayBox data={payBox} loginHref={null} />}
              {view.role === 'seller' && view.objectStatus !== 'sold' && (
                <div className="offer-actions">
                  <button
                    type="button" className="secondary" disabled={busy}
                    onClick={() => answer('sold', accepted.id, fill(t.markSoldConfirm, { amount: money(accepted.amount, accepted.currency) }))}
                  >
                    {fill(t.markSold, { amount: money(accepted.amount, accepted.currency) })}
                  </button>
                  <button
                    type="button" className="secondary" disabled={busy}
                    onClick={() => answer('release', accepted.id, fill(t.releaseConfirm, { amount: money(accepted.amount, accepted.currency), name: view.other.name }))}
                  >
                    {t.release}
                  </button>
                </div>
              )}
            </div>
          ) : offer && (
            <div className="offer">
              <p className="offer-amount">
                {offer.mine
                  ? fill(t.offerMine, { amount: money(offer.amount, offer.currency) })
                  : fill(t.offerTheirs, { name: view.other.name, amount: money(offer.amount, offer.currency) })}
              </p>
              {offer.mine && <p className="hint">{fill(t.waiting, { name: view.other.name })}</p>}
              {offer.mine && !offer.notified && <p className="hint">{fill(t.notNotified, { name: view.other.name })}</p>}
              {!offer.mine && !countering && (
                <div className="offer-actions">
                  <button
                    type="button" className="primary" disabled={busy || notice !== null}
                    onClick={() => answer('accept', offer.id, fill(t.acceptConfirm, { amount: money(offer.amount, offer.currency), name: view.other.name }))}
                  >
                    {t.accept}
                  </button>
                  <button type="button" className="secondary" disabled={busy || notice !== null} onClick={() => answer('decline', offer.id)}>{t.decline}</button>
                  <button type="button" className="secondary" disabled={busy || notice !== null} onClick={() => setCountering(true)}>{t.counter}</button>
                </div>
              )}
              {!offer.mine && countering && (
                <form className="counter" onSubmit={e => { e.preventDefault(); if (counterValue) void answer('counter', offer.id) }}>
                  <label htmlFor="counter-amount">{t.counterLabel}</label>
                  <input id="counter-amount" inputMode="decimal" value={counterAmount} onChange={e => setCounterAmount(e.target.value)} autoFocus />
                  <div className="offer-actions">
                    <button type="submit" className="primary" disabled={busy || !counterValue}>
                      {fill(t.counterSend, { amount: counterValue ? money(counterValue, offer.currency) : '' })}
                    </button>
                    <button type="button" className="text-btn" onClick={() => setCountering(false)}>{t.cancel}</button>
                  </div>
                </form>
              )}
            </div>
          )}
          {answerWarning && <p className="notice">{fill(t.answerNotNotified, { name: view.other.name })}</p>}

          <div role="status" aria-live="polite">
            {justSent && <p className="notice">{tc.sent}</p>}
            {reported && <p className="notice">{t.reported}</p>}
            {notice && <p className="notice">{notice === 'cleared' ? t.cleared : t.revoked}</p>}
          </div>

          <div className="thread">
            {view.messages.length === 0 ? <p className="hint">{t.empty}</p> : (
              <ol>
                {view.messages.map(m => (
                  <li key={m.id} className={m.mine ? 'mine' : 'theirs'}>
                    <div className="bubble">
                      {(m.body === null || m.body) && <p className="text">{m.body ?? <em>{t.unreadable}</em>}</p>}
                      <ListingCards cards={m.cards} />
                      <p className="when">{m.mine ? '' : `${view.other.name} · `}{day(m.at)}</p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
            <div ref={end} />
          </div>

          {loggedIn && view.otherIsMember && !notice && view.messages.some(m => m.mine) && (
            <div className="nudge">
              <p className="hint">{fill(t.nudgeHint, { name: view.other.name })}</p>
              <div className="nudge-row">
                <PartnerButton partner="sms" href={smsShareUrl(t.nudgeText, nudgeUrl)} app>{t.nudgeSms}</PartnerButton>
                <PartnerButton partner="whatsapp" href={whatsappShareUrl(t.nudgeText, nudgeUrl)}>WhatsApp</PartnerButton>
              </div>
            </div>
          )}

          <form onSubmit={send} className="reply">
            <label htmlFor="thread-reply">{t.label}</label>
            <textarea id="thread-reply" rows={3} maxLength={BODY_MAX} value={body} placeholder={t.placeholder} onChange={e => setBody(e.target.value)} />
            {loggedIn && <AttachListings chosen={attached} onChange={setAttached} disabled={busy || notice !== null} />}
            <div role="status" aria-live="polite">{error && <p className="alert">{error}</p>}</div>
            <div className="actions">
              <button type="submit" className="primary" disabled={busy || (!body.trim() && !attached.length) || notice !== null}>{busy ? t.sending : t.send}</button>
              {!reported && <button type="button" className="text-btn" onClick={reportThread}>{t.report}</button>}
            </div>
            {view.me.isGuest && <p className="hint">{fill(t.guestNote, { name: view.me.name })}</p>}
            <p className="hint">{t.private}</p>
            <p className="hint">{t.retention}</p>
            <div className="manage">
              <button type="button" className="text-btn" disabled={busy || notice !== null} onClick={clearConversation}>{t.clear}</button>
              {view.me.isGuest && <button type="button" className="text-btn" disabled={busy || notice !== null} onClick={revokeLinks}>{t.revoke}</button>}
            </div>
          </form>
        </main>
        <FooterTiroirWeb />
      </div>
      <style jsx>{`
        * { box-sizing: border-box; }
        .root { min-height: 100vh; background: var(--beige-2); font-family: var(--font-body); color: var(--ink); display: flex; flex-direction: column; }
        .main { flex: 1; width: 100%; max-width: 720px; margin: 0 auto; padding: 32px 16px 64px; }
        .back-link { display: inline-block; font-size: 14px; color: var(--muted); text-decoration: none; font-weight: 600; margin-bottom: 16px; }
        h1 { font-size: 24px; font-weight: 800; letter-spacing: -0.5px; margin: 0 0 16px; overflow-wrap: anywhere; }
        .listing { display: flex; align-items: center; gap: 14px; padding: 12px 14px; margin-bottom: 14px; background: var(--white); border: 1px solid var(--border-light); border-radius: var(--radius); text-decoration: none; color: inherit; }
        .photo { flex: none; width: 64px; height: 64px; border-radius: 10px; overflow: hidden; background: var(--beige); display: flex; align-items: center; justify-content: center; font-size: 26px; }
        .photo img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .listing-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
        .listing-title { font-size: 15px; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .listing-price { font-size: 14px; color: var(--muted); font-variant-numeric: tabular-nums; }
        .offer { padding: 12px 14px; margin-bottom: 14px; background: var(--white); border: 1.5px solid var(--orange); border-radius: var(--radius); }
        .offer-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 12px; }
        .offer-actions .primary, .offer-actions .secondary { min-height: 44px; padding: 0 16px; border-radius: 10px; font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; }
        .secondary { border: 1.5px solid var(--orange); background: var(--white); color: var(--orange-700); }
        .counter label { display: block; font-size: 13px; font-weight: 700; margin: 12px 0 6px; }
        .counter input { width: 100%; max-width: 220px; min-height: 44px; padding: 10px 12px; border-radius: 10px; border: 1.5px solid var(--border); font: inherit; font-size: 16px; }
        .offer-amount { margin: 0; font-size: 17px; font-weight: 800; font-variant-numeric: tabular-nums; }
        .listing-link { flex: none; font-size: 14px; font-weight: 700; color: var(--orange-700); }
        .notice { margin: 0 0 14px; padding: 12px 14px; border-radius: 10px; background: var(--white); border: 1.5px solid var(--orange); font-size: 15px; font-weight: 600; line-height: 1.45; }
        .thread { background: var(--white); border: 1px solid var(--border-light); border-radius: var(--radius); padding: 16px; margin-bottom: 14px; }
        .nudge { margin: 0 0 18px; }
        .nudge-row { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 8px; }
        ol { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
        li { display: flex; }
        li.mine { justify-content: flex-end; }
        .bubble { max-width: 85%; padding: 10px 14px; border-radius: 14px; background: var(--beige); }
        .mine .bubble { background: var(--beige-2); border: 1px solid var(--border-light); }
        .text { margin: 0; font-size: 15px; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; }
        .when { margin: 4px 0 0; font-size: 12px; color: var(--muted); }
        .reply { background: var(--white); border: 1px solid var(--border-light); border-radius: var(--radius); padding: 16px; }
        label { display: block; font-size: 13px; font-weight: 700; margin-bottom: 6px; }
        textarea { width: 100%; min-height: 46px; padding: 10px 12px; border-radius: 10px; border: 1.5px solid var(--border); background: var(--white); color: var(--ink); font: inherit; font-size: 16px; line-height: 1.4; resize: vertical; }
        .actions { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 12px; }
        .primary { min-height: 46px; padding: 0 20px; border-radius: 10px; border: 0; background: var(--orange); color: var(--white); font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; }
        .text-btn { min-height: 44px; padding: 0 4px; border: 0; background: none; font: inherit; font-size: 14px; font-weight: 600; color: var(--muted); text-decoration: underline; cursor: pointer; }
        .manage { display: flex; flex-wrap: wrap; gap: 4px 16px; margin-top: 8px; }
        .hint { margin: 10px 0 0; font-size: 13px; line-height: 1.45; color: var(--muted); }
        .alert { margin: 10px 0 0; padding: 10px 14px; border-radius: 10px; border: 1.5px solid var(--orange); font-size: 14px; }
        button:disabled { opacity: 0.5; cursor: default; }
        textarea:focus-visible, button:focus-visible, a:focus-visible { outline: 2px solid var(--orange); outline-offset: 2px; }
        @media (max-width: 520px) { .listing-link { display: none; } }
      `}</style>
    </>
  )
}
