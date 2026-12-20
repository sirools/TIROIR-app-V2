// Mes ventes › Informations fiscales (DAC7). Le vendeur donne nom, date de
// naissance, adresse, numéro fiscal (et IBAN s'il veut) ; Tiroir les chiffre
// et ne les remontre jamais en clair. Demandées près du seuil (25 ventes ou
// 1 500 € dans l'année), déclarables à 30 ventes ou plus de 2 000 €.
import Link from 'next/link'
import { useMemo, useState } from 'react'
import { fill, intlLocale, useCopy } from '../../locales'
import type { TaxStatus } from '../../lib/market/dac7'

export type TaxSummary = { status: TaxStatus; kind: string | null; year: number; sales: number; netCents: number; asked: boolean }

const COUNTRIES = ['FR', 'BE', 'LU', 'MC', 'CH', 'DE', 'AT', 'ES', 'PT', 'IT', 'NL', 'IE', 'DK', 'SE', 'FI', 'PL', 'CZ', 'SK', 'SI', 'HR', 'HU', 'RO', 'BG', 'GR', 'CY', 'MT', 'EE', 'LV', 'LT', 'GB', 'US', 'CA']

export default function TaxProfile({ summary }: { summary: TaxSummary }) {
  const { t: { sales: { tax: t } }, locale } = useCopy()
  const names = useMemo(() => {
    const dn = new Intl.DisplayNames([intlLocale(locale)], { type: 'region' })
    return COUNTRIES.map(c => ({ c, name: dn.of(c) ?? c })).sort((a, b) => a.name.localeCompare(b.name, intlLocale(locale)))
  }, [locale])
  const [status, setStatus] = useState(summary.status)
  const [open, setOpen] = useState(summary.status === 'requested' || summary.status === 'held')
  const [kind, setKind] = useState<'individual' | 'entity'>(summary.kind === 'entity' ? 'entity' : 'individual')
  const [f, setF] = useState({ firstName: '', lastName: '', birthDate: '', legalName: '', line1: '', line2: '', postalCode: '', city: '', country: 'FR', tin: '', tinCountry: 'FR', vatNumber: '', iban: '' })
  const [state, setState] = useState<'idle' | 'busy' | 'saved' | 'error'>('idle')
  const [bad, setBad] = useState<string[]>([])
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { setF({ ...f, [k]: e.target.value }); setState('idle') }
  const amount = (summary.netCents / 100).toLocaleString(intlLocale(locale), { style: 'currency', currency: 'EUR' })

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setState('busy'); setBad([])
    const body = {
      kind, firstName: f.firstName, lastName: f.lastName, birthDate: f.birthDate, legalName: f.legalName,
      address: { line1: f.line1, line2: f.line2, postalCode: f.postalCode, city: f.city, country: f.country },
      tin: f.tin, tinCountry: f.tinCountry, vatNumber: f.vatNumber, iban: f.iban,
    }
    const res = await fetch('/api/sales/tax-profile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
    const data = await res?.json().catch(() => ({})) as { fields?: string[] } | undefined
    if (res?.ok) { setState('saved'); setStatus('complete'); setOpen(false); return }
    setBad(data?.fields ?? []); setState('error')
  }

  const field = (k: keyof typeof f, label: string, opts: { type?: string; hint?: string; auto?: string; optional?: boolean } = {}) => (
    <label className={bad.includes(k) ? 'bad' : ''}>
      <span>{label}{opts.optional ? ` · ${t.optional}` : ''}</span>
      <input type={opts.type ?? 'text'} value={f[k]} onChange={set(k)} autoComplete={opts.auto ?? 'off'} required={!opts.optional} aria-invalid={bad.includes(k)} />
      {opts.hint && <small>{opts.hint}</small>}
    </label>
  )
  const country = (k: 'country' | 'tinCountry', label: string) => (
    <label className={bad.includes(k) ? 'bad' : ''}>
      <span>{label}</span>
      <select value={f[k]} onChange={set(k)}>{names.map(n => <option key={n.c} value={n.c}>{n.name}</option>)}</select>
    </label>
  )
  const labelOf = (k: string) => (t.fields as Record<string, string>)[k] ?? k

  return (
    <section className={`tax tax-${status}`} id="fiscal" aria-labelledby="tax-title">
      <h2 id="tax-title">{t.title}</h2>
      <p className="status">{t.status[status]}</p>
      {summary.sales > 0 && <p className="year">{fill(t.year, { year: String(summary.year), sales: String(summary.sales), amount })}</p>}
      {state === 'saved' && <p className="notice notice-ok" role="status">{t.saved}</p>}
      {!open && (
        <button type="button" className="ghost-btn compact" onClick={() => setOpen(true)}>{status === 'complete' ? t.update : t.open}</button>
      )}
      {open && (
        <form onSubmit={save}>
          <fieldset className="kind">
            <legend>{t.kindLabel}</legend>
            <label><input type="radio" name="tax-kind" checked={kind === 'individual'} onChange={() => setKind('individual')} /> {t.individual}</label>
            <label><input type="radio" name="tax-kind" checked={kind === 'entity'} onChange={() => setKind('entity')} /> {t.entity}</label>
          </fieldset>
          {kind === 'individual' ? (
            <div className="grid">
              {field('firstName', t.fields.firstName, { auto: 'given-name' })}
              {field('lastName', t.fields.lastName, { auto: 'family-name' })}
              {field('birthDate', t.fields.birthDate, { type: 'date', auto: 'bday' })}
            </div>
          ) : (
            <div className="grid">{field('legalName', t.fields.legalName, { auto: 'organization' })}</div>
          )}
          <div className="grid">
            {field('line1', t.fields.line1, { auto: 'address-line1' })}
            {field('line2', t.fields.line2, { auto: 'address-line2', optional: true })}
            {field('postalCode', t.fields.postalCode, { auto: 'postal-code' })}
            {field('city', t.fields.city, { auto: 'address-level2' })}
            {country('country', t.fields.country)}
          </div>
          <div className="grid">
            {field('tin', t.fields.tin, { hint: kind === 'entity' ? t.tinHintEntity : t.tinHint })}
            {country('tinCountry', t.fields.tinCountry)}
            {kind === 'entity' && field('vatNumber', t.fields.vatNumber, { optional: true })}
            {field('iban', t.fields.iban, { hint: t.ibanHint, optional: true })}
          </div>
          {state === 'error' && <p className="notice notice-error" role="alert">{bad.length ? fill(t.invalid, { fields: bad.map(labelOf).join(', ') }) : t.error}</p>}
          <p className="privacy">{t.privacy} <Link href="/conditions-ventes" legacyBehavior passHref><a>{t.terms}</a></Link></p>
          <div className="actions">
            <button type="submit" className="primary-btn" disabled={state === 'busy'} aria-busy={state === 'busy'}>{t.save}</button>
            {status === 'complete' && <button type="button" className="ghost-btn" onClick={() => setOpen(false)}>{t.cancel}</button>}
          </div>
        </form>
      )}
      <style jsx>{`
        .tax { margin: 0 0 28px; padding: 18px 20px; border: 1px solid var(--border-light); border-radius: var(--radius); background: var(--white); }
        .tax-requested, .tax-held { border-color: var(--orange); }
        h2 { margin: 0 0 6px; font-size: var(--text-md); }
        .status, .year { margin: 0 0 10px; font-size: 15px; }
        .tax-held .status { color: var(--orange-700); font-weight: 700; }
        .year { color: var(--muted); }
        form { display: flex; flex-direction: column; gap: 14px; margin-top: 8px; }
        .kind label { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; cursor: pointer; }
        .kind { display: flex; flex-direction: row; gap: 18px; border: 0; padding: 0; margin: 0; flex-wrap: wrap; }
        .kind legend { font-weight: 700; margin-bottom: 6px; padding: 0; }
        .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px 14px; }
        .grid :global(label) { display: flex; flex-direction: column; gap: 4px; font-size: 14px; }
        .grid :global(label span) { font-weight: 600; }
        .grid :global(input), .grid :global(select) { min-height: 44px; padding: 0 12px; border: 1.5px solid var(--border); border-radius: var(--radius-md); font-size: 15px; font-family: inherit; background: var(--white); }
        .grid :global(label.bad input), .grid :global(label.bad select) { border-color: var(--error); }
        .grid :global(small) { color: var(--muted); font-size: var(--text-sm); }
        .grid :global(input:focus-visible), .grid :global(select:focus-visible) { outline: 2px solid var(--ink); outline-offset: 1px; }
        .privacy { margin: 0; font-size: 13px; color: var(--muted); }
        .actions { display: flex; gap: 10px; flex-wrap: wrap; }
      `}</style>
    </section>
  )
}
