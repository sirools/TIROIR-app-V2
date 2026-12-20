// Le bouton « Payer » d'une vente de Tiroir (offre acceptée, enchère gagnée,
// prix affiché) : choix de la remise (main propre, ou envoi dans une zone —
// France, Europe, monde — au port fixé par le vendeur), total sans frais cachés, puis Stripe Checkout. Données :
// payBoxData (lib/market/sales.ts), calculées côté serveur.
import ProSaleNotice from './ProSaleNotice'
import Link from 'next/link'
import { useState } from 'react'
import { fill, intlLocale, useCopy } from '../../locales'
import type { PayBoxData } from '../../lib/market/sales'
import { SHIP_ZONES, type ShipZone } from '../../lib/market/shippingZones'

export default function PayBox({ data, loginHref, buyNow, donationPercent = 0 }: { data: PayBoxData; loginHref: string | null; buyNow?: boolean; donationPercent?: number }) {
  const { t: { sales: t, shareOut: { newWindow } }, locale } = useCopy()
  const [delivery, setDelivery] = useState<'hand' | ShipZone>('hand')
  const zones = SHIP_ZONES.filter(z => data.shipping[z] !== null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const eur = (cents: number) => (cents / 100).toLocaleString(intlLocale(locale), { style: 'currency', currency: 'EUR', maximumFractionDigits: cents % 100 ? 2 : 0 })
  const paidAlready = data.orderStatus !== null && data.orderStatus !== 'en_attente_paiement'
  const total = data.priceCents + (delivery === 'hand' ? 0 : data.shipping[delivery] ?? 0)

  if (paidAlready && data.orderId) {
    return (
      <div className="paybox">
        <Link href={`/achats/${data.orderId}`} legacyBehavior passHref><a className="primary-btn">{t.seeOrder}</a></Link>
        <style jsx>{`${styles}`}</style>
      </div>
    )
  }

  async function pay() {
    setBusy(true); setError(null)
    try {
      const res = await fetch('/api/sales/pay', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...data.ref, delivery, locale, ...(donationPercent > 0 ? { donationPercent } : {}) }) })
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
      {zones.length > 0 && (
        <fieldset>
          <label><input type="radio" name="delivery" checked={delivery === 'hand'} onChange={() => setDelivery('hand')} /> {t.deliveryHand}</label>
          {zones.map(z => (
            <label key={z}><input type="radio" name="delivery" checked={delivery === z} onChange={() => setDelivery(z)} /> {fill(t.deliveryZones[z], { amount: eur(data.shipping[z] ?? 0) })}</label>
          ))}
        </fieldset>
      )}
      {(delivery === 'eu' || delivery === 'world') && <p className="paybox-note">{t.deliveryCustoms}</p>}
      <p className="paybox-total">{fill(t.total, { amount: eur(total) })}</p>
      {data.payBy && <p className="paybox-note">{fill(t.payBefore, { date: new Date(data.payBy).toLocaleString(intlLocale(locale), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) })}</p>}
      {error && <p className="notice notice-error" role="alert">{error}</p>}
      {error === t.errors.PRO_REQUIRED && <ProSaleNotice kind="buyer" />}
      {loginHref === null ? (
        <button type="button" className="primary-btn" disabled={busy} aria-busy={busy} onClick={pay}>{fill(buyNow ? t.buyNow : t.pay, { amount: eur(total) })}</button>
      ) : (
        <Link href={loginHref} legacyBehavior passHref><a className="primary-btn">{t.loginToPay}</a></Link>
      )}
      <p className="paybox-note">{t.noFees}</p>
      <p className="paybox-note">{t.termsBefore} <Link href="/conditions-ventes" legacyBehavior passHref><a target="_blank" rel="noopener noreferrer">{t.termsLink}<span className="sr"> {newWindow}</span></a></Link>.</p>
      {data.testMode && <p className="paybox-note">{t.order.testMode}</p>}
      <style jsx>{`${styles}`}</style>
    </div>
  )
}

// Feuille passée en gabarit (`${styles}`) : styled-jsx lui donne sa propre
// portée. Passée telle quelle ({styles}), elle prenait la portée partagée
// « jsx-undefined » : deux composants s'écrasaient et la page perdait sa mise en page.
const styles = `
  .paybox { margin-top: 14px; padding: 16px; border: 1px solid var(--border-light); border-radius: var(--radius); background: var(--white); }
  .paybox-title { margin: 0 0 8px; font-weight: 700; font-size: 15px; }
  fieldset { border: 0; margin: 0 0 8px; padding: 0; display: flex; flex-direction: column; gap: 6px; font-size: 14px; }
  fieldset label { display: flex; gap: 8px; align-items: center; min-height: 44px; cursor: pointer; }
  .paybox-total { margin: 6px 0 10px; font-weight: 800; font-size: 17px; font-variant-numeric: tabular-nums; }
  .paybox-note { margin: 8px 0 0; font-size: 13px; color: var(--muted); }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
`
