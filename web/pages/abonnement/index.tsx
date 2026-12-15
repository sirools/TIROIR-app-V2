// /abonnement : deux pages en une, selon le compte (lib/subscriptionState.ts).
//
// Compte déjà abonné (site, app ou facture) — « Mon abonnement », le lien
// du menu : l'offre en cours, son statut, son échéance, ce qu'elle
// comprend et comment la résilier (components/billing/MySubscription).
// Jamais de prix, même arrivé avec une offre dans l'adresse : on ne vend
// pas un second abonnement.
//
// Compte gratuit — tunnel d'abonnement, étape « paiement » :
// récapitulatif de l'offre et un seul bouton vers Stripe Checkout
// (hébergé : carte, Apple Pay, Google Pay).
//
//   /abonnement?offre=premium&periode=annuel
//
// Sans offre dans l'adresse : retour aux offres (/pricing). Pas connecté :
// direction la création de compte, qui ramène ici (l'offre reste affichée
// à côté du formulaire).
//
// Cette page n'active rien : seul le webhook Stripe change le palier.
import Head from 'next/head'
import { useState } from 'react'
import type { GetServerSideProps } from 'next'
import HeaderApp from '../../components/layout/HeaderApp'
import HeaderTiroirWeb from '../../components/layout/HeaderTiroirWeb'
import FooterTiroirWeb from '../../components/layout/FooterTiroirWeb'
import OfferRecap from '../../components/billing/OfferRecap'
import MySubscription, { type PaidSubscription } from '../../components/billing/MySubscription'
import { serverSupabase, adminSupabase } from '../../lib/supabase'
import { PARTIAL_LOCALES, asLocale, localePrefix } from '../../lib/localeRouting'
import { PROFILE_COLUMNS, subscriptionFromProfile, subscriptionView, type ProfileRow, type StoreRow, type SubscriptionState } from '../../lib/subscriptionState'
import { stripeEnv, subscriptionPlanFor, type BillingPeriod, type PlanTier } from '../../lib/stripeConfig'
import { offerFromQuery, subscribePath } from '../../lib/subscribeFlow'
import { fill, formatEur, useCopy } from '../../locales'
import { displayVatRate, withVat } from '../../lib/offers'
import { discounted, promoFor } from '../../lib/promoNoel'
import { useBillingCopy } from '../../locales/billing'

type Gate = 'OK' | 'WEB' | 'OTHER' | 'CLOSED'
type CheckoutProps = { tier: PlanTier; period: BillingPeriod; email: string; gate: Gate; code: string | null }
type Props = ({ view: 'mine'; sub: PaidSubscription; email: string }) | ({ view: 'checkout' } & CheckoutProps)

export default function Abonnement(props: Props) {
  return props.view === 'mine' ? <Mine sub={props.sub} email={props.email} /> : <Checkout {...props} />
}

/** Compte abonné : son abonnement, dans l'espace connecté. */
function Mine({ sub, email }: { sub: PaidSubscription; email: string }) {
  const { t: { account: { subscription: t } } } = useCopy()
  return (
    <>
      <Head><title>{t.metaTitle}</title><meta name="robots" content="noindex" /></Head>
      <HeaderApp />
      <main className="section">
        <MySubscription sub={sub} email={email} />
      </main>
      <FooterTiroirWeb />
    </>
  )
}

function Checkout({ tier, period, email, gate, code: codeInitial }: CheckoutProps) {
  const { t: { subscribe: t }, locale } = useBillingCopy()
  const plan = subscriptionPlanFor(tier, period)!
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Code promo (?code=NOEL24) : retiré si Stripe le refuse.
  const [code, setCode] = useState(codeInitial)
  const promo = promoFor(code, tier, Date.now(), period)
  // Montant TTC débité (TVA 20 % si assujetti), réduit sur la première échéance.
  const full = withVat(plan.amount / 100, displayVatRate())
  const price = formatEur(discounted(full, promo), locale)
  const promoDate = promo
    ? new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }).format(promo.until - 1)
    : ''

  async function go(path: '/api/stripe/subscription' | '/api/stripe/portal') {
    setBusy(true); setError(null)
    try {
      const res = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tier, period, locale, ...(promo ? { code: promo.code } : {}) }),
      })
      const json = await res.json().catch(() => ({}))
      if (res.ok && json.url) { window.location.href = json.url; return }
      if (json.error === 'PROMO') { setCode(null); setError(t.promoInvalid); setBusy(false); return }
      setError(json.error === 'ALREADY_SUBSCRIBED' ? t.already : json.error === 'PAID_ELSEWHERE' ? t.elsewhere : t.error)
    } catch {
      setError(t.error)
    }
    setBusy(false)
  }

  return (
    <>
      <Head><title>{t.metaTitle}</title><meta name="robots" content="noindex" /></Head>
      <HeaderTiroirWeb />
      <main className="section" style={{ background: 'var(--beige-2)' }}>
        <div className="container" style={s.layout}>
          <div style={s.main}>
            <h1 className="h2" style={{ marginBottom: 8 }}>{t.title}</h1>
            <p style={s.muted}>
              {fill(t.signedInAs, { email })} · <a href={`${localePrefix(locale)}/login?next=${encodeURIComponent(subscribePath(tier, period, promo?.code))}`} style={s.link}>{t.switchAccount}</a>
            </p>

            {gate === 'OK' && (
              <>
                {promo && (
                  <p role="status" style={s.note}>
                    {promo.kind === 'labyrinthe'
                      ? <>{fill(t.giftApplied, { code: promo.code, date: promoDate })}{' '}{t.giftThen}</>
                      : <>{fill(t.promoApplied, { code: promo.code, percent: promo.percentOff, date: promoDate })}{' '}{fill(t.promoThen, { price: formatEur(full, locale) })}</>}
                  </p>
                )}
                <button type="button" disabled={busy} onClick={() => go('/api/stripe/subscription')} style={{ ...s.btn, opacity: busy ? 0.7 : 1 }}>
                  {busy ? t.redirecting : fill(t.pay, { price })}
                </button>
                <p style={s.muted}>{t.payNote}</p>
                <p style={s.muted}>{t.consentNote}</p>
              </>
            )}
            {gate === 'WEB' && (
              <>
                <p role="status" style={s.note}>{t.already}</p>
                <button type="button" disabled={busy} onClick={() => go('/api/stripe/portal')} style={s.btn}>{t.manage}</button>
              </>
            )}
            {gate === 'OTHER' && <p role="status" style={s.note}>{t.elsewhere}</p>}
            {gate === 'CLOSED' && <p role="status" style={s.note}>{t.closed}</p>}
            {error && <p role="alert" style={s.error}>{error}</p>}
          </div>
          <OfferRecap plan={plan} code={promo?.code} />
        </div>
      </main>
      <FooterTiroirWeb />
    </>
  )
}

