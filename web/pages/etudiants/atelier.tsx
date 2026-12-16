// /etudiants/atelier — le TP : photographier un objet, recevoir la fiche
// proposée par l'IA, la corriger, estimer sa valeur, donner son avis.
//
// Même chaîne que l'app (mobile/app/(app)/capture) : brouillon
// (begin_draft_capture) → photos dans le stockage → chat-turn (fiche) →
// confirm_draft (objet) → estimate-value. Toute dépense d'IA passe par
// spend_ai, qui, pour un compte étudiant, ne compte que sur le quota de sa
// promotion : jamais de crédits, jamais de paiement.
//
// Ni partage, ni vente, ni abonnement ici ; et la base les refuse de toute
// façon à un compte étudiant (supabase/drafts/espace_etudiant.sql).
import { useCallback, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import type { GetServerSideProps } from 'next'
import StudentShell from '../../components/students/StudentShell'
import Notice from '../../components/students/Notice'
import { adminSupabase, serverSupabase, signOutEverywhere, supabase } from '../../lib/supabase'
import { MAX_PHOTOS, remaining, validateFeedback, type StudentStatus, type WouldUse } from '../../lib/students'
import { callFunction, toJpeg } from '../../components/students/aiClient'
import { fill } from '../../locales'
import { useStudentsCopy, type StudentsCopy } from '../../locales/students'

type ObjectRow = { id: string; title: string | null; market_value: number | null; created_at: string }

type Props =
  | { kind: 'not-student' }
  | { kind: 'closed' }
  | { kind: 'open'; status: StudentStatus; objects: ObjectRow[]; ululeUrl: string | null }

export const getServerSideProps: GetServerSideProps<Props> = async (ctx) => {
  ctx.res.setHeader('Cache-Control', 'private, no-store')
  ctx.res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  const db = serverSupabase(ctx)
  const { data: { user } } = await db.auth.getUser()
  if (!user) return { redirect: { destination: '/etudiants', permanent: false } }

  const { data: status, error } = await db.rpc('get_my_student_status')
  if (error) return { notFound: true } // SQL pas encore appliqué
  if (!status) return { props: { kind: 'not-student' } }
  const s = status as StudentStatus
  if (!s.open) return { props: { kind: 'closed' } }

  const { data: objects } = await db
    .from('objects').select('id, title, market_value, created_at')
    .order('created_at', { ascending: false }).limit(50)

  let ululeUrl: string | null = null
  if (s.show_ulule) {
    const { data: campaign } = await adminSupabase().from('ulule_campaign').select('page_url').eq('id', 1).single()
    ululeUrl = typeof campaign?.page_url === 'string' && campaign.page_url.startsWith('https://') ? campaign.page_url : null
  }
  return { props: { kind: 'open', status: s, objects: (objects ?? []) as ObjectRow[], ululeUrl } }
}

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' })
const formatEur = (n: number) =>
  new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n)

export default function Atelier(props: Props) {
  const { t } = useStudentsCopy()

  const signOut = (
    <button className="st-link" type="button" onClick={async () => { await signOutEverywhere(); window.location.assign('/etudiants') }}>
      {t.atelier.signOut}
    </button>
  )

  if (props.kind !== 'open') {
    const copy = props.kind === 'closed' ? t.closed : t.notStudent
    return (
      <StudentShell title={t.atelier.metaTitle} eyebrow={t.entry.eyebrow} aside={signOut}>
        <section className="st-card">
          <h1>{copy.title}</h1>
          <p>{copy.body}</p>
          {props.kind === 'not-student' && <a className="st-btn secondary" href="/etudiants">{t.notStudent.cta}</a>}
        </section>
      </StudentShell>
    )
  }
  return <OpenAtelier {...props} signOut={signOut} />
}

