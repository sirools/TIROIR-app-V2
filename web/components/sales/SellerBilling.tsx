// Mes ventes › Facturation (professionnels). Le vendeur pro donne sa raison
// sociale, son adresse, son SIRET, son n° de TVA et son régime de TVA :
// chaque vente payée en ligne produit alors une facture à son nom
// (lib/market/saleInvoiceServer.ts). Sans fiche, pas de facture. Vouvoiement :
// ce bloc s'adresse aux professionnels.
import { useMemo, useState } from 'react'
import { fill, intlLocale, useCopy } from '../../locales'
import type { SellerBilling as Billing, VatRegime } from '../../lib/market/saleInvoice'
import type { InvoiceSummary } from '../../lib/market/saleInvoiceServer'

const COUNTRIES = ['FR', 'BE', 'LU', 'MC', 'CH', 'DE', 'AT', 'ES', 'PT', 'IT', 'NL', 'IE', 'GB']
const REGIMES: VatRegime[] = ['franchise', 'tva', 'marge']

export default function SellerBilling({ billing, invoices }: { billing: Billing | null; invoices: InvoiceSummary[] }) {
  const { t: { sales: { billing: t } }, locale } = useCopy()
  const names = useMemo(() => {
    const dn = new Intl.DisplayNames([intlLocale(locale)], { type: 'region' })
    return COUNTRIES.map(c => ({ c, name: dn.of(c) ?? c }))
  }, [locale])
  const [saved, setSaved] = useState<Billing | null>(billing)
  const [open, setOpen] = useState(false)
  const empty = { legalName: '', line1: '', line2: '', postalCode: '', city: '', country: 'FR', siret: '', vatNumber: '', regime: '' as VatRegime | '', prefix: 'TIROIR' }
  const [f, setF] = useState(billing ? { ...billing, line2: billing.line2 ?? '', vatNumber: billing.vatNumber ?? '' } : empty)
  const [state, setState] = useState<'idle' | 'busy' | 'saved' | 'error'>('idle')
  const [bad, setBad] = useState<string[]>([])
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { setF({ ...f, [k]: e.target.value }); setState('idle') }
  const eur = (cents: number) => (cents / 100).toLocaleString(intlLocale(locale), { style: 'currency', currency: 'EUR' })
  const day = (iso: string) => new Date(iso).toLocaleDateString(intlLocale(locale), { day: 'numeric', month: 'short', year: 'numeric' })

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setState('busy'); setBad([])
    const res = await fetch('/api/sales/billing', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f) }).catch(() => null)
    const data = await res?.json().catch(() => ({})) as { fields?: string[]; billing?: Billing } | undefined
    if (res?.ok && data?.billing) { setSaved(data.billing); setState('saved'); setOpen(false); return }
    setBad(data?.fields ?? []); setState('error')
  }

  const field = (k: 'legalName' | 'line1' | 'line2' | 'postalCode' | 'city' | 'siret' | 'vatNumber' | 'prefix', opts: { auto?: string; optional?: boolean; hint?: string } = {}) => (
    <label className={bad.includes(k) ? 'bad' : ''}>
      <span>{t.fields[k]}{opts.optional ? ` · ${t.optional}` : ''}</span>
      <input value={f[k]} onChange={set(k)} autoComplete={opts.auto ?? 'off'} required={!opts.optional} aria-invalid={bad.includes(k)} />
      {opts.hint && <small>{opts.hint}</small>}
    </label>
  )
  const labelOf = (k: string) => (t.fields as Record<string, string>)[k] ?? k

  return (
    <section className="billing" id="facturation" aria-labelledby="billing-title">
      <h2 id="billing-title">{t.title}</h2>
      <p className="intro">{t.intro}</p>
      <p className={`status ${saved ? 'on' : ''}`}>{saved ? t.statusOn : t.statusOff}</p>
      {saved && !open && <p className="who">{saved.legalName} · {saved.siret} · {t.regimes[saved.regime]}</p>}
      {state === 'saved' && <p className="notice notice-ok" role="status">{t.saved}</p>}
      {!open && <button type="button" className="ghost-btn compact" onClick={() => setOpen(true)}>{saved ? t.update : t.open}</button>}
      {open && (
        <form onSubmit={save}>
          <div className="grid">
            {field('legalName', { auto: 'organization' })}
            {field('siret')}
            {field('vatNumber', { optional: f.regime !== 'tva' })}
          </div>
          <div className="grid">
            {field('line1', { auto: 'address-line1' })}
            {field('line2', { auto: 'address-line2', optional: true })}
            {field('postalCode', { auto: 'postal-code' })}
            {field('city', { auto: 'address-level2' })}
            <label className={bad.includes('country') ? 'bad' : ''}>
              <span>{t.fields.country}</span>
              <select value={f.country} onChange={set('country')}>{names.map(n => <option key={n.c} value={n.c}>{n.name}</option>)}</select>
            </label>
          </div>
          <fieldset className={`regime ${bad.includes('regime') ? 'bad' : ''}`}>
            <legend>{t.fields.regime}</legend>
            {REGIMES.map(r => (
              <label key={r}><input type="radio" name="vat-regime" checked={f.regime === r} onChange={() => { setF({ ...f, regime: r }); setState('idle') }} /> {t.regimes[r]}</label>
            ))}
          </fieldset>
          <div className="grid">{field('prefix', { hint: t.prefixHint })}</div>
          <p className="accountant">{t.accountant}</p>
          {state === 'error' && <p className="notice notice-error" role="alert">{bad.length ? fill(t.invalid, { fields: bad.map(labelOf).join(', ') }) : t.error}</p>}
          <div className="actions">
            <button type="submit" className="primary-btn" disabled={state === 'busy'} aria-busy={state === 'busy'}>{t.save}</button>
            <button type="button" className="ghost-btn" onClick={() => setOpen(false)}>{t.cancel}</button>
          </div>
        </form>
      )}
      {(saved || invoices.length > 0) && (
        <>
          <h3>{t.listTitle}</h3>
          {invoices.length === 0 ? <p className="muted">{t.listEmpty}</p> : (
            <ul className="list">
              {invoices.map(i => (
                <li key={i.id}>
                  <a href={`/api/sales/invoices/${i.id}/facture.pdf`} target="_blank" rel="noreferrer">
                    <span className="num">{i.number}{i.kind === 'avoir' ? ` · ${t.credit}` : ''}</span>
                    <span className="what">{i.title}</span>
                    <span className="when">{day(i.issuedAt)}</span>
                    <span className="amount">{i.kind === 'avoir' ? '−' : ''}{eur(i.totalCents)}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <style jsx>{`
        .billing { margin: 0 0 28px; padding: 18px 20px; border: 1px solid var(--border-light); border-radius: var(--radius); background: var(--white); }
        h2 { margin: 0 0 6px; font-size: var(--text-md); }
        h3 { margin: 18px 0 8px; font-size: 15px; }
        .intro, .status, .who { margin: 0 0 10px; font-size: 15px; }
        .status { color: var(--muted); }
        .status.on { color: var(--ink); font-weight: 700; }
        .who, .muted { color: var(--muted); }
        form { display: flex; flex-direction: column; gap: 14px; margin-top: 8px; }
        .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px 14px; align-items: end; }
        .grid :global(label) { display: flex; flex-direction: column; gap: 4px; font-size: 14px; }
        .grid :global(label span) { font-weight: 600; }
        .grid :global(input), .grid :global(select) { min-height: 44px; padding: 0 12px; border: 1.5px solid var(--border); border-radius: var(--radius-md); font-size: 15px; font-family: inherit; background: var(--white); }
        .grid :global(label.bad input), .grid :global(label.bad select) { border-color: var(--error); }
        .grid :global(small) { color: var(--muted); font-size: var(--text-sm); }
        .regime { display: flex; flex-direction: column; gap: 2px; border: 0; padding: 0; margin: 0; }
        .regime legend { font-weight: 700; margin-bottom: 6px; padding: 0; font-size: 14px; }
        .regime label { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; cursor: pointer; font-size: 15px; }
        .regime.bad legend { color: var(--error); }
        .accountant { margin: 0; color: var(--muted); font-size: var(--text-sm); }
        .actions { display: flex; gap: 10px; flex-wrap: wrap; }
        .list { list-style: none; margin: 0; padding: 0; }
        .list a { display: grid; grid-template-columns: auto 1fr auto auto; gap: 4px 12px; align-items: center; min-height: 44px; padding: 6px 0; border-top: 1px solid var(--border-light); color: var(--ink); text-decoration: none; font-size: 14px; }
        .list a:hover .num { text-decoration: underline; }
        .num { font-weight: 700; }
        .what { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .when { color: var(--muted); }
        .amount { font-variant-numeric: tabular-nums; }
        @media (max-width: 560px) { .list a { grid-template-columns: 1fr auto; } .what, .when { grid-column: 1 / -1; } }
      `}</style>
    </section>
  )
}
