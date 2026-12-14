// Page « Parler à Torix » : /parler en français, /en/talk en anglais. La
// conversation vit dans cet onglet seulement ; /api/torix renvoie la réponse au
// fil de l'eau. Une question posée à voix haute reçoit une réponse à voix haute.
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import Head from 'next/head'
import Footer from './Footer'
import Header from './Header'
import TorixOrb from './TorixOrb'
import { COPY, SITE_URL, type Lang } from './copy'
import { MAX_QUESTION, TALK, TALK_PATHS, type Problem, type TorixEvent, type Turn } from './talk'
import { canListen, listenOnce, speak, unlockSpeech } from './voice'
import v from './vitrine.module.css'
import s from './parler.module.css'

type Phase = 'idle' | 'listening' | 'thinking' | 'speaking'

export default function Parler({ lang }: { lang: Lang }) {
  const t = TALK[lang]
  const [turns, setTurns] = useState<Turn[]>([])
  const [draft, setDraft] = useState('')
  const [phase, setPhase] = useState<Phase>('idle')
  const [answer, setAnswer] = useState('')
  const [problem, setProblem] = useState<Problem | null>(null)
  const [cut, setCut] = useState(false)
  const [mic, setMic] = useState(false)
  const abort = useRef<AbortController | null>(null)
  const hush = useRef<(() => void) | null>(null)
  const end = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)

  const started = turns.length > 0
  const last = turns[turns.length - 1]
  const canRetry = phase === 'idle' && last?.role === 'user'

  useEffect(() => {
    setMic(canListen())
    return () => { abort.current?.abort(); hush.current?.() }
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
  }, [started, answer, problem])

  const fail = (reason: Problem) => { setProblem(reason); setPhase('idle') }

  async function ask(history: Turn[], aloud: boolean) {
    const controller = new AbortController()
    abort.current = controller
    setTurns(history)
    setAnswer('')
    setProblem(null)
    setCut(false)
    setPhase('thinking')
    requestAnimationFrame(() => end.current?.scrollIntoView({ block: 'end', behavior: 'instant' }))

    let text = ''
    try {
      const res = await fetch('/api/torix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ turns: history }),
        signal: controller.signal,
      })
      if (!res.ok || !res.body) return fail(res.status === 429 ? 'busy' : res.status === 503 ? 'closed' : 'failed')

      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
      let rest = ''
      let ending: string | null = null
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        const lines = (rest + value).split('\n')
        rest = lines.pop() ?? ''
        for (const line of lines) {
          const event = JSON.parse(line) as TorixEvent
          if ('text' in event) text += event.text
          else ending = event.end
        }
        setAnswer(text)
      }
      text = text.trim()
      setAnswer('')
      if (ending === 'refused') return fail('refused')
      if (!text || (ending !== 'done' && ending !== 'cut')) return fail('failed')
      setCut(ending === 'cut')
      setTurns([...history, { role: 'assistant', text }])
      if (!aloud) return setPhase('idle')
      setPhase('speaking')
      hush.current = speak(lang, text, () => { hush.current = null; setPhase('idle') })
    } catch {
      setAnswer('')
      if (!controller.signal.aborted) return fail('failed')
      // Arrêt demandé : on garde ce qui était déjà écrit.
      if (abort.current !== controller) return
      if (text.trim()) setTurns([...history, { role: 'assistant', text: text.trim() }])
      setPhase('idle')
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
    if (phase === 'thinking') abort.current?.abort()
    else hush.current?.()
    if (phase === 'listening') setPhase('idle')
  }

  function restart() {
    const current = abort.current
    abort.current = null
    current?.abort()
    hush.current?.()
    setTurns([]); setAnswer(''); setProblem(null); setCut(false); setPhase('idle')
    window.scrollTo({ top: 0, behavior: 'instant' })
  }

  const onSubmit = (e: FormEvent) => { e.preventDefault(); submit(draft) }
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(draft) }
  }

  const status = phase === 'listening' ? t.listening : phase === 'thinking' && !answer ? t.thinking : ''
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
          <TorixOrb state={phase === 'listening' ? 'listening' : phase === 'speaking' || answer ? 'speaking' : 'idle'} />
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
            {answer && <li data-role="assistant"><span className={s.who}>Torix</span><p>{answer}</p></li>}
          </ol>
        )}
        {cut && phase !== 'thinking' && <p className={s.status}>{t.cut}</p>}
        <p className={s.status} role="status">{status}</p>
        {problem && (
          <p className={s.problem} role="alert">
            {t.problems[problem]}{' '}
            {canRetry && problem !== 'refused' && <button type="button" onClick={() => void ask(turns, false)}>{t.retry}</button>}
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
