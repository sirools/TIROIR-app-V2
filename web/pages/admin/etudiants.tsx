// Espace étudiant : interrupteur général, promotions (code, date de fin,
// quotas), groupes, responsables, et par promotion et par groupe les
// inscrits, l'IA consommée et les retours.
// Garde : admins du back-office, ou responsables de promotion (enseignants,
// limités à leurs promotions) — lib/studentsAccess.ts. Adresse à donner :
// https://backoffice.tiroir.app/admin/etudiants
//
// Aucune adresse e-mail d'étudiant n'est affichée ici : des chiffres, et
// les commentaires du questionnaire, sans nom.
import { useState, type FormEvent } from 'react'
import type { GetServerSideProps } from 'next'
import { useRouter } from 'next/router'
import { requireStudentsPage } from '../../lib/studentsAccessServer'
import { adminSupabase } from '../../lib/supabase'
import { adminNavFor, type AdminNav } from '../../lib/adminNav'
import { STUDENT_DEFAULTS, formatEurosFromCents, suggestCode } from '../../lib/students'

type Stats = {
  students?: number; confirmed?: number; active?: number; analyses?: number
  estimates?: number; spent_cents?: number; objects?: number; feedback?: number
}
type Cohort = {
  id: string; name: string; code: string; active: boolean; open: boolean
  ends_at: string; purged_at: string | null
  analyses_per_student: number; estimates_per_student: number
  budget_cents: number; max_students: number; show_ulule: boolean
  stats: Stats
  feedback_avg: { ease: number | null; accuracy: number | null; oui: number; 'peut-etre': number; non: number } | null
  comments: { at: string; text: string; group?: string | null }[]
  /** Absents tant que espace_etudiant_responsables.sql n'est pas appliqué. */
  groups?: Group[]
  managers?: string[]
}
type Group = { id: string; name: string; code: string; active: boolean; stats: Stats }
type Props = { adminNav: AdminNav; ready: boolean; groupsReady: boolean; isAdmin: boolean; enabled: boolean; cohorts: Cohort[] }

export const getServerSideProps: GetServerSideProps<Props> = async (ctx) => {
  const guard = await requireStudentsPage(ctx)
  if (!guard.ok) return guard.result as never
  const { isAdmin, cohortIds } = guard.access
  // Admin : toutes les promotions (appel sans argument, valable avant comme
  // après espace_etudiant_responsables.sql). Responsable : les siennes.
  const db = adminSupabase()
  const { data, error } = isAdmin
    ? await db.rpc('get_student_dashboard')
    : await db.rpc('get_student_dashboard', { p_cohorts: cohortIds })
  const cohorts = (data?.cohorts ?? []) as Cohort[]
  // SQL pas encore appliqué : la page le dit au lieu de planter.
  return {
    props: {
      adminNav: adminNavFor(guard.user, isAdmin, { isCohortManager: !isAdmin }),
      ready: !error,
      // Groupes et responsables : seulement si leur SQL est appliqué.
      groupsReady: !error && !(await db.from('student_groups').select('id').limit(1)).error,
      isAdmin,
      enabled: !!data?.enabled,
      cohorts,
    },
  }
}

const toInput = (iso: string) => {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
const formatDate = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })

const FIELD_LABELS: Record<string, string> = {
  name: 'le nom', code: 'le code (4 à 32 caractères : lettres, chiffres, tirets)', endsAt: 'la date de fin (dans le futur)',
  analysesPerStudent: 'les analyses par étudiant', estimatesPerStudent: 'les estimations par étudiant',
  budgetEuros: 'le plafond', maxStudents: 'le nombre maximal d’étudiants',
  groupName: 'le nom du groupe (1 à 60 caractères)', email: 'l’adresse e-mail',
}