export const getServerSideProps: GetServerSideProps<Props> = async ctx => {
  ctx.res.setHeader('Cache-Control', 'private, no-store')
  const locale = asLocale(ctx.locale)
  const prefix = localePrefix(locale)
  const offer = offerFromQuery(ctx.query)

  // getUser() : jeton validé par Supabase, pas seulement lu dans le cookie.
  const { data: { user } } = await serverSupabase(ctx).auth.getUser()
  const sub = user ? await readSubscription(user.id) : null
  const view = subscriptionView({ signedIn: !!user, paid: !!sub && sub.plan !== 'free', offer: !!offer })

  if (view === 'mine') return { props: { view, sub: sub as PaidSubscription, email: user!.email ?? '' } }
  if (view === 'offers' || !offer) return { redirect: { destination: `${prefix}/pricing#formules`, permanent: false } }
  // Le tunnel de paiement n'existe qu'en français et en anglais (web/locales/billing).
  if (PARTIAL_LOCALES.includes(locale)) return { redirect: { destination: `/en${ctx.resolvedUrl}`, permanent: false } }
  if (!user) {
    // L'inscription (ou la connexion) ramène ici, offre comprise.
    const next = subscribePath(offer.tier, offer.period, promoFor(ctx.query.code, offer.tier, Date.now(), offer.period)?.code)
    return { redirect: { destination: `${prefix}/inscription?next=${encodeURIComponent(next)}`, permanent: false } }
  }

  let gate: Gate = 'CLOSED'
  if (stripeEnv()) {
    const { data, error } = await adminSupabase().rpc('stripe_subscription_gate', { p_user_id: user.id })
    // Base pas encore migrée (stripe_subscriptions.sql) : paiement fermé.
    gate = error ? 'CLOSED' : data === 'WEB' || data === 'OTHER' ? data : 'OK'
  }
  const code = promoFor(ctx.query.code, offer.tier, Date.now(), offer.period)?.code ?? null
  return { props: { view: 'checkout', tier: offer.tier, period: offer.period, email: user.email ?? '', gate, code } }
}

/**
 * Abonnement du compte, lu côté serveur (clé service, le compte connecté
 * seulement). Null si la lecture échoue : la page se comporte alors comme
 * pour un compte gratuit, et la garde du paiement reste stripe_subscription_gate.
 */
async function readSubscription(userId: string): Promise<SubscriptionState | null> {
  try {
    const db = adminSupabase()
    const { data, error } = await db.from('profiles').select(PROFILE_COLUMNS).eq('id', userId).maybeSingle()
    if (error || !data) return null
    const row = data as unknown as ProfileRow
    const today = new Date().toISOString().slice(0, 10)
    let state = subscriptionFromProfile(row, today)
    if (state.source === 'app') {
      // Achat dans l'app : store et échéance, tenus par le webhook RevenueCat.
      const { data: stores } = await db.from('subscriptions')
        .select('source, status, current_period_end, cancel_at_period_end')
        .eq('user_id', userId).in('source', ['apple', 'google'])
      state = subscriptionFromProfile(row, today, (stores ?? []) as StoreRow[])
    }
    return state
  } catch (e) {
    console.warn('[abonnement] lecture de l’abonnement', (e as Error).message)
    return null
  }
}

const s: Record<string, React.CSSProperties> = {
  layout: { display: 'flex', flexWrap: 'wrap', gap: 32, alignItems: 'flex-start', justifyContent: 'center', maxWidth: 880 },
  main:   { flex: '1 1 320px', minWidth: 0, maxWidth: 440, display: 'flex', flexDirection: 'column', gap: 12 },
  muted:  { fontSize: 14, color: 'var(--muted)', lineHeight: 1.5, margin: 0 },
  link:   { color: 'var(--orange)', fontWeight: 600, textDecoration: 'none' },
  btn:    { marginTop: 12, width: '100%', padding: '15px 0', textAlign: 'center', display: 'block', borderRadius: 12, background: 'var(--orange)', color: 'white', fontWeight: 700, fontSize: 16, border: 'none', cursor: 'pointer', fontFamily: 'inherit' },
  note:   { fontSize: 15, color: 'var(--ink)', background: 'white', borderRadius: 12, padding: '12px 16px', margin: '8px 0 0', lineHeight: 1.5 },
  error:  { fontSize: 14, color: 'var(--error)', margin: 0 },
}
