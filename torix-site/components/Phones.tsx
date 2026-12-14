// Les deux téléphones de la page Appareils, dessinés en CSS. Ils partagent la
// même conversation : une touche pressée à gauche répond aussi à droite.
import { useState, type KeyboardEvent } from 'react'
import type { DevicesCopy } from './devices'
import s from './devices.module.css'

const KEYS: [key: string, letters: string][] = [
  ['1', ''], ['2', 'abc'], ['3', 'def'],
  ['4', 'ghi'], ['5', 'jkl'], ['6', 'mno'],
  ['7', 'pqrs'], ['8', 'tuv'], ['9', 'wxyz'],
  ['*', ''], ['0', ''], ['#', ''],
]

export default function Phones({ t }: { t: DevicesCopy['demo'] }) {
  const [chosen, setChosen] = useState<number | null>(null)
  const [wrong, setWrong] = useState(false)
  const item = chosen === null ? null : t.items[chosen]

  function press(key: string) {
    const index = Number(key) - 1
    const known = Number.isInteger(index) && index >= 0 && index < t.items.length
    if (known) setChosen(index)
    if (key === '0' || key === 'end') setChosen(null)
    setWrong(!known && !['0', 'end', 'call'].includes(key))
  }
  // Le pavé numérique du clavier marche aussi, quand la démonstration a le focus.
  function onKeyDown(e: KeyboardEvent) {
    if (!e.metaKey && !e.ctrlKey && !e.altKey && /^[0-9*#]$/.test(e.key)) press(e.key)
  }

  return (
    <div className={s.demo} onKeyDown={onKeyDown}>
      <p className={s.hint}>{t.hint}</p>
      <div className={s.phones}>
        <div className={s.flip} role="group" aria-label={t.flip}>
          <div className={s.lid}>
            <span className={s.earpiece} />
            <div className={s.lcd} aria-hidden="true">
              <p className={s.lcdBar}><span>Torix</span><span>▮▮▮</span></p>
              {wrong ? <p className={s.lcdText}>{t.wrong}</p>
                : item ? <><p className={s.lcdText}>{item.answer}</p><p className={s.lcdBack}>{t.back}</p></>
                  : <ol className={s.lcdMenu}>{t.items.map((m, i) => <li key={m.short}><b>{i + 1}</b> {m.short}</li>)}</ol>}
            </div>
          </div>
          <div className={s.hinge} />
          <div className={s.base}>
            <div className={s.callRow}>
              <button type="button" className={s.call} aria-label={t.call} onClick={() => press('call')}><Handset /></button>
              <button type="button" className={s.end} aria-label={t.end} onClick={() => press('end')}><Handset /></button>
            </div>
            <div className={s.keypad}>
              {KEYS.map(([key, letters]) => {
                const entry = t.items[Number(key) - 1]
                return (
                  <button key={key} type="button" className={s.key} data-live={entry ? true : undefined}
                    aria-label={entry ? `${key} : ${entry.question}` : key === '0' ? t.back : key} onClick={() => press(key)}>
                    {key}<small aria-hidden="true">{letters}</small>
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        <div className={s.smart} role="group" aria-label={t.smart}>
          <div className={s.screen}>
            <span className={s.island} />
            <p className={s.smartName}>Torix</p>
            <div className={s.chat} aria-hidden="true">
              {item ? <><p className={s.mine} key={`q${chosen}`}>{item.question}</p><p className={s.theirs} key={`a${chosen}`}>{item.answer}</p></>
                : <p className={s.theirs}>{t.ready}</p>}
            </div>
            <div className={s.chips}>
              {t.items.map((m, i) => (
                <button key={m.short} type="button" aria-pressed={chosen === i} onClick={() => press(String(i + 1))}>{m.question}</button>
              ))}
            </div>
            <span className={s.homeBar} />
          </div>
        </div>
      </div>
      <p className={s.srOnly} role="status">{wrong ? t.wrong : item ? `Torix : ${item.answer}` : ''}</p>
      <p className={s.demoNote}>{t.note}</p>
    </div>
  )
}

function Handset() {
  return <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z" /></svg>
}
