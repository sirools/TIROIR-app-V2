// Back-office « bac à sable » (atelier Gobelins, pré-prod seulement) :
// quotas, e-mails et simulation, sur la copie de l'étudiant. Rien de ce
// qu'il fait ici ne touche app_settings ni n'envoie un e-mail.
// Garde : lib/sandboxAccessServer.ts. Conception : strategie/backoffice-bac-a-sable.md.
import type { GetServerSideProps } from 'next'
import { useMemo, useState } from 'react'
import { useRouter } from 'next/router'
import { adminSupabase } from '../../lib/supabase'
import { adminNavFor, type AdminNav } from '../../lib/adminNav'
import { requireSandboxPage } from '../../lib/sandboxAccessServer'
import {
  APP_SETTINGS_COLUMNS, DEFAULT_SIM, computeSimulation, fmtInt, fmtMoney, fmtPct, normalizeAppSettings,
  type AppSettings, type SimMode, type SimulationInputs,
} from '../../lib/adminSimulation'
import { mergeSandboxSettings, sandboxSettingsPatch, type SandboxSettings } from '../../lib/sandboxBackoffice'
import { SANDBOX_EMAIL_TEMPLATES } from '../../lib/sandboxEmails'

type LogEntry = { id: number; template: string; subject: string; recipient_masked: string; decision: 'drop' | 'send' | 'redirect'; created_at: string }
type Template = { key: string; label: string; when: string }

interface Props {
  adminNav: AdminNav
  isAdmin: boolean
  ready: boolean
  base: AppSettings
  copy: SandboxSettings
  log: LogEntry[]
  templates: Template[]
}

export const getServerSideProps: GetServerSideProps<Props> = async (ctx) => {
  const guard = await requireSandboxPage(ctx)
  if (!guard.ok) return guard.result as never
  const db = adminSupabase()
  const [{ data: appSettings }, settingsRow, logRows] = await Promise.all([
    db.from('app_settings').select(APP_SETTINGS_COLUMNS).eq('id', 1).single(),
    db.from('sandbox_settings').select('settings').eq('user_id', guard.user.id).maybeSingle(),
    db.from('sandbox_email_log').select('id, template, subject, recipient_masked, decision, created_at')
      .eq('user_id', guard.user.id).order('created_at', { ascending: false }).limit(50),
  ])
  const checked = sandboxSettingsPatch(settingsRow.data?.settings ?? {})
  return {
    props: {
      adminNav: adminNavFor(guard.user, guard.isAdmin, { isSandbox: true }),
      isAdmin: guard.isAdmin,
      // SQL du bac à sable pas encore appliqué (un admin peut tout de même ouvrir la page).
      ready: !settingsRow.error && !logRows.error,
      base: normalizeAppSettings(appSettings),
      copy: checked.ok ? checked.settings : {},
      log: (logRows.data ?? []) as LogEntry[],
      templates: SANDBOX_EMAIL_TEMPLATES.map(({ key, label, when }) => ({ key, label, when })),
    },
  }
}

type Tab = 'quotas' | 'emails' | 'simulation'
const TABS: { key: Tab; label: string }[] = [
  { key: 'quotas', label: 'Quotas' },
  { key: 'emails', label: 'E-mails' },
  { key: 'simulation', label: 'Simulation' },
]

