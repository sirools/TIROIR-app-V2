// /etudiants — entrée de l'espace étudiant : code de promotion + adresse
// e-mail → lien de connexion, sans mot de passe ni paiement.
//
// N'existe que si l'interrupteur app_settings.student_space_enabled est
// vrai (faux par défaut) : sinon 404, comme si la page n'existait pas.
//
// Le compte est créé par Supabase Auth au premier lien demandé, avec le
// code dans user_metadata.student_cohort_code ; la base revérifie le code
// à cet instant et rattache le compte à sa promotion (attach_student_cohort,
// supabase/drafts/espace_etudiant.sql). /api/etudiants/verifier ne sert
// qu'à répondre clairement avant d'envoyer l'e-mail.
import { useState, type FormEvent } from 'react'
import type { GetServerSideProps } from 'next'
import { useRouter } from 'next/router'
import StudentShell from '../../components/students/StudentShell'
import Notice from '../../components/students/Notice'
import { adminSupabase, serverSupabase, supabase } from '../../lib/supabase'
import { canSendLink, normalizeCode, normalizeEmail, shouldCreateUser, type SignupStatus } from '../../lib/students'
import { fill } from '../../locales'
import { useStudentsCopy } from '../../locales/students'

type Props = { alreadyStudent: boolean }

export const getServerSideProps: GetServerSideProps<Props> = async (ctx) => {
  ctx.res.setHeader('Cache-Control', 'private, no-store')
  const { data: settings, error } = await adminSupabase()
    .from('app_settings').select('student_space_enabled').eq('id', 1).single()
  // Colonne absente (SQL pas encore appliqué) ou interrupteur coupé.
  if (error || !settings?.student_space_enabled) return { notFound: true }

  const db = serverSupabase(ctx)
  const { data: { user } } = await db.auth.getUser()
  let alreadyStudent = false
  if (user) {
    const { data } = await db.rpc('get_my_student_status')
    alreadyStudent = !!data
  }
  return { props: { alreadyStudent } }
}

type ErrorKey = keyof ReturnType<typeof useStudentsCopy>['t']['entry']['errors']

export default function StudentEntry({ alreadyStudent }: Props) {
  const { t } = useStudentsCopy()
  const router = useRouter()
  const [code, setCode] = useState('')
  const [email, setEmail] = useState('')
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ErrorKey | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [otp, setOtp] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const cleanEmail = normalizeEmail(email)
    if (!cleanEmail) return setError('email')
    const cleanCode = normalizeCode(code)
    if (!cleanCode) return setError('code')
    if (!consent) return setError('consent')

    setBusy(true)
    try {
      const r = await fetch('/api/etudiants/verifier', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: cleanCode, email: cleanEmail }),
      })
      const { status } = (await r.json().catch(() => ({}))) as { status?: SignupStatus | 'email' | 'indisponible' }
      if (!status || status === 'indisponible') return setError('indisponible')
      if (status === 'email') return setError('email')
      if (!canSendLink(status)) return setError(status as ErrorKey)

      const { error: otpError } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: {
          shouldCreateUser: shouldCreateUser(status),
          emailRedirectTo: `${window.location.origin}/etudiants/connexion`,
          data: { student_cohort_code: cleanCode, locale: 'fr' },
        },
      })
      if (otpError) {
        console.error('[etudiants] lien', otpError.message)
        return setError('send')
      }
      setSentTo(cleanEmail)
    } catch {
      setError('indisponible')
    } finally {
      setBusy(false)
    }
  }

  // Code à 6 chiffres : utile quand l'e-mail s'ouvre sur un autre appareil
  // que celui où le lien a été demandé.
  async function verifyCode(e: FormEvent) {
    e.preventDefault()
    if (!sentTo) return
    setBusy(true)
    setError(null)
    const { error: verifyError } = await supabase.auth.verifyOtp({ email: sentTo, token: otp.trim(), type: 'email' })
    setBusy(false)
    if (verifyError) return setError('otp')
    router.push('/etudiants/atelier')
  }

  return (
    <StudentShell title={t.metaTitle} eyebrow={t.entry.eyebrow}>
      {alreadyStudent ? (
        <section className="st-card">
          <p>{t.entry.already}</p>
          <a className="st-btn" href="/etudiants/atelier">{t.entry.alreadyCta}</a>
        </section>
      ) : sentTo ? (
        <section className="st-card">
          <h1>{t.entry.sent.title}</h1>
          <p>{fill(t.entry.sent.body, { email: sentTo })}</p>
          <form onSubmit={verifyCode}>
            <label className="st-label" htmlFor="otp">{t.entry.sent.codeLabel}</label>
            <input
              id="otp" className="st-input" inputMode="numeric" autoComplete="one-time-code"
              value={otp} onChange={e => setOtp(e.target.value)} maxLength={10}
            />
            {error && <p className="st-error" role="alert">{t.entry.errors[error]}</p>}
            <button className="st-btn" type="submit" disabled={busy || otp.trim().length < 6}>{t.entry.sent.codeSubmit}</button>
          </form>
          <p style={{ marginTop: 16 }}>
            <button className="st-link" type="button" onClick={() => { setSentTo(null); setOtp(''); setError(null) }}>
              {t.entry.sent.otherEmail}
            </button>
          </p>
        </section>
      ) : (
        <section className="st-card">
          <h1>{t.entry.title}</h1>
          <p>{t.entry.intro}</p>
          <form onSubmit={submit} noValidate>
            <label className="st-label" htmlFor="code">{t.entry.codeLabel}</label>
            <input
              id="code" className="st-input st-code" value={code} onChange={e => setCode(e.target.value)}
              placeholder={t.entry.codePlaceholder} autoCapitalize="characters" autoComplete="off" spellCheck={false}
            />
            <label className="st-label" htmlFor="email">{t.entry.emailLabel}</label>
            <input
              id="email" className="st-input" type="email" value={email} onChange={e => setEmail(e.target.value)}
              placeholder={t.entry.emailPlaceholder} autoComplete="email"
            />
            <label className="st-check">
              <input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} />
              <span>{t.entry.consent}</span>
            </label>
            {error && <p className="st-error" role="alert">{t.entry.errors[error]}</p>}
            <button className="st-btn" type="submit" disabled={busy}>{busy ? t.entry.checking : t.entry.submit}</button>
          </form>
        </section>
      )}

      <Notice />
    </StudentShell>
  )
}