async function call(body: Record<string, unknown>) {
  const r = await fetch('/api/admin/etudiants', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
  const json = await r.json().catch(() => ({}))
  if (!r.ok) {
    if (json.error === 'invalid') throw new Error(`À corriger : ${(json.fields as string[]).map(f => FIELD_LABELS[f] ?? f).join(', ')}.`)
    if (json.error === 'code_taken') throw new Error('Ce code est déjà pris (par une promotion ou un groupe).')
    if (json.error === 'forbidden') throw new Error('Cette action est réservée aux admins de Tiroir.')
    throw new Error(json.error ?? `Erreur ${r.status}`)
  }
  return json
}

function CohortForm({ cohort, onDone }: { cohort?: Cohort; onDone: (message: string) => void }) {
  const inThreeWeeks = new Date(Date.now() + 21 * 86400_000).toISOString()
  const [f, setF] = useState({
    name: cohort?.name ?? '',
    code: cohort?.code ?? '',
    endsAt: toInput(cohort?.ends_at ?? inThreeWeeks),
    analysesPerStudent: String(cohort?.analyses_per_student ?? STUDENT_DEFAULTS.analysesPerStudent),
    estimatesPerStudent: String(cohort?.estimates_per_student ?? STUDENT_DEFAULTS.estimatesPerStudent),
    budgetEuros: String((cohort?.budget_cents ?? STUDENT_DEFAULTS.budgetCents) / 100),
    maxStudents: String(cohort?.max_students ?? STUDENT_DEFAULTS.maxStudents),
    showUlule: cohort?.show_ulule ?? false,
  })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      await call({
        action: cohort ? 'update' : 'create', id: cohort?.id, ...f,
        endsAt: new Date(f.endsAt).toISOString(),
      })
      onDone(cohort ? 'Promotion mise à jour.' : 'Promotion créée, désactivée : activez son code le jour du TP.')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="form">
      <div className="grid">
        <label>Nom<input value={f.name} onChange={set('name')} placeholder="DUT informatique Dijon — décembre 2026" disabled={!!cohort} /></label>
        <label>
          Code
          <span className="row">
            <input value={f.code} onChange={set('code')} disabled={!!cohort} style={{ textTransform: 'uppercase' }} />
            {!cohort && <button type="button" className="link" onClick={() => setF({ ...f, code: suggestCode(f.name.split(/\s+/)[0] || 'PROMO') })}>Proposer</button>}
          </span>
        </label>
        <label>Fin (accès fermé, données supprimées la nuit suivante)<input type="datetime-local" value={f.endsAt} onChange={set('endsAt')} /></label>
        <label>Analyses par étudiant<input inputMode="numeric" value={f.analysesPerStudent} onChange={set('analysesPerStudent')} /></label>
        <label>Estimations de valeur par étudiant<input inputMode="numeric" value={f.estimatesPerStudent} onChange={set('estimatesPerStudent')} /></label>
        <label>Plafond de la promotion (€, coût estimé)<input inputMode="decimal" value={f.budgetEuros} onChange={set('budgetEuros')} /></label>
        <label>Étudiants au plus<input inputMode="numeric" value={f.maxStudents} onChange={set('maxStudents')} /></label>
      </div>
      <label className="check">
        <input type="checkbox" checked={f.showUlule} onChange={e => setF({ ...f, showUlule: e.target.checked })} />
        Afficher le lien de la campagne Ulule après le questionnaire
      </label>
      {error && <p className="warn">{error}</p>}
      <button className="primary" disabled={busy}>{cohort ? 'Enregistrer' : 'Créer la promotion'}</button>
    </form>
  )
}

function GroupForm({ cohort, onDone }: { cohort: Cohort; onDone: (message: string) => void }) {
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const propose = () => setCode(suggestCode(`${cohort.code.split('-')[0]}-${name.replace(/[^A-Za-z0-9]/g, '')}`.slice(0, 12)))

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      await call({ action: 'createGroup', id: cohort.id, name, code })
      onDone(`Groupe « ${name.trim()} » créé, code actif.`)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit} className="form">
      <div className="grid">
        <label>Nom du groupe<input value={name} onChange={e => setName(e.target.value)} placeholder="TD 1" /></label>
        <label>
          Code d’entrée du groupe
          <span className="row">
            <input value={code} onChange={e => setCode(e.target.value)} style={{ textTransform: 'uppercase' }} />
            <button type="button" className="link" onClick={propose}>Proposer</button>
          </span>
        </label>
      </div>
      {error && <p className="warn">{error}</p>}
      <button className="primary" disabled={busy}>Créer le groupe</button>
    </form>
  )
}

