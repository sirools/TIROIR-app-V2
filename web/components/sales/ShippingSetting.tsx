// Le vendeur fixe le port d'un objet pour l'envoi postal (payé par
// l'acheteur, en plus du prix, hors commission). Vide : remise en main
// propre seulement. Visible seulement si le vendeur reçoit les paiements en ligne.
import { useState } from 'react'
import { useCopy } from '../../locales'

export default function ShippingSetting({ objectId, cents }: { objectId: string; cents: number | null }) {
  const { t: { sales: { shipping: t } } } = useCopy()
  const [value, setValue] = useState(cents === null ? '' : (cents / 100).toFixed(2).replace('.', ','))
  const [state, setState] = useState<'idle' | 'busy' | 'saved' | 'error' | 'offline'>('idle')
  async function save(e: React.FormEvent) {
    e.preventDefault()
    setState('busy')
    const res = await fetch('/api/sales/shipping', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ objectId, shipping: value.trim() }) }).catch(() => null)
    // Réponse du serveur : montant refusé ; pas de réponse : réseau.
    setState(res?.ok ? 'saved' : res ? 'error' : 'offline')
  }
  return (
    <form className="ship" onSubmit={save}>
      <label htmlFor={`ship-${objectId}`}>{t.label}</label>
      <div className="row">
        <input id={`ship-${objectId}`} inputMode="decimal" placeholder="—" value={value} onChange={e => { setValue(e.target.value); setState('idle') }} />
        <span aria-hidden>€</span>
        <button type="submit" className="ghost-btn compact" disabled={state === 'busy'} aria-busy={state === 'busy'}>{t.save}</button>
      </div>
      <p className="hint" role="status">{state === 'saved' ? t.saved : state === 'error' ? t.invalid : state === 'offline' ? t.offline : t.hint}</p>
      <style jsx>{`
        .ship { display: flex; flex-direction: column; gap: 4px; align-items: center; font-size: 14px; }
        label { font-weight: 700; }
        .row { display: flex; gap: 6px; align-items: center; }
        input { width: 96px; min-height: 44px; padding: 0 12px; border: 1.5px solid var(--border); border-radius: var(--radius-md); font-size: 16px; font-family: inherit; }
        input:focus-visible { outline: 2px solid var(--ink); outline-offset: 1px; }
        .hint { margin: 0; font-size: var(--text-sm); color: var(--muted); max-width: 46ch; text-align: center; }
      `}</style>
    </form>
  )
}