export default function BacASable({ isAdmin, ready, base, copy, log, templates }: Props) {
  const [tab, setTab] = useState<Tab>('quotas')
  const [saved, setSaved] = useState<SandboxSettings>(copy)
  const settings = useMemo(() => mergeSandboxSettings(base, saved), [base, saved])
  return (
    <main className="page sab">
      <h1>Bac à sable</h1>
      <p className="banner">
        Pré-prod : données fictives. Ce que tu règles ici ne touche que <b>ta copie</b> des réglages,
        et <b>aucun e-mail ne part</b>.{isAdmin && ' (Vue admin : ta copie à toi, comme un étudiant.)'}
      </p>
      {!ready && <p className="message">Appliquer d’abord <code>supabase/drafts/backoffice_bac_a_sable.sql</code> sur la pré-prod.</p>}
      <nav className="tabs" role="tablist">
        {TABS.map(t => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} className={tab === t.key ? 'on' : ''} onClick={() => setTab(t.key)}>{t.label}</button>
        ))}
      </nav>
      {tab === 'quotas' && <QuotasTab base={base} saved={saved} onSaved={setSaved} />}
      {tab === 'emails' && <EmailsTab templates={templates} initialLog={log} />}
      {tab === 'simulation' && <SimulationTab settings={settings} />}
      <style jsx global>{`
        .sab { max-width: 960px; }
        .sab h1 { margin-bottom: 8px; }
        .sab h2 { font-size: 18px; margin: 24px 0 6px; }
        .sab .banner { background: var(--beige-2); border-left: 4px solid var(--orange); padding: 10px 14px; border-radius: 8px; }
        .sab .message { background: var(--beige-2); padding: 10px 12px; border-radius: 8px; }
        .sab .note { color: var(--muted); font-size: 13px; }
        .sab .warn { color: var(--error); font-size: 14px; }
        .sab code { background: var(--beige-2); padding: 1px 4px; border-radius: 4px; font-size: 12px; }
        .sab .tabs { display: flex; gap: 8px; margin: 20px 0 8px; border-bottom: 1px solid var(--border-light); }
        .sab .tabs button { margin: 0; border: 0; border-bottom: 3px solid transparent; border-radius: 0; background: none; padding: 10px 12px; font-weight: 600; color: var(--muted); }
        .sab .tabs button.on { color: var(--ink); border-bottom-color: var(--orange); }
        .sab .box { border: 1px solid var(--border-light); border-radius: 12px; padding: 4px 16px 12px; }
        .sab .field { display: grid; grid-template-columns: 1fr 140px; gap: 12px; align-items: center; padding: 10px 0; border-bottom: 1px solid var(--border-light); }
        .sab .field:last-child { border-bottom: 0; }
        .sab .field small { display: block; color: var(--muted); font-size: 12px; }
        .sab .field input, .sab select { width: 100%; padding: 8px 10px; border: 1px solid var(--border); border-radius: 8px; font: inherit; box-sizing: border-box; background: var(--white); color: var(--ink); }
        .sab .field input.changed { border-color: var(--orange); }
        .sab button { margin-top: 10px; padding: 10px 14px; border: 1px solid var(--border); border-radius: 8px; background: var(--white); color: var(--ink); font: inherit; cursor: pointer; }
        .sab button:disabled { opacity: 0.5; cursor: default; }
        .sab button.primary { background: var(--orange); border-color: var(--orange); color: var(--white); }
        .sab .row button.on { border-color: var(--orange); color: var(--orange); font-weight: 600; }
        .sab .row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
        .sab .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; margin-top: 12px; }
        .sab .card { border: 1px solid var(--border-light); border-radius: 12px; padding: 12px 14px; display: flex; flex-direction: column; gap: 4px; }
        .sab .card span, .sab .card small { color: var(--muted); font-size: 13px; }
        .sab .card b { font-size: 22px; }
        .sab .card.rentable b { color: var(--green, #2d5016); }
        .sab .card.fragile b { color: var(--orange); }
        .sab .card.deficitaire b { color: var(--error); }
        .sab .scroll { overflow-x: auto; }
        .sab table { width: 100%; border-collapse: collapse; font-size: 14px; margin-top: 8px; }
        .sab th, .sab td { text-align: left; padding: 8px; border-bottom: 1px solid var(--border-light); }
        .sab th { color: var(--muted); font-weight: 600; white-space: nowrap; }
        .sab .templates { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; }
        .sab .templates button { margin: 0; text-align: left; }
        .sab .templates button.on { border-color: var(--orange); box-shadow: 0 0 0 1px var(--orange); }
        .sab .templates small { display: block; color: var(--muted); font-size: 12px; margin-top: 4px; }
        .sab iframe { width: 100%; height: 420px; border: 1px solid var(--border-light); border-radius: 12px; background: var(--white); margin-top: 12px; }
        .sab pre { white-space: pre-wrap; background: var(--beige-2); padding: 12px; border-radius: 8px; font-size: 13px; }
        .sab .grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(380px, 1fr)); gap: 0 24px; }
        .sab .grid2 .field { grid-template-columns: 1fr 110px; }
        .sab ul.alerts { padding-left: 18px; }
        .sab ul.alerts li { margin: 4px 0; }
        .sab .bad { color: var(--error); }
      `}</style>
    </main>
  )
}

// ── Quotas ─────────────────────────────────────────────────────────────