function ManagersEditor({ cohort, onDone }: { cohort: Cohort; onDone: (message: string) => void }) {
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const act = async (action: 'addManager' | 'removeManager', target: string) => {
    if (action === 'removeManager' && !window.confirm(`Retirer ${target} des responsables de « ${cohort.name} » ?`)) return
    setError('')
    try {
      await call({ action, id: cohort.id, email: target })
      onDone(action === 'addManager' ? `${target.trim().toLowerCase()} gère désormais « ${cohort.name} ».` : `${target} ne gère plus « ${cohort.name} ».`)
      setEmail('')
    } catch (err) {
      setError((err as Error).message)
    }
  }
  return (
    <div className="managers">
      <p className="note">
        Responsables (enseignants) : ils ouvrent <code>backoffice.tiroir.app/admin/etudiants</code> avec leur compte
        Tiroir (adresse confirmée), ne voient que cette promotion, créent leurs groupes et activent leurs codes.
        Ni quotas, ni plafond, ni noms d’étudiants.
      </p>
      {(cohort.managers ?? []).length > 0 && (
        <ul className="plain">
          {cohort.managers!.map(m => (
            <li key={m}>{m} <button type="button" className="link" onClick={() => act('removeManager', m)}>Retirer</button></li>
          ))}
        </ul>
      )}
      <form className="row" onSubmit={e => { e.preventDefault(); act('addManager', email) }}>
        <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="adresse de l’enseignant" className="inline" />
        <button disabled={!email.trim()}>Ajouter</button>
      </form>
      {error && <p className="warn">{error}</p>}
    </div>
  )
}

function ShortenEnd({ cohort, onDone }: { cohort: Cohort; onDone: (message: string) => void }) {
  const [endsAt, setEndsAt] = useState(toInput(cohort.ends_at))
  const [error, setError] = useState('')
  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (!window.confirm('Avancer la fin ? À cette date, l’accès se ferme et les données des étudiants sont supprimées la nuit suivante.')) return
    try {
      await call({ action: 'shortenEnd', id: cohort.id, endsAt: new Date(endsAt).toISOString() })
      onDone('Date de fin avancée.')
    } catch (err) {
      setError((err as Error).message.replace('la date de fin (dans le futur)', 'la date de fin (entre maintenant et la date actuelle : la repousser est réservé aux admins)'))
    }
  }
  return (
    <form onSubmit={submit} className="form">
      <label>Nouvelle date de fin (plus tôt seulement)<input type="datetime-local" value={endsAt} onChange={e => setEndsAt(e.target.value)} /></label>
      {error && <p className="warn">{error}</p>}
      <button className="primary">Avancer la fin</button>
    </form>
  )
}

