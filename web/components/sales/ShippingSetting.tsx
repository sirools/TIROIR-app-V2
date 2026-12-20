// Le vendeur fixe le port d'un objet pour l'envoi postal, zone par zone
// (France, Europe, reste du monde), payé par l'acheteur en plus du prix, hors
// commission. Zone vide : pas d'envoi là-bas ; tout vide : remise en main
// propre seulement. Visible seulement si le vendeur reçoit les paiements en ligne.
import { useState } from 'react'
import { useCopy } from '../../locales'
import { SHIP_ZONES, type ShipZone, type ShippingRates } from '../../lib/market/shippingZones'

const show = (cents: number | null) => cents === null ? '' : (cents / 100).toFixed(2).replace('.', ',')

export default function ShippingSetting({ objectId, rates }: { objectId: string; rates: ShippingRates }) {
  const { t: { sales: { shipping: t } } } = useCopy()
  const [values, setValues] = useState<Record<ShipZone, string>>({ fr: show(rates.fr), eu: show(rates.eu), world: show(rates.world) })
  const [state, setState] = useState<'idle' | 'busy' | 'saved' | 'error' | 'offline'>('idle')
  const [bad, setBad] = useState<ShipZone[]>([])
  async function save(e: React.FormEvent) {
    e.preventDefault()
    setState('busy'); setBad([])
    const body = { objectId, fr: values.fr.trim(), eu: values.eu.trim(), world: values.world.trim() }
    const res = await fetch('/api/sales/shipping', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
    // Réponse du serveur : montant refusé ; pas de réponse : réseau.
    if (res && !res.ok) setBad(((await res.json().catch(() => ({}))) as { fields?: ShipZone[] }).fields ?? [])
    setState(res?.ok ? 'saved' : res ? 'error' : 'offline')
  }
  return (
    <form className="ship" onSubmit={save}>
      <p className="title">{t.label}</p>
      <div className="zones">
        {SHIP_ZONES.map(z => (
          <label key={z} className={bad.includes(z) ? 'bad' : ''}>
            <span>{t.zones[z]}</span>
            <span className="row">
              <input inputMode="decimal" placeholder="—" value={values[z]} aria-invalid={bad.includes(z)}
                onChange={e => { setValues({ ...values, [z]: e.target.value }); setState('idle') }} />
              <span aria-hidden>€</span>
            </span>
          </label>
        ))}
      </div>
      <button type="submit" className="ghost-btn compact" disabled={state === 'busy'} aria-busy={state === 'busy'}>{t.save}</button>
      <p className="hint" role="status">{state === 'saved' ? t.saved : state === 'error' ? t.invalid : state === 'offline' ? t.offline : t.hint}</p>
      <p className="hint">{t.zonesHint}</p>
      <style jsx>{`
        .ship { display: flex; flex-direction: column; gap: 8px; align-items: center; font-size: 14px; }
        .title { margin: 0; font-weight: 700; }
        .zones { display: flex; flex-wrap: wrap; gap: 12px; justify-content: center; }
        label { display: flex; flex-direction: column; gap: 4px; align-items: flex-start; }
        label span:first-child { font-size: var(--text-sm); color: var(--muted); }
        label.bad span:first-child { color: var(--error); }
        .row { display: flex; gap: 6px; align-items: center; }
        input { width: 96px; min-height: 44px; padding: 0 12px; border: 1.5px solid var(--border); border-radius: var(--radius-md); font-size: 16px; font-family: inherit; }
        label.bad input { border-color: var(--error); }
        input:focus-visible { outline: 2px solid var(--ink); outline-offset: 1px; }
        .hint { margin: 0; font-size: var(--text-sm); color: var(--muted); max-width: 46ch; text-align: center; }
      `}</style>
    </form>
  )
}