type FieldDef = { key: keyof SandboxSettings & keyof AppSettings; label: string; hint?: string; step?: number }
const GROUPS: { title: string; fields: FieldDef[] }[] = [
  { title: 'Plan gratuit', fields: [
    { key: 'free_ai_quota_monthly', label: 'Analyses IA / mois' },
    { key: 'free_objects_max', label: 'Objets max' },
    { key: 'free_photos_per_object', label: 'Photos par objet' },
    { key: 'free_value_estimate_monthly', label: 'Estimations de valeur / mois', hint: 'La fonction la plus chère : modèle + recherche web.' },
    { key: 'max_collections_per_account', label: 'Collections max par compte', hint: 'Tous plans confondus.' },
  ] },
  { title: 'Premium', fields: [
    { key: 'premium_ai_quota_monthly', label: 'Analyses IA / mois' },
    { key: 'premium_photo_enhance_quota_monthly', label: 'Retouches photo IA / mois' },
    { key: 'premium_value_estimate_monthly', label: 'Estimations de valeur / mois' },
  ] },
  { title: 'Pro', fields: [
    { key: 'pro_ai_quota_monthly', label: 'Analyses IA / mois' },
    { key: 'pro_photo_enhance_quota_monthly', label: 'Retouches photo IA / mois' },
    { key: 'pro_value_estimate_monthly', label: 'Estimations de valeur / mois' },
  ] },
  { title: 'Assistant et coûts estimés', fields: [
    { key: 'assistant_daily_messages', label: 'Messages à l’assistant / jour' },
    { key: 'estimated_cost_per_ai_analysis_usd', label: 'Coût d’une analyse IA ($)', step: 0.001 },
    { key: 'estimated_cost_per_photo_enhance_usd', label: 'Coût d’une retouche photo ($)', step: 0.001 },
  ] },
]

/** Coût d'une estimation de valeur : hypothèse de la simulation (Sonnet + recherche web). */
const ESTIMATE_USD = DEFAULT_SIM.costValueEstimateUsd
const usd = (n: number) => `${n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`

function QuotasTab({ base, saved, onSaved }: { base: AppSettings; saved: SandboxSettings; onSaved: (s: SandboxSettings) => void }) {
  const router = useRouter()
  const [draft, setDraft] = useState<AppSettings>(mergeSandboxSettings(base, saved))
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const changes = (): SandboxSettings => {
    const out: SandboxSettings = {}
    for (const g of GROUPS) for (const f of g.fields) if (draft[f.key] !== base[f.key]) out[f.key] = draft[f.key] as number
    return out
  }
  const send = async (method: 'POST' | 'DELETE') => {
    setBusy(true); setMessage('')
    try {
      const r = await fetch('/api/sandbox/settings', { method, headers: { 'Content-Type': 'application/json' }, body: method === 'POST' ? JSON.stringify({ settings: changes() }) : undefined })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.error ?? 'Erreur.')
      if (method === 'DELETE') { setDraft(base); onSaved({}); setMessage('Retour aux réglages de la pré-prod.') }
      else { onSaved(j.settings ?? {}); setMessage('Enregistré dans ta copie. La simulation en tient compte.') }
      router.replace(router.asPath, undefined, { scroll: false })
    } catch (e) { setMessage((e as Error).message) } finally { setBusy(false) }
  }

  const perMonth = (ai: number, estimates: number, photos = 0) =>
    ai * draft.estimated_cost_per_ai_analysis_usd + estimates * ESTIMATE_USD + photos * draft.estimated_cost_per_photo_enhance_usd

  return (
    <section>
      <p className="note">
        Le vrai back-office règle ces quotas pour <b>tous</b> les comptes, sans déploiement. Ici, tu règles ta copie :
        en orange, ce qui diffère de la pré-prod.
      </p>
      <div className="cards">
        <div className="card"><span>Coût IA max d’un compte gratuit</span><b>{usd(perMonth(draft.free_ai_quota_monthly, draft.free_value_estimate_monthly))}</b><small>par mois, quotas pleins</small></div>
        <div className="card"><span>… d’un compte Premium</span><b>{usd(perMonth(draft.premium_ai_quota_monthly, draft.premium_value_estimate_monthly, draft.premium_photo_enhance_quota_monthly))}</b><small>abonnement 6,99 € / mois</small></div>
        <div className="card"><span>… d’un compte Pro</span><b>{usd(perMonth(draft.pro_ai_quota_monthly, draft.pro_value_estimate_monthly, draft.pro_photo_enhance_quota_monthly))}</b><small>abonnement 29 € / mois</small></div>
      </div>
      {GROUPS.map(g => (
        <div key={g.title}>
          <h2>{g.title}</h2>
          <div className="box">
            {g.fields.map(f => (
              <label key={f.key} className="field">
                <span>{f.label}{f.hint && <small>{f.hint}</small>}<small>Pré-prod : {base[f.key] as number}</small></span>
                <input
                  type="number" inputMode="decimal" step={f.step ?? 1} min={0}
                  className={draft[f.key] !== base[f.key] ? 'changed' : ''}
                  value={draft[f.key] as number}
                  onChange={e => setDraft(d => ({ ...d, [f.key]: e.target.value === '' ? 0 : Number(e.target.value) }))}
                />
              </label>
            ))}
          </div>
        </div>
      ))}
      <div className="row">
        <button className="primary" disabled={busy} onClick={() => send('POST')}>Enregistrer ma copie</button>
        <button disabled={busy} onClick={() => send('DELETE')}>Revenir aux réglages de la pré-prod</button>
      </div>
      {message && <p className="note">{message}</p>}
    </section>
  )
}

