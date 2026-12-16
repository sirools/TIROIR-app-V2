// Le vendeur fixe le port d'un objet pour l'envoi postal (payé par
// l'acheteur, en plus du prix, hors commission). Vide : remise en main
// propre seulement. Visible seulement si le vendeur reçoit les paiements en ligne.
import { useState } from 'react'
import { useCopy } from '../../locales'

export default function ShippingSetting({ objectId, cents }: { objectId: string; cents: number | null }) {
  const { t: { sales: { shipping: t } } } = useCopy()
  const [value, setValue] = useState(cents === null ? '' : (cents / 100).toFixed(2).replace('.', ','))
  const [state, setState] = useState<'idle' | 'busy' | 'saved' | 'error'>('idle')
  async function save(e: React.FormEvent) {
    e.preventDefault()
    setState('busy')
    const res = await fetch('/api/sales/shipping', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ objectId, shipping: value.trim() }) }).catch(() => null)
    setState(res?.ok ? 'saved' : 'error')
  }
  return (
    <form className="ship" onSubmit={save}>
      <label htmlFor={`ship-${objectId}`}>{t.label}</label>
      <div className="row">
        <input id={`ship-${objectId}`} inputMode="decimal" placeholder="—" value={value} onChange={e => { setValue(e.target.value); setState('idle') }} />
        <span aria-hidden>€</span>
        <button type="submit" disabled={state === 'busy'}>{t.save}</button>
      </div>
      <p className="hint">{state === 'saved' ? t.saved : state === 'error' ? t.invalid : t.hint}</p>
      <style jsx>{`
        .ship { display: flex; flex-direction: column; gap: 4px; align-items: center; font-size: 14px; }
        label { font-weight: 700; }
        .row { display: flex; gap: 6px; align-items: center; }
        input { width: 90px; min-height: 40px; padding: 0 10px; border: 1px solid var(--border-light); border-radius: 8px; font-size: 15px; font-family: inherit; }
        button { min-height: 40px; padding: 0 14px; border-radius: 8px; border: 1.5px solid var(--orange); background: none; color: var(--orange-700); font-weight: 700; cursor: pointer; font-family: inherit; }
        .hint { margin: 0; font-size: 12px; color: var(--muted); max-width: 46ch; text-align: center; }
      `}</style>
    </form>
  )
}
