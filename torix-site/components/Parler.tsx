// Page « Parler à Torix » : /parler en français, /en/talk en anglais. La
// conversation vit dans cet onglet seulement : le modèle (moteur/) y répond
// lui-même, sans serveur. Une question posée à voix haute reçoit une réponse à voix haute.
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import Head from 'next/head'
import Footer from './Footer'
import Header from './Header'
import TorixOrb from './TorixOrb'
import { COPY, SITE_URL, type Lang } from './copy'
import { MAX_QUESTION, TALK, TALK_PATHS, type Problem, type Turn } from './talk'
import type { repondre } from '../moteur'
import { canListen, listenOnce, speak, unlockSpeech } from './voice'
import v from './vitrine.module.css'
import s from './parler.module.css'

type Phase = 'idle' | 'listening' | 'thinking' | 'speaking'

export default function Parler({ lang }: { lang: Lang }) {
  const t = TALK[lang]
  const [turns, setTurns] = useState<Turn[]>([])
  const [draft, setDraft] = useState('')
  const [phase, setPhase] = useState<Phase>('idle')
  const [problem, setProblem] = useState<Problem | null>(null)
  const [mic, setMic] = useState(false)
  const model = useRef<typeof repondre | null>(null)
  const latest = useRef(0)
  const hush = useRef<(() => void) | null>(null)
  const end = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)

  const started = turns.length > 0
  const last = turns[turns.length - 1]
  const canRetry = phase === 'idle' && last?.role === 'user'

  useEffect(() => {
    setMic(canListen())
    // Chargé d'avance : ensuite, la page répond même sans connexion.
    load().catch(() => {})
    return () => { latest.current = -1; hush.current?.() }
  }, [])

  // Le champ grandit avec le texte, jusqu'à la hauteur fixée en CSS.
  useEffect(() => {
    const el = field.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [draft])

  // Suit la réponse, sauf si le visiteur est remonté lire plus haut.
  useEffect(() => {
    const el = end.current
    if (started && el && el.getBoundingClientRect().top < window.innerHeight + 160) el.scrollIntoView({ block: 'end', behavior: 'instant' })
  }, [started, turns, problem])

  const fail = (reason: Problem) => { setProblem(reason); setPhase('idle') }

  async function load() {
    model.current ??= (await import('../moteur')).repondre
    return model.current
  }

  async function ask(history: Turn[], aloud: boolean) {
    const id = ++latest.current
    setTurns(history)
    setProblem(null)
    setPhase('thinking')
    try {
      const text = (await load())(history, lang)
      if (latest.current !== id) return
      setTurns([...history, { role: 'assistant', text }])
      if (!aloud) return setPhase('idle')
      setPhase('speaking')
      hush.current = speak(lang, text, () => { hush.current = null; setPhase('idle') })
    } catch {
      if (latest.current === id) fail('failed')
    }
  }

  function submit(text: string, aloud = false) {
    const question = text.trim().slice(0, MAX_QUESTION)
    if (!question || phase === 'thinking') return
    hush.current?.()
    setDraft('')
    // Une question restée sans réponse est remplacée par la nouvelle.
    const base = last?.role === 'user' ? turns.slice(0, -1) : turns
    void ask([...base, { role: 'user', text: question }], aloud)
  }

  function listen() {
    unlockSpeech()
    setProblem(null)
    setPhase('listening')
    let heard = false
    hush.current = listenOnce(lang, {
      onResult: text => { heard = true; submit(text, true) },
      onError: reason => { heard = true; fail(reason === 'failed' ? 'micFailed' : reason) },
      onEnd: () => { if (!heard) setPhase('idle') },
    })
  }

  function stop() {
    latest.current++
    hush.current?.()
    setPhase('idle')
  }

  function restart() {
    latest.current++
    hush.current?.()
    setTurns([]); setProblem(null); setPhase('idle')
    window.scrollTo({ top: 0, behavior: 'instant' })
  }

  const onSubmit = (e: FormEvent) => { e.preventDefault(); submit(draft) }
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(draft) }
  }

  const status = phase === 'listening' ? t.listening : phase === 'thinking' ? t.thinking : ''
  return (
    <>
      <Head>
        <title>{t.title}</title>
        <meta name="description" content={t.description} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta property="og:title" content={t.title} />
        <meta property="og:description" content={t.description} />
        <meta property="og:url" content={SITE_URL + TALK_PATHS[lang]} />
        <meta property="og:locale" content={lang === 'fr' ? 'fr_FR' : 'en_US'} />
        <link rel="canonical" href={SITE_URL + TALK_PATHS[lang]} />
        <link rel="alternate" hrefLang="fr" href={SITE_URL + TALK_PATHS.fr} />
        <link rel="alternate" hrefLang="en" href={SITE_URL + TALK_PATHS.en} />
        <link rel="alternate" hrefLang="x-default" href={SITE_URL + TALK_PATHS.en} />
      </Head>
      <a className={v.skip} href="#question">{COPY[lang].skip}</a>
      <Header t={COPY[lang]} lang={lang} page={TALK_PATHS} />

      <main className={s.room} data-started={started || undefined}>
        <div className={s.orb}>
          <TorixOrb state={phase === 'listening' ? 'listening' : phase === 'speaking' ? 'speaking' : 'idle'} />
        </div>
        <h1 className={s.heading}>{t.heading} <span className={s.beta}>{t.beta}</span></h1>
        {!started && (
          <>
            <p className={s.lead}>{t.lead}</p>
            <ul className={s.starters}>
              {t.starters.map(q => <li key={q}><button type="button" onClick={() => submit(q)}>{q}</button></li>)}
            </ul>
          </>
        )}

        {started && (
          <ol className={s.thread}>
            {turns.map((turn, i) => (
              <li key={i} data-role={turn.role}>
                <span className={s.who}>{turn.role === 'user' ? t.you : 'Torix'}</span>
                <p>{turn.text}</p>
              </li>
            ))}
          </ol>
        )}
        <p className={s.status} role="status">{status}</p>
        {problem && (
          <p className={s.problem} role="alert">
            {t.problems[problem]}{' '}
            {canRetry && <button type="button" onClick={() => void ask(turns, false)}>{t.retry}</button>}
          </p>
        )}
        {/* Réponse complète, lue une seule fois par les lecteurs d'écran. */}
        <p className={s.srOnly} aria-live="polite">{last?.role === 'assistant' && phase !== 'speaking' ? last.text : ''}</p>
        <div ref={end} className={s.end} />

        <form className={s.composer} onSubmit={onSubmit}>
          <div className={s.box}>
            <textarea
              ref={field} id="question" rows={1} value={draft} maxLength={MAX_QUESTION}
              aria-label={t.placeholder} placeholder={t.placeholder} enterKeyHint="send"
              onChange={e => setDraft(e.target.value)} onKeyDown={onKeyDown}
            />
            {phase !== 'idle'
              ? <button type="button" onClick={stop}>{phase === 'speaking' ? t.quiet : t.stop}</button>
              : mic && !draft.trim()
                ? <button type="button" onClick={listen}>{t.speak}</button>
                : <button type="submit" disabled={!draft.trim()}>{t.send}</button>}
          </div>
        </form>
        {started && <button type="button" className={s.restart} onClick={restart}>{t.restart}</button>}
        <p className={s.note}>{t.note}</p>
      </main>
      <Footer lang={lang} />
    </>
  )
}
