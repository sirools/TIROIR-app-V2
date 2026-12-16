// Le bouton « Payer » d'une vente de Tiroir (offre acceptée, enchère gagnée,
// prix affiché) : choix de la remise (main propre, ou envoi au port fixé par
// le vendeur), total sans frais cachés, puis Stripe Checkout. Données :
// payBoxData (lib/market/sales.ts), calculées côté serveur.
import Link from 'next/link'
import { useState } from 'react'
import { fill, intlLocale, useCopy } from '../../locales'
import type { PayBoxData } from '../../lib/market/sales'

export default function PayBox({ data, loginHref, buyNow }: { data: PayBoxData; loginHref: string | null; buyNow?: boolean }) {
  const { t: { sales: t }, locale } = useCopy()
  const [delivery, setDelivery] = useState<'hand' | 'post'>('hand')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const eur = (cents: number) => (cents / 100).toLocaleString(intlLocale(locale), { style: 'currency', currency: 'EUR', maximumFractionDigits: cents % 100 ? 2 : 0 })
  const paidAlready = data.orderStatus !== null && data.orderStatus !== 'en_attente_paiement'
  const total = data.priceCents + (delivery === 'post' && data.shippingCents !== null ? data.shippingCents : 0)

  if (paidAlready && data.orderId) {
    return (
      <div className="paybox">
        <Link href={`/achats/${data.orderId}`} legacyBehavior passHref><a className="pay-btn">{t.seeOrder}</a></Link>
        <style jsx>{styles}</style>
      </div>
    )
  }

  async function pay() {
    setBusy(true); setError(null)
    try {
      const res = await fetch('/api/sales/pay', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...data.ref, delivery, locale }) })
      const body = await res.json().catch(() => ({})) as { url?: string; error?: string }
      if (res.ok && body.url) { window.location.href = body.url; return }
      if (res.status === 401 && loginHref) { window.location.href = loginHref; return }
      setError((body.error && (t.errors as Record<string, string>)[body.error]) || t.errors.generic)
    } catch {
      setError(t.errors.generic)
    }
    setBusy(false)
  }

  return (
    <div className="paybox">
      <p className="paybox-title">{t.payOnline}</p>
      {data.shippingCents !== null && (
        <fieldset>
          <label><input type="radio" name="delivery" checked={delivery === 'hand'} onChange={() => setDelivery('hand')} /> {t.deliveryHand}</label>
          <label><input type="radio" name="delivery" checked={delivery === 'post'} onChange={() => setDelivery('post')} /> {fill(t.deliveryPost, { amount: eur(data.shippingCents) })}</label>
        </fieldset>
      )}
      <p className="paybox-total">{fill(t.total, { amount: eur(total) })}</p>
      {data.payBy && <p className="paybox-note">{fill(t.payBefore, { date: new Date(data.payBy).toLocaleString(intlLocale(locale), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) })}</p>}
      {error && <p className="paybox-error" role="alert">{error}</p>}
      {loginHref === null ? (
        <button type="button" className="pay-btn" disabled={busy} onClick={pay}>{fill(buyNow ? t.buyNow : t.pay, { amount: eur(total) })}</button>
      ) : (
        <Link href={loginHref} legacyBehavior passHref><a className="pay-btn">{t.loginToPay}</a></Link>
      )}
      <p className="paybox-note">{t.noFees}</p>
      <p className="paybox-note">{t.termsBefore} <Link href="/conditions-ventes" legacyBehavior passHref><a target="_blank">{t.termsLink}</a></Link>.</p>
      {data.testMode && <p className="paybox-note">{t.order.testMode}</p>}
      <style jsx>{styles}</style>
    </div>
  )
}

const styles = `
  .paybox { margin-top: 14px; padding: 16px; border: 1px solid var(--border-light); border-radius: var(--radius); background: var(--white); }
  .paybox-title { margin: 0 0 8px; font-weight: 700; font-size: 15px; }
  fieldset { border: 0; margin: 0 0 8px; padding: 0; display: flex; flex-direction: column; gap: 6px; font-size: 14px; }
  fieldset label { display: flex; gap: 8px; align-items: center; min-height: 32px; }
  .paybox-total { margin: 6px 0 10px; font-weight: 800; font-size: 17px; font-variant-numeric: tabular-nums; }
  .paybox-note { margin: 8px 0 0; font-size: 13px; color: var(--muted); }
  .paybox-error { margin: 0 0 8px; font-size: 14px; color: #991B1B; }
  .pay-btn { display: inline-flex; align-items: center; justify-content: center; min-height: 46px; padding: 0 20px; border-radius: 10px; border: 0; background: var(--orange); color: var(--white); font-size: 15px; font-weight: 700; cursor: pointer; text-decoration: none; font-family: inherit; }
  .pay-btn:disabled { opacity: .6; cursor: default; }
  .pay-btn:focus-visible { outline: 2px solid var(--orange); outline-offset: 2px; }
`
