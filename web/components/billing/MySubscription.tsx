// « Mon abonnement » d'un compte déjà abonné : l'offre en cours, son
// statut, sa prochaine échéance, ce qu'elle comprend, et comment la
// résilier. Jamais de grille de prix ici (elle reste sur /pricing, pour
// les comptes gratuits).
//
// La résiliation dépend de l'origine (lib/subscriptionState.ts) :
//   site    ici même, après confirmation, à la fin de la période déjà
//           payée (POST /api/stripe/cancel) ; réversible (« reprendre »)
//           tant que la période court. Carte et changement d'offre
//           restent dans le portail Stripe ;
//   app     réglages du store qui facture ;
//   facture rien à résilier.
import { useState } from 'react'
import { fill, intlLocale, useCopy } from '../../locales'
import { localePrefix } from '../../lib/localeRouting'
import { STORE_MANAGE_URL, type PaidTier, type Store, type SubscriptionState } from '../../lib/subscriptionState'
import { CONTACT_EMAIL } from '../legal/contacts'
import { tierName } from './OfferRecap'

export type PaidSubscription = SubscriptionState & { plan: PaidTier }

export default function MySubscription({ sub: initial, email }: { sub: PaidSubscription; email: string }) {
  const { t: { account: { subscription: t }, pricing }, locale } = useCopy()
  // L'état affiché suit la réponse de /api/stripe/cancel, sans recharger la page.
  const [sub, setSub] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  // Résiliation : demande de confirmation ouverte, appel en cours, issue.
  const [confirming, setConfirming] = useState(false)
  const [changing, setChanging] = useState(false)
  const [outcome, setOutcome] = useState<'cancelled' | 'resumed' | 'error' | null>(null)
  const date = sub.periodEnd
    ? new Date(sub.periodEnd).toLocaleDateString(intlLocale(locale), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' })
    : null

  const pastDue = sub.source === 'web' && sub.status === 'past_due'
  const status = pastDue ? t.statusPastDue : sub.cancelAtPeriodEnd ? t.statusCancelled : t.statusActive
  // Échéance : paiement en retard, fin d'accès (résilié), terme d'une
  // offre sur facture, sinon prochain renouvellement.
  const validity = pastDue ? t.pastDue
    : !date ? null
    : sub.cancelAtPeriodEnd ? fill(t.endsOn, { date })
    : sub.source === 'invoice' ? fill(t.validUntil, { date })
    : fill(t.renewsOn, { date })
  const origin = sub.source === 'web' ? t.sourceWeb
    : sub.source === 'invoice' ? t.sourceInvoice
    : sub.source === 'gift' ? t.sourceGift
    : sub.store === 'apple' ? t.sourceApple
    : sub.store === 'google' ? t.sourceGoogle
    : t.sourceApp
  // Store inconnu (achat antérieur au journal) : les deux liens.
  const stores: Store[] = sub.store ? [sub.store] : ['apple', 'google']

  async function openPortal() {
    setBusy(true); setError(false)
    try {
      const res = await fetch('/api/stripe/portal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ locale }) })
      const json = await res.json().catch(() => ({}))
      if (res.ok && json.url) { window.location.href = json.url; return }
    } catch { /* message ci-dessous */ }
    setError(true); setBusy(false)
  }

  async function setCancelled(cancel: boolean) {
    setChanging(true); setOutcome(null)
    try {
      const res = await fetch('/api/stripe/cancel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: cancel ? 'cancel' : 'resume' }) })
      const json = await res.json().catch(() => ({}))
      if (res.ok && typeof json.cancelAtPeriodEnd === 'boolean') {
        setSub(current => ({ ...current, cancelAtPeriodEnd: json.cancelAtPeriodEnd, periodEnd: json.periodEnd ?? current.periodEnd, status: json.status ?? current.status }))
        setOutcome(json.cancelAtPeriodEnd ? 'cancelled' : 'resumed')
        setConfirming(false); setChanging(false)
        return
      }
    } catch { /* message ci-dessous */ }
    setOutcome('error'); setChanging(false)
  }

  return (
    <div className="container" style={{ maxWidth: 640 }}>
      <h1 className="h2" style={{ marginBottom: 8 }}>{t.title}</h1>
      <p style={{ ...s.muted, marginBottom: 28 }}>{fill(t.signedInAs, { email })}</p>

      <section className="card" style={s.card} aria-labelledby="sub-plan">
        <div style={s.label}>{t.planLabel}</div>
        <h2 id="sub-plan" style={s.name}>Tiroir {tierName(sub.plan)}</h2>
        <p style={s.statusRow}>
          <span style={s.label}>{t.statusLabel}</span>
          <span style={{ ...s.badge, ...(pastDue ? s.badgeAlert : sub.cancelAtPeriodEnd ? s.badgeQuiet : {}) }}>{status}</span>
        </p>
        {validity && <p role={pastDue ? 'alert' : undefined} style={pastDue ? s.error : s.text}>{validity}</p>}
        <p style={s.muted}>{origin}</p>
      </section>

      <section className="card" style={s.card} aria-labelledby="sub-includes">
        <h2 id="sub-includes" style={s.title}>{t.includesTitle}</h2>
        <ul style={s.list}>
          {pricing[sub.plan].features.map(f => (
            <li key={f} style={s.item}><span aria-hidden="true" style={s.check}>✓</span>{f}</li>
          ))}
        </ul>
      </section>

      <section className="card" style={s.card} aria-labelledby="sub-manage">
        <h2 id="sub-manage" style={s.title}>{t.manageTitle}</h2>
        {sub.source === 'web' && (
          <>
            <p style={s.text}>{t.manageWeb}</p>
            <button type="button" disabled={busy} onClick={openPortal} style={{ ...s.btn, opacity: busy ? 0.7 : 1 }}>
              {busy ? t.opening : t.manageCta}
            </button>
            {error && <p role="alert" style={s.error}>{t.portalError}</p>}
            <a href={`${localePrefix(locale)}/mon-compte`} style={s.link}>{t.invoices} →</a>

            <div style={s.divider} />
            {outcome === 'cancelled' && <p role="status" style={s.done}>{t.cancelDone}</p>}
            {outcome === 'resumed' && <p role="status" style={s.done}>{t.resumeDone}</p>}
            {sub.cancelAtPeriodEnd ? (
              <>
                <p style={s.text}>{t.resumeText}</p>
                <button type="button" disabled={changing} onClick={() => setCancelled(false)} style={{ ...s.btn, opacity: changing ? 0.7 : 1 }}>
                  {changing ? t.resuming : t.resumeCta}
                </button>
              </>
            ) : confirming ? (
              <div role="alertdialog" aria-labelledby="sub-cancel-title" aria-describedby="sub-cancel-text" style={s.confirm}>
                <h3 id="sub-cancel-title" style={s.title}>{fill(t.cancelConfirmTitle, { tier: tierName(sub.plan) })}</h3>
                <p id="sub-cancel-text" style={s.text}>{date ? fill(t.cancelConfirmText, { date }) : t.cancelConfirmTextNoDate}</p>
                <div style={s.links}>
                  <button type="button" autoFocus disabled={changing} onClick={() => { setConfirming(false); setOutcome(null) }} style={s.btn}>{t.cancelKeep}</button>
                  <button type="button" disabled={changing} onClick={() => setCancelled(true)} style={{ ...s.btnDanger, opacity: changing ? 0.7 : 1 }}>
                    {changing ? t.cancelling : t.cancelConfirm}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <p style={s.muted}>{t.cancelNote}</p>
                <button type="button" onClick={() => { setConfirming(true); setOutcome(null) }} style={s.btnQuiet}>{t.cancelCta}</button>
              </>
            )}
            {outcome === 'error' && <p role="alert" style={s.error}>{t.cancelError}</p>}
          </>
        )}
        {sub.source === 'app' && (
          <>
            <p style={s.text}>{t.manageStore}</p>
            <div style={s.links}>
              {stores.map(store => (
                <a key={store} href={STORE_MANAGE_URL[store]} target="_blank" rel="noreferrer" style={s.btn}>
                  {store === 'apple' ? t.manageApple : t.manageGoogle}
                </a>
              ))}
            </div>
          </>
        )}
        {sub.source === 'gift' && <p style={s.text}>{t.manageGift}</p>}
        {sub.source === 'invoice' && (
          <p style={s.text}>
            {t.manageInvoice.split('{email}')[0]}
            <a href={`mailto:${CONTACT_EMAIL}`} style={s.link}>{CONTACT_EMAIL}</a>
            {t.manageInvoice.split('{email}')[1]}
          </p>
        )}
      </section>
    </div>
  )
}

const s: Record<string, React.CSSProperties> = {
  card:       { padding: 24, marginBottom: 20, display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' },
  label:      { fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.5px' },
  name:       { fontSize: 26, fontWeight: 800, color: 'var(--ink)', margin: 0, lineHeight: 1.15 },
  title:      { fontSize: 17, fontWeight: 700, color: 'var(--ink)', margin: 0 },
  statusRow:  { display: 'flex', alignItems: 'center', gap: 10, margin: 0 },
  badge:      { fontSize: 13, fontWeight: 700, color: 'var(--ink)', border: '1.5px solid var(--orange)', borderRadius: 999, padding: '3px 12px' },
  badgeQuiet: { borderColor: 'var(--muted)', color: 'var(--muted)' },
  badgeAlert: { borderColor: 'var(--error)', color: 'var(--error)' },
  text:       { fontSize: 15, color: 'var(--ink)', lineHeight: 1.55, margin: 0 },
  muted:      { fontSize: 14, color: 'var(--muted)', lineHeight: 1.5, margin: 0 },
  error:      { fontSize: 14, color: 'var(--error)', lineHeight: 1.5, margin: 0 },
  list:       { listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 },
  item:       { display: 'flex', gap: 8, fontSize: 15, color: 'var(--ink)', lineHeight: 1.4 },
  check:      { color: 'var(--orange)', fontWeight: 700 },
  links:      { display: 'flex', flexWrap: 'wrap', gap: 10 },
  btn:        { padding: '13px 20px', borderRadius: 12, background: 'white', color: 'var(--ink)', fontWeight: 700, fontSize: 15, border: '1.5px solid rgba(0,0,0,0.15)', cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'none', display: 'inline-block' },
  btnDanger:  { padding: '13px 20px', borderRadius: 12, background: 'white', color: 'var(--error)', fontWeight: 700, fontSize: 15, border: '1.5px solid var(--error)', cursor: 'pointer', fontFamily: 'inherit' },
  btnQuiet:   { padding: 0, background: 'none', border: 'none', color: 'var(--error)', fontWeight: 600, fontSize: 15, cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'underline' },
  divider:    { alignSelf: 'stretch', borderTop: '1px solid rgba(0,0,0,0.08)', margin: '6px 0' },
  confirm:    { alignSelf: 'stretch', display: 'flex', flexDirection: 'column', gap: 10, border: '1.5px solid var(--error)', borderRadius: 12, padding: 16 },
  done:       { fontSize: 15, fontWeight: 600, color: 'var(--ink)', lineHeight: 1.5, margin: 0 },
  link:       { fontSize: 14, color: 'var(--orange)', fontWeight: 600, textDecoration: 'none' },
}
