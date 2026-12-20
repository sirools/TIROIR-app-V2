// Paliers de don à La Cravate Solidaire (lib/charity.ts). Prototype : aperçu
// réservé au vendeur, aucun montant n'est encaissé ni enregistré.
import { useId, useState } from 'react'
import { CHARITY, donationFor } from '../../lib/charity'
import { fill, useCopy } from '../../locales'

type Props = {
  price: number; currency: string; money: (n: number, currency: string) => string
  /** Palier choisi, transmis au paiement (PayBox) quand le don est ouvert. */
  onChange?: (percent: number) => void
  /** Aperçu du vendeur (badge et mention de prototype). */
  preview?: boolean
}

export default function CharityTips({ price, currency, money, onChange, preview = true }: Props) {
  const { t: { share: { sale: { charity: t } } } } = useCopy()
  const [tier, setTier] = useState<number>(CHARITY.defaultTier)
  const id = useId()
  const gift = donationFor(price, tier)
  return (
    <section className="charity" aria-labelledby={`${id}-title`}>
      {preview && <p className="badge">{t.preview}</p>}
      <h3 id={`${id}-title`}>{fill(t.title, { name: CHARITY.name })}</h3>
      <p className="lead">
        {fill(t.lead, { name: CHARITY.name })}{' '}
        <a href={CHARITY.url} target="_blank" rel="noopener noreferrer">{t.learnMore}<span className="sr-only"> ({t.newTab})</span></a>
      </p>
      <fieldset>
        <legend className="sr-only">{t.legend}</legend>
        <div className="tiers">
          {CHARITY.tiers.map(p => {
            const label = p === 0 ? t.none : `${p} %`
            const amount = p === 0 ? null : money(donationFor(price, p), currency)
            return (
              <label key={p} className={`tier${tier === p ? ' on' : ''}`}>
                <input type="radio" name={`${id}-tier`} value={p} checked={tier === p} onChange={() => { setTier(p); onChange?.(p) }} />
                <span className="pct">{label}</span>
                {amount && <span className="amt">{amount}</span>}
              </label>
            )
          })}
        </div>
      </fieldset>
      <p className="total" aria-live="polite">
        {gift > 0 ? fill(t.total, { gift: money(gift, currency), total: money(price + gift, currency) }) : t.noGift}
      </p>
      {preview && <p className="note">{fill(t.previewNote, { name: CHARITY.name })}</p>}
      <style jsx>{`
        .charity { margin: 16px 0 0; padding: 16px; border: 1px solid var(--border-light); border-radius: var(--radius); }
        .badge { display: inline-block; margin: 0 0 8px; padding: 2px 8px; border-radius: 999px; background: var(--surface-subtle); font-size: 12px; font-weight: 600; }
        h3 { margin: 0 0 4px; font-size: 16px; }
        .lead, .note { margin: 0 0 10px; color: var(--muted); font-size: 14px; }
        .note { margin: 10px 0 0; font-size: 13px; }
        fieldset { border: 0; margin: 0; padding: 0; }
        .tiers { display: flex; flex-wrap: wrap; gap: 8px; }
        .tier { position: relative; display: flex; flex-direction: column; align-items: center; min-width: 76px; min-height: 44px; padding: 8px 12px; border: 1px solid var(--border-light); border-radius: var(--radius); cursor: pointer; }
        .tier.on { border-color: var(--orange); box-shadow: inset 0 0 0 1px var(--orange); }
        .tier input { position: absolute; opacity: 0; inset: 0; margin: 0; cursor: pointer; }
        .tier:focus-within { outline: 2px solid var(--orange); outline-offset: 2px; }
        .pct { font-weight: 600; }
        .amt { font-size: 13px; color: var(--muted); }
        .total { margin: 12px 0 0; font-weight: 600; }
        .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
      `}</style>
    </section>
  )
}
