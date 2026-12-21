// components/sales/ShowMore.tsx — « Voir plus » sous une liste de l'onglet
// Ventes (lib/shortList.ts). À placer juste après sa <ul>. Au clavier et au
// lecteur d'écran : déplier mène à la première ligne révélée, replier garde
// le bouton à l'écran.
import { useEffect, useRef } from 'react'
import { fill, useCopy } from '../../locales'
import { hiddenCount, SHORT_LIST } from '../../lib/shortList'

export default function ShowMore({ total, open, onToggle, section }: { total: number; open: boolean; onToggle: () => void; section: string }) {
  const { t: { inventory: { sales: t } } } = useCopy()
  const button = useRef<HTMLButtonElement>(null)
  const clicked = useRef(false)
  const hidden = hiddenCount(total)

  useEffect(() => {
    if (!clicked.current) return
    clicked.current = false
    if (!open) { button.current?.focus({ preventScroll: true }); button.current?.scrollIntoView({ block: 'center' }); return }
    const row = button.current?.parentElement?.previousElementSibling?.children[SHORT_LIST] as HTMLElement | undefined
    if (!row) return
    const target = row.querySelector<HTMLElement>('a[href], button:not(:disabled)') ?? row
    if (target === row) row.tabIndex = -1
    target.focus({ preventScroll: true })
  }, [open])

  if (!hidden) return null
  return (
    <div className="more">
      <button ref={button} type="button" className="ghost-btn compact" aria-expanded={open} onClick={() => { clicked.current = true; onToggle() }}>
        {open ? t.showLess : fill(t.showMore, { n: hidden })}
        <span className="sr-only"> — {section}</span>
      </button>
      <style jsx>{`
        .more { margin-top: 10px; display: flex; justify-content: center; }
        .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
      `}</style>
    </div>
  )
}
