// components/sales/SaleEditField.tsx — un champ de la fiche de vente,
// modifiable sur place par le vendeur : « Modifier », la saisie, puis
// « Enregistrer ». L'écriture va directement sur l'objet
// (pages/api/objects/sale-edit.ts), sans brouillon ; la page se recharge
// ensuite depuis le serveur, comme la voit un acheteur.
import { useRouter } from 'next/router'
import { useState, type ReactNode } from 'react'
import { useCopy } from '../../locales'
import type { SaleEditField as Field } from '../../lib/saleEdit'

type Props = {
  objectId: string
  field: Field
  /** Valeur de départ dans la saisie (texte brut, ou le prix en chiffres). */
  initial: string
  label: string
  /** Champ figé (enchère, offre acceptée) : la raison s'affiche à la place du bouton. */
  lockedReason?: string | null
  multiline?: boolean
  /** Le rendu normal du champ, celui de l'acheteur. */
  children: ReactNode
}

export default function SaleEditField({ objectId, field, initial, label, lockedReason = null, multiline = false, children }: Props) {
  const { t: { share: { sale: { edit: t } } } } = useCopy()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  async function save() {
    if (busy) return
    setBusy(true)
    setFailure(null)
    try {
      const res = await fetch('/api/objects/sale-edit', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ objectId, field, value }),
      })
      const data = await res.json().catch(() => ({})) as { error?: string }
      if (!res.ok) {
        setFailure((t.errors as Record<string, string>)[data.error ?? ''] ?? t.errors.generic)
        setBusy(false)
        return
      }
      await router.replace(router.asPath, undefined, { scroll: false })
      setOpen(false)
    } catch {
      setFailure(t.errors.generic)
    }
    setBusy(false)
  }

  if (!open) {
    return (
      <div className="field">
        <div className="shown">{children}</div>
        {lockedReason
          ? <p className="locked">🔒 {lockedReason}</p>
          : <button type="button" className="edit" onClick={() => { setValue(initial); setFailure(null); setOpen(true) }} aria-label={`${t.edit} : ${label}`}>✎ {t.edit}</button>}
        <style jsx>{`${styles}`}</style>
      </div>
    )
  }

  const id = `edit-${field}`
  return (
    <div className="field editing">
      <label htmlFor={id} className="lbl">{label}</label>
      {multiline
        ? <textarea id={id} rows={6} value={value} onChange={e => setValue(e.target.value)} autoFocus />
        : <input id={id} value={value} inputMode={field === 'price' ? 'decimal' : undefined} onChange={e => setValue(e.target.value)} autoFocus
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void save() } if (e.key === 'Escape') setOpen(false) }} />}
      {field === 'price' && <p className="hint">{t.priceHint}</p>}
      {failure && <p className="err" role="alert">{failure}</p>}
      <div className="row">
        <button type="button" className="save" onClick={save} disabled={busy}>{busy ? t.saving : t.save}</button>
        <button type="button" className="cancel" onClick={() => setOpen(false)} disabled={busy}>{t.cancel}</button>
      </div>
      <style jsx>{`${styles}`}</style>
    </div>
  )
}

// Feuille passée en gabarit (`${styles}`) : styled-jsx lui donne sa propre
// portée. Passée telle quelle ({styles}), elle prenait la portée partagée
// « jsx-undefined » : deux composants s'écrasaient et la page perdait sa mise en page.
const styles = `
  .field { position: relative; border: 1px dashed var(--orange); border-radius: 12px; padding: 8px 10px; margin: 0 0 12px; }
  .shown { min-width: 0; }
  .edit { margin-top: 6px; padding: 4px 10px; border-radius: 8px; border: 1px solid var(--orange); background: var(--white); color: var(--orange); font-size: 13px; font-weight: 700; cursor: pointer; }
  .edit:hover { background: var(--orange); color: var(--white); }
  .edit:focus-visible { outline: 2px solid var(--orange); outline-offset: 2px; }
  .locked { margin: 6px 0 0; font-size: 12px; color: var(--muted); }
  .editing { border-style: solid; background: var(--white); }
  .lbl { display: block; font-size: 12px; font-weight: 700; color: var(--muted); margin-bottom: 4px; text-transform: uppercase; letter-spacing: 0.02em; }
  input, textarea { width: 100%; box-sizing: border-box; padding: 8px 10px; border: 1px solid var(--border-light); border-radius: 8px; font: inherit; font-size: 15px; }
  textarea { resize: vertical; }
  .hint { margin: 4px 0 0; font-size: 12px; color: var(--muted); }
  .err { margin: 6px 0 0; font-size: 13px; color: var(--error); }
  .row { display: flex; gap: 8px; margin-top: 8px; }
  .save { padding: 6px 14px; border-radius: 8px; border: none; background: var(--orange); color: var(--white); font-weight: 700; cursor: pointer; }
  .save:disabled { opacity: 0.6; cursor: default; }
  .cancel { padding: 6px 14px; border-radius: 8px; border: 1px solid var(--border-light); background: var(--white); color: var(--ink); cursor: pointer; }
`