export default function AdminEtudiants({ ready, groupsReady, isAdmin, enabled, cohorts }: Props) {
  const router = useRouter()
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [addingGroup, setAddingGroup] = useState<string | null>(null)

  const done = (m: string) => { setMessage(m); setEditing(null); setCreating(false); setAddingGroup(null); router.replace(router.asPath) }
  const run = async (body: Record<string, unknown>, ok: string, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return
    setBusy(true); setMessage('')
    try {
      const r = await call(body)
      if (r.report) {
        const rep = r.report as { cohorts: number; accountsDeleted: number; filesDeleted: number; failures: unknown[] }
        done(`Purge : ${rep.cohorts} promotion(s), ${rep.accountsDeleted} compte(s), ${rep.filesDeleted} fichier(s) supprimés${rep.failures.length ? `, ${rep.failures.length} échec(s) (journal du serveur)` : ''}.`)
      } else done(ok)
    } catch (err) {
      setMessage((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="page etu-admin">
      <h1>Espace étudiant</h1>
      {!ready ? (
        <p className="message">Le SQL de l’espace étudiant n’est pas encore appliqué (<code>supabase/drafts/espace_etudiant.sql</code>).</p>
      ) : (
        <>
          {!isAdmin && (
            <p className="note">
              Vous gérez {cohorts.length > 1 ? 'ces promotions' : 'cette promotion'} : créez un groupe par TD, donnez son code
              aux étudiants, désactivez-le quand le TD est fini. Les quotas, le plafond et l’ouverture de l’espace sont
              réglés par Tiroir. Aucune donnée nominative des étudiants n’est visible ici.
            </p>
          )}
          {isAdmin && !groupsReady && (
            <p className="message">Groupes et responsables : appliquer <code>supabase/drafts/espace_etudiant_responsables.sql</code>.</p>
          )}
          {isAdmin && <section className="switch">
            <div>
              <b>{enabled ? 'Espace ouvert' : 'Espace fermé'}</b>
              <p className="note">
                Page publique : <code>https://tiroir.app/etudiants</code>.
                {enabled ? ' Les codes actifs permettent de s’inscrire.' : ' Fermé, la page renvoie une erreur 404 et aucun compte étudiant ne peut utiliser l’IA.'}
              </p>
            </div>
            <button
              className={enabled ? '' : 'primary'} disabled={busy}
              onClick={() => run({ action: 'enable', enabled: !enabled }, enabled ? 'Espace fermé.' : 'Espace ouvert.',
                enabled ? 'Fermer l’espace étudiant ? L’IA s’arrête aussitôt pour tous les comptes étudiants.' : undefined)}
            >{enabled ? 'Fermer l’espace' : 'Ouvrir l’espace'}</button>
          </section>}

          {message && <p className="message">{message}</p>}

          {isAdmin && <div className="row" style={{ marginTop: 24 }}>
            {!creating && <button className="primary" onClick={() => setCreating(true)}>Nouvelle promotion</button>}
            <button disabled={busy} onClick={() => run({ action: 'purge' }, '', 'Purger maintenant les promotions terminées ? Comptes, objets et photos sont supprimés définitivement.')}>
              Purger les promotions terminées
            </button>
          </div>}
          {creating && <section className="box"><h2>Nouvelle promotion</h2><CohortForm onDone={done} /></section>}

          {cohorts.length === 0 && !creating && <p className="note">Aucune promotion.</p>}
          {cohorts.map(c => {
            const s = c.stats ?? {}
            const avg = c.feedback_avg
            const state = c.purged_at ? 'Purgée' : c.open ? 'Ouverte' : c.active ? 'Active, mais fermée (date ou interrupteur)' : 'Code désactivé'
            return (
              <section key={c.id} className="box">
                <div className="head">
                  <div>
                    <h2>{c.name}</h2>
                    <p className="note">
                      Code <code>{c.code}</code> · {state} · fin le {formatDate(c.ends_at)}
                      {c.purged_at && <> · données supprimées le {formatDate(c.purged_at)}</>}
                    </p>
                    <p className="note">
                      {c.analyses_per_student} analyses et {c.estimates_per_student} estimations par étudiant · plafond {formatEurosFromCents(c.budget_cents)} · {c.max_students} étudiants au plus{c.show_ulule ? ' · lien Ulule affiché' : ''}
                    </p>
                  </div>
                  {!c.purged_at && (
                    <div className="row">
                      <button disabled={busy} className={c.active ? '' : 'primary'}
                        onClick={() => run({ action: 'activate', id: c.id, active: !c.active }, c.active ? 'Code désactivé : plus d’inscription ni d’IA pour cette promotion.' : 'Code activé.')}>
                        {c.active ? 'Désactiver le code' : 'Activer le code'}
                      </button>
                      <button onClick={() => setEditing(editing === c.id ? null : c.id)}>
                        {editing === c.id ? 'Annuler' : isAdmin ? 'Modifier' : 'Avancer la fin'}
                      </button>
                    </div>
                  )}
                </div>
                {editing === c.id && (isAdmin ? <CohortForm cohort={c} onDone={done} /> : <ShortenEnd cohort={c} onDone={done} />)}
                <div className="cards">
                  <div className="card"><span>Inscrits</span><b>{s.students ?? 0}</b><small>{s.confirmed ?? 0} connectés au moins une fois</small></div>
                  <div className="card"><span>Ont utilisé l’IA</span><b>{s.active ?? 0}</b></div>
                  <div className="card"><span>Analyses</span><b>{s.analyses ?? 0}</b></div>
                  <div className="card"><span>Estimations</span><b>{s.estimates ?? 0}</b></div>
                  <div className="card"><span>Coût estimé</span><b>{formatEurosFromCents(s.spent_cents ?? 0)}</b><small>sur {formatEurosFromCents(c.budget_cents)}</small></div>
                  <div className="card"><span>Objets</span><b>{s.objects ?? 0}</b></div>
                  <div className="card"><span>Retours</span><b>{s.feedback ?? 0}</b></div>
                </div>
                {avg && (s.feedback ?? 0) > 0 && (
                  <p className="note" style={{ marginTop: 12 }}>
                    Prise en main {avg.ease ?? '—'}/5 · justesse de l’IA {avg.accuracy ?? '—'}/5 · utiliserait Tiroir : {avg.oui} oui, {avg['peut-etre']} peut-être, {avg.non} non
                  </p>
                )}
                {c.comments.length > 0 && (
                  <details>
                    <summary>Commentaires ({c.comments.length})</summary>
                    <ul className="comments">{c.comments.map((m, i) => <li key={i}>{m.group && <span className="tag">{m.group}</span>}{m.text}</li>)}</ul>
                  </details>
                )}

                {groupsReady && (
                  <div className="groups">
                    <div className="head">
                      <h3>Groupes</h3>
                      {!c.purged_at && addingGroup !== c.id && <button onClick={() => setAddingGroup(c.id)}>Nouveau groupe</button>}
                    </div>
                    {addingGroup === c.id && <GroupForm cohort={c} onDone={done} />}
                    {(c.groups ?? []).length === 0 ? (
                      <p className="note">Aucun groupe : les étudiants entrent avec le code de la promotion.</p>
                    ) : (
                      <div className="scroll">
                        <table>
                          <thead><tr><th>Groupe</th><th>Code</th><th>Inscrits</th><th>Ont utilisé l’IA</th><th>Analyses</th><th>Estimations</th><th>Retours</th><th /></tr></thead>
                          <tbody>
                            {c.groups!.map(g => (
                              <tr key={g.id}>
                                <td>{g.name}</td>
                                <td><code>{g.code}</code>{!g.active && <small> · désactivé</small>}</td>
                                <td>{g.stats.students ?? '—'}</td>
                                <td>{g.stats.active ?? '—'}</td>
                                <td>{g.stats.analyses ?? '—'}</td>
                                <td>{g.stats.estimates ?? '—'}</td>
                                <td>{g.stats.feedback ?? 0}</td>
                                <td>
                                  {!c.purged_at && (
                                    <button className="link" disabled={busy}
                                      onClick={() => run({ action: 'activateGroup', groupId: g.id, active: !g.active },
                                        g.active ? `Code de « ${g.name} » désactivé : plus d’inscription ni d’IA pour ce groupe.` : `Code de « ${g.name} » activé.`,
                                        g.active ? `Désactiver le code de « ${g.name} » ? Les étudiants de ce groupe ne pourront plus utiliser l’IA.` : undefined)}>
                                      {g.active ? 'Désactiver' : 'Activer'}
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {groupsReady && isAdmin && !c.purged_at && <ManagersEditor cohort={c} onDone={done} />}
              </section>
            )
          })}
        </>
      )}

      <style jsx>{`
        .page { max-width: 1040px; margin: 0 auto; padding: 32px 16px 64px; font-family: var(--font-body); color: var(--ink); background: var(--white); }
        h1 { margin: 0 0 16px; font-size: 28px; }
        .switch { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px; align-items: center; border: 1px solid var(--border); border-radius: 12px; padding: 14px 16px; }
        .box { border: 1px solid var(--border-light); border-radius: 12px; padding: 16px; margin-top: 20px; }
        .head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px; }
        .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 12px; margin-top: 12px; }
        .card { border: 1px solid var(--border-light); border-radius: 12px; padding: 12px 14px; display: flex; flex-direction: column; gap: 4px; }
        .card span, .card small, .note { color: var(--muted); font-size: 13px; }
        .card b { font-size: 22px; }
        code { background: var(--beige-2); padding: 1px 4px; border-radius: 4px; font-size: 12px; }
        .row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
        .message { background: var(--beige-2); padding: 10px 12px; border-radius: 8px; }
        .warn { color: var(--error); font-size: 14px; }
        .comments { margin: 8px 0 0; padding-left: 18px; }
        .comments li { margin: 6px 0; line-height: 1.5; }
        .tag { display: inline-block; font-size: 12px; background: var(--beige-2); border-radius: 999px; padding: 1px 8px; margin-right: 8px; }
        .groups, .managers { border-top: 1px solid var(--border-light); margin-top: 16px; padding-top: 12px; }
        h3 { font-size: 16px; margin: 0; }
        .scroll { overflow-x: auto; }
        table { width: 100%; border-collapse: collapse; font-size: 14px; margin-top: 8px; }
        th, td { text-align: left; padding: 8px; border-bottom: 1px solid var(--border-light); white-space: nowrap; }
        th { color: var(--muted); font-weight: 600; }
        .plain { list-style: none; padding: 0; margin: 8px 0; }
        .plain li { padding: 4px 0; }
      `}</style>
      <style jsx global>{`
        .etu-admin h2 { font-size: 18px; margin: 0 0 6px; }
        .etu-admin .form .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 4px 16px; }
        .etu-admin label { display: block; margin: 12px 0 0; font-size: 14px; }
        .etu-admin label input:not([type='checkbox']) { display: block; width: 100%; margin-top: 6px; padding: 10px; border: 1px solid var(--border); border-radius: 8px; font: inherit; box-sizing: border-box; }
        .etu-admin label .row input { flex: 1; min-width: 0; }
        .etu-admin .note { color: var(--muted); font-size: 13px; }
        .etu-admin .warn { color: var(--error); font-size: 14px; }
        .etu-admin .row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
        .etu-admin code { background: var(--beige-2); padding: 1px 4px; border-radius: 4px; font-size: 12px; }
        .etu-admin .managers { border-top: 1px solid var(--border-light); margin-top: 16px; padding-top: 12px; }
        .etu-admin .plain { list-style: none; padding: 0; margin: 8px 0; }
        .etu-admin .plain li { padding: 4px 0; font-size: 14px; }
        .etu-admin .groups .head { align-items: center; }
        .etu-admin input.inline { flex: 1; min-width: 200px; max-width: 360px; margin-top: 10px; padding: 10px; border: 1px solid var(--border); border-radius: 8px; font: inherit; }
        .etu-admin .check { display: flex; gap: 8px; align-items: center; }
        .etu-admin button { margin-top: 10px; padding: 10px 14px; border: 1px solid var(--border); border-radius: 8px; background: var(--white); color: var(--ink); font: inherit; cursor: pointer; }
        .etu-admin button:disabled { opacity: 0.5; cursor: default; }
        .etu-admin button.primary { background: var(--orange); border-color: var(--orange); color: var(--white); }
        .etu-admin button.link { margin: 6px 0 0; padding: 0; border: 0; background: none; text-decoration: underline; font-size: 13px; }
      `}</style>
    </main>
  )
}
