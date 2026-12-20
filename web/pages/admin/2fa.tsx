// Back-office › Second facteur (lib/adminMfa.ts).
//
// Première fois : on relie une application d'authentification (Google
// Authenticator, 1Password, Authy…) en scannant le QR code, ou en tapant la
// clé à la main. Ensuite, à chaque nouvelle session : le code à six
// chiffres. Supabase passe alors la session en « aal2 » et les gardes du
// back-office laissent entrer.
//
// Seule page admin servie sans second facteur : la garde vérifie quand même
// que le compte est admin (un inconnu reçoit un 404).
import Head from 'next/head'
import { useEffect, useRef, useState } from 'react'
import type { GetServerSideProps } from 'next'
import { requireAdminPage } from '../../lib/adminAuth'
import { adminMfaRequired, hasSecondFactor, safeAdminNext } from '../../lib/adminMfa'
import { serverSupabase, signOutEverywhere, supabase } from '../../lib/supabase'

type Props = { next: string }
type Step = 'loading' | 'start' | 'enroll' | 'verify'

/** Clé lisible par groupes de quatre, pour la saisie à la main. */
function grouped(secret: string): string {
  return secret.replace(/(.{4})/g, '$1 ').trim()
}

export default function AdminSecondFactor({ next }: Props) {
  const [step, setStep] = useState<Step>('loading')
  const [factorId, setFactorId] = useState<string | null>(null)
  const [qr, setQr] = useState<string | null>(null)
  const [secret, setSecret] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    supabase.auth.mfa.listFactors().then(({ data, error: e }) => {
      if (e) { setError('Impossible de lire les facteurs du compte. Recharge la page.'); setStep('start'); return }
      const verified = data?.totp?.[0]
      if (verified) { setFactorId(verified.id); setStep('verify') } else setStep('start')
    })
  }, [])

  useEffect(() => { if (step === 'verify' || step === 'enroll') input.current?.focus() }, [step])

  async function enroll() {
    setBusy(true); setError(null)
    // Un essai d'activation abandonné laisse un facteur non vérifié : on le retire d'abord.
    const { data: list } = await supabase.auth.mfa.listFactors()
    for (const f of list?.all ?? []) {
      if (f.factor_type === 'totp' && f.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: f.id })
    }
    const { data, error: e } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Back-office Tiroir ${new Date().toISOString().slice(0, 10)}` })
    setBusy(false)
    if (e || !data) { setError("L'activation a échoué. Réessaie dans un instant."); return }
    setFactorId(data.id); setQr(data.totp.qr_code); setSecret(data.totp.secret); setStep('enroll')
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault()
    if (!factorId) return
    const clean = code.replace(/\D/g, '')
    if (clean.length !== 6) { setError('Le code fait six chiffres.'); return }
    setBusy(true); setError(null)
    const { error: err } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: clean })
    if (err) { setBusy(false); setCode(''); setError('Code refusé. Vérifie l’heure de ton téléphone et tape le code affiché maintenant.'); input.current?.focus(); return }
    // Rechargement complet : le serveur relit la session, désormais « aal2 ».
    window.location.assign(next)
  }

  async function logout() {
    await signOutEverywhere()
    window.location.assign('/login')
  }

  const codeField = (
    <form onSubmit={verify} noValidate>
      <label htmlFor="mfa-code">Code à six chiffres</label>
      <input
        ref={input} id="mfa-code" name="code" value={code} onChange={ev => setCode(ev.target.value)}
        inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={7}
        aria-describedby={error ? 'mfa-error' : undefined} aria-invalid={!!error}
      />
      <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Vérification…' : 'Valider'}</button>
    </form>
  )

  return (
    <main className="page">
      <Head><title>Second facteur — Back-office Tiroir</title><meta name="robots" content="noindex, nofollow" /></Head>
      <h1>Second facteur</h1>

      {step === 'loading' && <p className="meta" aria-live="polite">Chargement…</p>}

      {step === 'start' && (
        <>
          <p>Le back-office demande, en plus du mot de passe, un code à six chiffres donné par une application d&apos;authentification sur ton téléphone (Google Authenticator, 1Password, Authy…). Un mot de passe volé ne suffit plus pour entrer.</p>
          <button type="button" className="btn primary" onClick={enroll} disabled={busy}>{busy ? 'Préparation…' : 'Activer le second facteur'}</button>
        </>
      )}

      {step === 'enroll' && (
        <>
          <ol className="steps">
            <li>Dans ton application d&apos;authentification, ajoute un compte et scanne ce QR code.</li>
            <li>Ou, sans appareil photo, tape cette clé à la main : <code className="secret" aria-label={`Clé : ${secret?.split('').join(' ')}`}>{secret && grouped(secret)}</code></li>
            <li>Tape ensuite le code à six chiffres que l&apos;application affiche.</li>
          </ol>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {qr && <img className="qr" src={qr} alt="QR code à scanner avec l'application d'authentification (la même clé est écrite en toutes lettres au-dessus)" width={200} height={200} />}
          {codeField}
        </>
      )}

      {step === 'verify' && (
        <>
          <p>Ouvre ton application d&apos;authentification et tape le code « Back-office Tiroir ».</p>
          {codeField}
        </>
      )}

      {error && <p id="mfa-error" className="error" role="alert">{error}</p>}

      <p className="meta help">Téléphone perdu ? Le facteur se supprime dans le tableau de bord Supabase (Authentication → Users → ton compte), puis on en active un nouveau ici.</p>
      <button type="button" className="link" onClick={logout}>Se déconnecter</button>

      <style jsx>{`
        .page { max-width: 520px; margin: 0 auto; padding: 48px 16px 64px; font-family: var(--font-body); color: var(--ink); }
        h1 { font-size: 26px; margin: 0 0 16px; }
        p { line-height: 1.5; }
        .meta { color: var(--muted); font-size: 14px; }
        .help { margin-top: 32px; }
        .steps { padding-left: 20px; line-height: 1.6; }
        .steps li { display: list-item; list-style: decimal outside; margin-bottom: 8px; }
        .secret { display: inline-block; padding: 2px 8px; border-radius: var(--radius); background: var(--surface-subtle); font-size: 15px; letter-spacing: 0.04em; word-break: break-all; }
        .qr { display: block; margin: 16px 0; border: 1px solid var(--border-light); border-radius: var(--radius); background: var(--white); }
        form { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 16px; }
        label { width: 100%; font-weight: 700; }
        input { min-height: 44px; width: 10ch; padding: 0 12px; font-size: 20px; letter-spacing: 0.2em; border: 1.5px solid var(--border); border-radius: var(--radius); }
        input:focus-visible, .btn:focus-visible, .link:focus-visible { outline: 3px solid var(--orange); outline-offset: 2px; }
        .btn { display: inline-flex; align-items: center; min-height: 44px; padding: 0 16px; border-radius: var(--radius); border: 1.5px solid var(--ink); background: var(--white); color: inherit; font-weight: 700; cursor: pointer; }
        .btn.primary { background: var(--ink); color: var(--white); }
        .btn:disabled { opacity: 0.6; cursor: default; }
        .error { color: var(--error); font-weight: 600; }
        .link { background: none; border: 0; padding: 0; color: var(--muted); text-decoration: underline; cursor: pointer; font: inherit; min-height: 44px; }
      `}</style>
    </main>
  )
}

export const getServerSideProps: GetServerSideProps<Props> = async (ctx) => {
  const guard = await requireAdminPage(ctx, { secondFactor: false })
  if (!guard.ok) return guard.result
  const next = safeAdminNext(ctx.query.next)
  // Déjà passé (ou exigence coupée) : droit à la page demandée.
  if (!adminMfaRequired() || await hasSecondFactor(serverSupabase(ctx), guard.user.id)) {
    return { redirect: { destination: next, permanent: false } }
  }
  return { props: { next } }
}