// ── E-mails ────────────────────────────────────────────────────────────

const DECISION_LABEL: Record<LogEntry['decision'], string> = {
  drop: 'Pas parti : bloqué par le bac à sable',
  send: 'Adresse autorisée : partirait',
  redirect: 'Renvoyé vers une adresse autorisée',
}

function EmailsTab({ templates, initialLog }: { templates: Template[]; initialLog: LogEntry[] }) {
  const [selected, setSelected] = useState<string | null>(null)
  const [preview, setPreview] = useState<{ subject: string; html: string; text: string } | null>(null)
  const [view, setView] = useState<'html' | 'text'>('html')
  const [log, setLog] = useState(initialLog)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const open = async (key: string) => {
    setSelected(key); setPreview(null); setMessage('')
    const r = await fetch(`/api/sandbox/emails?template=${encodeURIComponent(key)}`)
    const j = await r.json().catch(() => ({}))
    if (r.ok) setPreview(j.email); else setMessage(j.error ?? 'Rendu impossible.')
  }
  const send = async () => {
    if (!selected) return
    setBusy(true); setMessage('')
    try {
      const r = await fetch('/api/sandbox/emails', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ template: selected }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.error ?? 'Erreur.')
      setLog(l => [j.entry as LogEntry, ...l])
      setMessage(DECISION_LABEL[(j.entry as LogEntry).decision])
    } catch (e) { setMessage((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <section>
      <p className="note">
        Les vrais gabarits du site, remplis avec des données inventées. « Envoyer » applique la règle de tous les envois
        de Tiroir à ton adresse : en pré-prod, rien ne part, et la décision est écrite dans ton journal.
      </p>
      <div className="templates">
        {templates.map(t => (
          <button key={t.key} className={selected === t.key ? 'on' : ''} onClick={() => open(t.key)}>
            <b>{t.label}</b><small>{t.when}</small>
          </button>
        ))}
      </div>
      {preview && (
        <>
          <h2>Objet : {preview.subject}</h2>
          <div className="row">
            <button className={view === 'html' ? 'on' : ''} aria-pressed={view === 'html'} onClick={() => setView('html')}>Version HTML</button>
            <button className={view === 'text' ? 'on' : ''} aria-pressed={view === 'text'} onClick={() => setView('text')}>Version texte</button>
            <button className="primary" disabled={busy} onClick={send}>Envoyer à moi</button>
          </div>
          {view === 'html'
            ? <iframe title="Aperçu de l’e-mail" sandbox="" srcDoc={preview.html} />
            : <pre>{preview.text}</pre>}
        </>
      )}
      {message && <p className="note">{message}</p>}
      <h2>Mon journal</h2>
      {log.length === 0 ? <p className="note">Aucun envoi pour l’instant.</p> : (
        <div className="scroll">
          <table>
            <thead><tr><th>Quand</th><th>Gabarit</th><th>Objet</th><th>Destinataire</th><th>Décision</th></tr></thead>
            <tbody>
              {log.map(e => (
                <tr key={e.id}>
                  <td>{new Date(e.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</td>
                  <td>{templates.find(t => t.key === e.template)?.label ?? e.template}</td>
                  <td>{e.subject}</td>
                  <td><code>{e.recipient_masked}</code></td>
                  <td>{DECISION_LABEL[e.decision]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

// ── Simulation ─────────────────────────────────────────────────────────

type SimField = { key: keyof SimulationInputs; label: string; step?: number }
const SIM_FIELDS: { title: string; fields: SimField[] }[] = [
  { title: 'Acquisition', fields: [
    { key: 'visitors', label: 'Visiteurs / mois' },
    { key: 'convVisitToAccount', label: 'Visite → compte (%)', step: 0.5 },
    { key: 'convAccountToActivated', label: 'Compte → 1er objet (%)' },
    { key: 'convToPremium', label: 'Activé → Premium (%)', step: 0.5 },
  ] },
  { title: 'Prix et abonnés existants', fields: [
    { key: 'premiumPrice', label: 'Prix Premium (€ / mois)', step: 0.01 },
    { key: 'proPrice', label: 'Prix Pro (€ / mois)' },
    { key: 'directPremium', label: 'Abonnés Premium déjà là' },
    { key: 'directPro', label: 'Abonnés Pro déjà là' },
  ] },
  { title: 'Usage de l’IA', fields: [
    { key: 'captureAiFreePerUser', label: 'Analyses / compte gratuit / mois' },
    { key: 'captureAiPremiumPerUser', label: 'Analyses / abonné / mois' },
    { key: 'valueEstimatePremiumPerUser', label: 'Estimations / abonné / mois' },
    { key: 'costValueEstimateUsd', label: 'Coût d’une estimation ($)', step: 0.005 },
  ] },
  { title: 'Résultat', fields: [
    { key: 'fixedCostsMonthly', label: 'Coûts fixes (€ / mois)' },
    { key: 'targetNetIncome', label: 'Revenu net visé (€ / mois)' },
  ] },
]
const MODES: { key: SimMode; label: string }[] = [
  { key: 'launch', label: 'Lancement (tout vient du funnel)' },
  { key: 'installed', label: 'Base installée (abonnés déjà là)' },
  { key: 'hybrid', label: 'Les deux' },
]

function SimulationTab({ settings }: { settings: AppSettings }) {
  const [sim, setSim] = useState<SimulationInputs>(DEFAULT_SIM)
  const [mode, setMode] = useState<SimMode>('hybrid')
  const r = computeSimulation(sim, mode, settings)
  const statusClass = r.status === 'déficitaire' ? 'deficitaire' : r.status
  return (
    <section>
      <p className="note">
        La même simulation que le vrai back-office, avec <b>tes</b> quotas et coûts (onglet Quotas). Rien n’est enregistré.
      </p>
      <label className="field" style={{ gridTemplateColumns: '1fr 280px' }}>
        <span>Scénario</span>
        <select value={mode} onChange={e => setMode(e.target.value as SimMode)}>
          {MODES.map(m => <option key={m.key} value={m.key}>{m.label}</option>)}
        </select>
      </label>
      <div className="cards">
        <div className="card"><span>Comptes activés</span><b>{fmtInt(r.activated)}</b><small>{fmtInt(r.accounts)} comptes créés</small></div>
        <div className="card"><span>Abonnés payants</span><b>{fmtInt(r.paidTotal)}</b><small>{fmtInt(r.premium)} Premium, {fmtInt(r.pro)} Pro</small></div>
        <div className="card"><span>Revenu mensuel net</span><b>{fmtMoney(r.mrrNet)}</b><small>après commissions</small></div>
        <div className="card"><span>Coût IA du mois</span><b>{fmtMoney(r.costAiTotal)}</b><small>dont gratuits : {fmtMoney(r.freeCaptureCost)}</small></div>
        <div className={`card ${statusClass}`}><span>Marge variable</span><b>{fmtPct(r.marginPct)}</b><small>{r.status}</small></div>
        <div className="card"><span>Revenu net possible</span><b>{fmtMoney(r.business.potentialNetIncome)}</b><small>visé : {fmtMoney(sim.targetNetIncome)}</small></div>
      </div>
      {r.alerts.length > 0 && (
        <ul className="alerts">
          {r.alerts.map((a, i) => <li key={i} className={a.level === 'bad' ? 'bad' : ''}>{a.text}</li>)}
        </ul>
      )}
      <p className="note">Crédibilité du scénario : <b>{r.plausibility.plausibility}</b> — {r.plausibility.reasons.join(' ')}</p>
      <div className="grid2">
        {SIM_FIELDS.map(g => (
          <div key={g.title}>
            <h2>{g.title}</h2>
            <div className="box">
              {g.fields.map(f => (
                <label key={f.key} className="field">
                  <span>{f.label}</span>
                  <input type="number" inputMode="decimal" step={f.step ?? 1} min={0} value={sim[f.key]}
                    onChange={e => setSim(s => ({ ...s, [f.key]: e.target.value === '' ? 0 : Number(e.target.value) }))} />
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
      <button onClick={() => setSim(DEFAULT_SIM)}>Revenir aux hypothèses de départ</button>
    </section>
  )
}