function OpenAtelier({ status: initialStatus, objects: initialObjects, ululeUrl, signOut }: Extract<Props, { kind: 'open' }> & { signOut: ReactNode }) {
  const { t } = useStudentsCopy()
  const [status, setStatus] = useState(initialStatus)
  const [objects, setObjects] = useState(initialObjects)
  const left = remaining(status)

  const refresh = useCallback(async () => {
    const [{ data: s }, { data: o }] = await Promise.all([
      supabase.rpc('get_my_student_status'),
      supabase.from('objects').select('id, title, market_value, created_at').order('created_at', { ascending: false }).limit(50),
    ])
    if (s) setStatus(s as StudentStatus)
    if (o) setObjects(o as ObjectRow[])
  }, [])

  return (
    <StudentShell title={t.atelier.metaTitle} eyebrow={t.entry.eyebrow} aside={signOut}>
      <p className="st-muted" style={{ margin: '0 4px 4px' }}>
        {fill(t.atelier.until, { cohort: status.cohort, date: formatDate(status.ends_at) })}
      </p>
      <p style={{ margin: '0 4px 14px', fontWeight: 700 }}>
        {fill(t.atelier.remaining, { analyses: left.analyses, estimates: left.estimates })}
      </p>

      <Capture t={t} onChange={refresh} />

      <section className="st-card">
        <h2>{t.atelier.listTitle}</h2>
        {objects.length === 0 ? <p className="st-muted">{t.atelier.listEmpty}</p> : (
          <ul className="list">
            {objects.map(o => (
              <li key={o.id}>
                <span>{o.title || '—'}</span>
                <span className="st-muted">{o.market_value != null ? formatEur(Number(o.market_value)) : ''}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <FeedbackForm t={t} done={status.feedback_done} ululeUrl={ululeUrl} />
      <Notice endsAt={status.ends_at} />

      <style jsx>{`
        .list { list-style: none; margin: 0; padding: 0; }
        .list li { display: flex; justify-content: space-between; gap: 12px; padding: 10px 0; border-bottom: 1px solid var(--border-light); }
        .list li:last-child { border-bottom: none; }
      `}</style>
    </StudentShell>
  )
}

// ── Cataloguer un objet ──────────────────────────────────────────

type Photo = { blob: Blob; url: string }
type Step = 'idle' | 'prepare' | 'upload' | 'analyze' | 'save' | 'done'
type Created = { id: string; title: string; description: string; attributes: Record<string, unknown>; seconds: number }
type Estimate = { market_value: number | null; value_min: number | null; value_max: number | null; confidence: string; sources: { title?: string; url?: string }[] }

function Capture({ t, onChange }: { t: StudentsCopy; onChange: () => void }) {
  const [photos, setPhotos] = useState<Photo[]>([])
  const [step, setStep] = useState<Step>('idle')
  const [error, setError] = useState<string | null>(null)
  const [created, setCreated] = useState<Created | null>(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [savedCorrection, setSavedCorrection] = useState(false)
  const [estimate, setEstimate] = useState<Estimate | null>(null)
  const [estimating, setEstimating] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const busy = step !== 'idle' && step !== 'done'

  async function addPhotos(e: ChangeEvent<HTMLInputElement>) {
    setError(null)
    const files = Array.from(e.target.files ?? []).slice(0, MAX_PHOTOS - photos.length)
    e.target.value = ''
    try {
      const added = await Promise.all(files.map(async f => {
        const blob = await toJpeg(f)
        return { blob, url: URL.createObjectURL(blob) }
      }))
      setPhotos(p => [...p, ...added])
    } catch {
      setError(t.atelier.errors.photo)
    }
  }

  function reset() {
    photos.forEach(p => URL.revokeObjectURL(p.url))
    setPhotos([]); setStep('idle'); setError(null); setCreated(null)
    setEstimate(null); setSavedCorrection(false)
  }

  async function analyze() {
    if (!photos.length) return
    setError(null)
    const started = performance.now()
    let draftId: string | null = null
    try {
      setStep('prepare')
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error('session')
      const begun = await supabase.rpc('begin_draft_capture')
      if (begun.error || !begun.data) throw new Error(begun.error?.message ?? 'draft')
      draftId = begun.data as string

      setStep('upload')
      for (let i = 0; i < photos.length; i++) {
        const path = `${user.id}/drafts/${draftId}/${Date.now()}_${i}.jpg`
        const up = await supabase.storage.from('object-images').upload(path, photos[i].blob, { contentType: 'image/jpeg', upsert: false })
        if (up.error) throw new Error(up.error.message)
        const row = await supabase.from('ai_draft_images').insert({
          draft_id: draftId, user_id: user.id, storage_path: path, zoom_path: null, mime_type: 'image/jpeg', position: i,
        })
        if (row.error) throw new Error(row.error.message)
      }

      setStep('analyze')
      const turn = await callFunction('chat-turn', { draft_id: draftId, locale: 'fr' })
      if (!turn.ok) {
        await supabase.rpc('discard_draft', { p_draft_id: draftId })
        setError(t.atelier.errors[turn.refusal])
        setStep('idle')
        onChange()
        return
      }

      setStep('save')
      const confirmed = await supabase.rpc('confirm_draft', { p_draft_id: draftId, p_collection_id: null })
      if (confirmed.error || !confirmed.data) {
        const objectsCap = confirmed.error?.message?.includes('OBJECT_QUOTA_EXCEEDED')
        setError(objectsCap ? t.atelier.errors.objects : t.atelier.errors.error)
        setStep('idle')
        return
      }
      const objectId = confirmed.data as string
      const { data: obj } = await supabase.from('objects').select('title, description, attributes').eq('id', objectId).single()
      const proposed = turn.data?.proposed_data ?? {}
      const c: Created = {
        id: objectId,
        title: obj?.title ?? proposed.title ?? '',
        description: obj?.description ?? proposed.description ?? '',
        attributes: (obj?.attributes ?? proposed.attributes ?? {}) as Record<string, unknown>,
        seconds: Math.round((performance.now() - started) / 1000),
      }
      setCreated(c); setTitle(c.title); setDescription(c.description)
      setStep('done')
      onChange()
    } catch (e) {
      console.error('[atelier]', e)
      if (draftId) await supabase.rpc('discard_draft', { p_draft_id: draftId })
      setError(t.atelier.errors.error)
      setStep('idle')
    }
  }

  async function saveCorrection(e: FormEvent) {
    e.preventDefault()
    if (!created) return
    const { error: upError } = await supabase.from('objects')
      .update({ title: title.trim() || created.title, description: description.trim() || null })
      .eq('id', created.id)
    if (upError) { setError(t.atelier.errors.error); return }
    setSavedCorrection(true)
    onChange()
  }

  async function runEstimate() {
    if (!created) return
    setEstimating(true); setError(null)
    const r = await callFunction('estimate-value', { object_id: created.id })
    setEstimating(false)
    if (!r.ok) { setError(t.atelier.errors[r.refusal]); onChange(); return }
    setEstimate(r.data as Estimate)
    onChange()
  }

  const attrs = created ? Object.entries(created.attributes).filter(([, v]) => v !== null && v !== '' && typeof v !== 'object') : []
  const confidence = estimate?.confidence as keyof StudentsCopy['atelier']['confidence'] | undefined

  return (
    <section className="st-card">
      <h2>{t.atelier.newTitle}</h2>
      {!created && (
        <>
          <p className="st-muted">{t.atelier.newHelp}</p>
          {photos.length > 0 && (
            <div className="thumbs">
              {photos.map((p, i) => (
                <figure key={p.url}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt="" />
                  {!busy && (
                    <button type="button" className="st-link" onClick={() => {
                      URL.revokeObjectURL(p.url); setPhotos(ps => ps.filter((_, j) => j !== i))
                    }}>{t.atelier.remove}</button>
                  )}
                </figure>
              ))}
            </div>
          )}
          <input ref={input} type="file" accept="image/*" capture="environment" multiple={MAX_PHOTOS > 1} hidden style={{ display: 'none' }} onChange={addPhotos} />
          {photos.length < MAX_PHOTOS && !busy && (
            <button type="button" className="st-btn secondary" onClick={() => input.current?.click()}>
              {t.atelier.pick}
            </button>
          )}
          {photos.length > 0 && (
            <button type="button" className="st-btn" disabled={busy} onClick={analyze}>
              {busy ? t.atelier.steps[step as keyof StudentsCopy['atelier']['steps']] : t.atelier.analyze}
            </button>
          )}
        </>
      )}

      {created && (
        <>
          <p className="st-ok">{fill(t.atelier.elapsed, { s: created.seconds })}</p>
          <h2 style={{ marginTop: 18 }}>{t.atelier.proposal}</h2>
          <form onSubmit={saveCorrection}>
            <label className="st-label" htmlFor="title">{t.atelier.titleLabel}</label>
            <input id="title" className="st-input" value={title} onChange={e => { setTitle(e.target.value); setSavedCorrection(false) }} />
            <label className="st-label" htmlFor="description">{t.atelier.descriptionLabel}</label>
            <textarea id="description" className="st-input" value={description} onChange={e => { setDescription(e.target.value); setSavedCorrection(false) }} />
            {attrs.length > 0 && (
              <>
                <p className="st-label">{t.atelier.attributes}</p>
                <dl className="attrs">
                  {attrs.map(([k, v]) => (<div key={k}><dt>{k}</dt><dd>{String(v)}</dd></div>))}
                </dl>
              </>
            )}
            <button className="st-btn secondary" type="submit">{t.atelier.saveCorrection}</button>
            {savedCorrection && <p className="st-ok">{t.atelier.saved}</p>}
          </form>

          {!estimate && (
            <button type="button" className="st-btn" disabled={estimating} onClick={runEstimate}>
              {estimating ? t.atelier.estimating : t.atelier.estimate}
            </button>
          )}
          {estimate && (
            <div className="st-ok">
              {estimate.market_value != null ? (
                <p style={{ margin: 0 }}>
                  {fill(t.atelier.estimateResult, {
                    value: formatEur(estimate.market_value),
                    min: estimate.value_min != null ? formatEur(estimate.value_min) : '—',
                    max: estimate.value_max != null ? formatEur(estimate.value_max) : '—',
                  })}
                  {confidence && t.atelier.confidence[confidence] ? ` · ${t.atelier.confidence[confidence]}` : ''}
                </p>
              ) : <p style={{ margin: 0 }}>{t.atelier.estimateNone}</p>}
              {estimate.sources?.length > 0 && (
                <details style={{ marginTop: 8 }}>
                  <summary>{t.atelier.sources}</summary>
                  <ul>
                    {estimate.sources.slice(0, 8).map((s, i) => (
                      <li key={i}>{s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer">{s.title || s.url}</a> : s.title}</li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          )}
          <button type="button" className="st-btn secondary" onClick={reset}>{t.atelier.another}</button>
        </>
      )}

      {error && <p className="st-error" role="alert">{error}</p>}

      <style jsx>{`
        .thumbs { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 220px)); gap: 10px; margin: 12px 0 4px; }
        figure { margin: 0; text-align: center; }
        figure img { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 12px; display: block; margin-bottom: 4px; }
        .attrs { display: grid; gap: 6px; margin: 0; }
        .attrs div { display: flex; justify-content: space-between; gap: 12px; font-size: 14px; border-bottom: 1px solid var(--border-light); padding-bottom: 4px; }
        .attrs dt { color: var(--muted); }
        .attrs dd { margin: 0; text-align: right; }
      `}</style>
    </section>
  )
}

// ── Retour de fin de parcours ────────────────────────────────────

function Scale({ name, value, onChange, label }: { name: string; value: number | null; onChange: (n: number) => void; label: string }) {
  return (
    <fieldset className="scale">
      <legend className="st-label">{label}</legend>
      {[1, 2, 3, 4, 5].map(n => (
        <label key={n}>
          <input type="radio" name={name} checked={value === n} onChange={() => onChange(n)} />
          <span>{n}</span>
        </label>
      ))}
      <style jsx>{`
        .scale { border: none; padding: 0; margin: 0; display: flex; gap: 8px; flex-wrap: wrap; }
        .scale legend { width: 100%; }
        label { display: inline-flex; }
        input { position: absolute; opacity: 0; pointer-events: none; }
        span { display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; border-radius: 12px; border: 1px solid var(--border); font-weight: 700; cursor: pointer; }
        input:checked + span { background: var(--orange); border-color: var(--orange); color: var(--white); }
        input:focus-visible + span { outline: 2px solid var(--orange-700); outline-offset: 2px; }
      `}</style>
    </fieldset>
  )
}

function FeedbackForm({ t, done, ululeUrl }: { t: StudentsCopy; done: boolean; ululeUrl: string | null }) {
  const [ease, setEase] = useState<number | null>(null)
  const [accuracy, setAccuracy] = useState<number | null>(null)
  const [wouldUse, setWouldUse] = useState<WouldUse | null>(null)
  const [comment, setComment] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>(done ? 'sent' : 'idle')
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const f = validateFeedback({ ease: ease ?? undefined, accuracy: accuracy ?? undefined, wouldUse: wouldUse ?? undefined, comment })
    if (!f) return setError(t.feedback.missing)
    setError(null); setState('sending')
    const { data, error: rpcError } = await supabase.rpc('submit_student_feedback', {
      p_ease: f.ease, p_accuracy: f.accuracy, p_would_use: f.wouldUse, p_comment: f.comment,
    })
    if (rpcError || data !== true) { setError(t.feedback.error); setState('idle'); return }
    setState('sent')
  }

  return (
    <section className="st-card">
      <h2>{t.feedback.title}</h2>
      <p className="st-muted">{t.feedback.intro}</p>
      <form onSubmit={submit}>
        <Scale name="ease" value={ease} onChange={setEase} label={t.feedback.ease} />
        <Scale name="accuracy" value={accuracy} onChange={setAccuracy} label={t.feedback.accuracy} />
        <p className="st-muted" style={{ marginTop: 6 }}>{t.feedback.scale}</p>
        <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
          <legend className="st-label">{t.feedback.wouldUse}</legend>
          {(['oui', 'peut-etre', 'non'] as const).map(v => (
            <label key={v} className="st-check" style={{ marginTop: 6 }}>
              <input type="radio" name="wouldUse" checked={wouldUse === v} onChange={() => setWouldUse(v)} />
              <span>{t.feedback.wouldUseOptions[v]}</span>
            </label>
          ))}
        </fieldset>
        <label className="st-label" htmlFor="comment">{t.feedback.comment}</label>
        <textarea id="comment" className="st-input" value={comment} maxLength={2000} onChange={e => setComment(e.target.value)} />
        {error && <p className="st-error" role="alert">{error}</p>}
        {state === 'sent' && <p className="st-ok">{t.feedback.thanks}</p>}
        <button className="st-btn" type="submit" disabled={state === 'sending'}>{t.feedback.submit}</button>
      </form>
      {state === 'sent' && ululeUrl && (
        <p style={{ marginTop: 16 }}>
          {t.feedback.ulule}{' '}
          <a href={ululeUrl} target="_blank" rel="noopener noreferrer">{t.feedback.ululeCta}</a>
        </p>
      )}
    </section>
  )
}
