// Assureurs partenaires (API assureurs v1) : assureurs, clés, partages
// actifs, accès récents. Réservé au propriétaire (garde serveur).
// Docs : docs/api-assureurs/openapi.yaml, docs/PLAN-API-ASSUREURS.md.
import { useState } from 'react'
import type { GetServerSideProps } from 'next'
import Head from 'next/head'
import { useRouter } from 'next/router'
import { requireTorixOwnerPage } from '../../lib/adminAuth'
import { adminSupabase } from '../../lib/supabase'
import { adminNavFor, type AdminNav } from '../../lib/adminNav'

type Key = {
  id: string; prefix: string; label: string | null; rate_limit_per_minute: number
  created_at: string; last_used_at: string | null; revoked_at: string | null
}
type Insurer = {
  id: string; name: string; slug: string; contact_email: string | null; status: 'active' | 'suspended'; is_test: boolean
  created_at: string; keys: Key[]; consents: number; claims: number; calls7d: number
}
type Props = { adminNav: AdminNav; insurers: Insurer[] }

export const getServerSideProps: GetServerSideProps<Props> = async (ctx) => {
  const guard = await requireTorixOwnerPage(ctx)
  if (!guard.ok) return guard.result as never
  const db = adminSupabase()
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString()
  const [insurers, keys, consents, claims, calls] = await Promise.all([
    db.from('insurers').select('id, name, slug, contact_email, status, is_test, created_at').order('name'),
    db.from('insurer_api_keys').select('id, insurer_id, prefix, label, rate_limit_per_minute, created_at, last_used_at, revoked_at').order('created_at', { ascending: false }),
    db.from('insurer_consents').select('insurer_id').eq('status', 'active'),
    db.from('insurer_claims').select('insurer_id'),
    db.from('insurer_access_log').select('insurer_id').gte('created_at', since).limit(50_000),
  ])
  const count = (rows: { insurer_id: string }[] | null, id: string) => (rows ?? []).filter(r => r.insurer_id === id).length
  return {
    props: {
      adminNav: adminNavFor(guard.user, guard.isAdmin),
      insurers: ((insurers.data ?? []) as Omit<Insurer, 'keys' | 'consents' | 'claims' | 'calls7d'>[]).map(i => ({
        ...i,
        keys: ((keys.data ?? []) as (Key & { insurer_id: string })[]).filter(k => k.insurer_id === i.id)
          .map(({ insurer_id: _i, ...k }) => k),
        consents: count(consents.data, i.id),
        claims: count(claims.data, i.id),
        calls7d: count(calls.data, i.id),
      })),
    },
  }
}

const when = (iso: string | null) => iso
  ? new Date(iso).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  : 'jamais'

export default function AdminAssureurs({ insurers }: Props) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [newKey, setNewKey] = useState<{ insurer: string; key: string } | null>(null)
  const [form, setForm] = useState({ name: '', slug: '', contact_email: '', is_test: false })

  async function call(body: Record<string, unknown>) {
    setBusy(true); setMessage(null)
    try {
      const res = await fetch('/api/admin/assureurs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) { setMessage(json.error ?? 'Erreur.'); return null }
      return json
    } finally {
      setBusy(false)
    }
  }
  const refresh = () => router.replace(router.asPath)

  return (
    <main className="page">
      <Head>
        <title>Assureurs — Tiroir</title>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <h1>Assureurs</h1>
      <p className="note">
        API <code>/api/insurers/v1</code>. Un assureur « de test » reçoit des clés <code>tir_test_</code> et ne voit que les
        comptes de démonstration. Documentation : <code>docs/api-assureurs/openapi.yaml</code>.
      </p>
      {message && <p className="message" role="status">{message}</p>}
      {newKey && (
        <div className="secret" role="alert">
          <b>Clé de {newKey.insurer}, affichée une seule fois :</b>
          <code>{newKey.key}</code>
          <small>Copie-la maintenant et transmets-la par un canal sûr. Tiroir n’en garde que l’empreinte.</small>
          <button onClick={() => { navigator.clipboard?.writeText(newKey.key); setMessage('Clé copiée.') }}>Copier</button>
          <button className="link" onClick={() => setNewKey(null)}>Masquer</button>
        </div>
      )}

      {insurers.length === 0 && <p className="note">Aucun assureur pour l’instant.</p>}
      {insurers.map(i => (
        <section key={i.id} className="insurer">
          <div className="row head">
            <h2>{i.name}</h2>
            <code>{i.slug}</code>
            {i.is_test && <span className="tag">test</span>}
            {i.status === 'suspended' && <span className="tag warn">suspendu</span>}
          </div>
          <p className="note">
            {i.contact_email ?? 'pas de contact'} · {i.consents} partage(s) actif(s) · {i.claims} rapport(s) · {i.calls7d} appel(s) sur 7 jours
          </p>
          <div className="scroll">
            <table>
              <thead><tr><th>Clé</th><th>Libellé</th><th>Limite / min</th><th>Créée</th><th>Dernier appel</th><th /></tr></thead>
              <tbody>
                {i.keys.length === 0 && <tr><td colSpan={6} className="note">Aucune clé.</td></tr>}
                {i.keys.map(k => (
                  <tr key={k.id} className={k.revoked_at ? 'revoked' : ''}>
                    <td><code>tir_{i.is_test ? 'test' : 'live'}_{k.prefix}_…</code></td>
                    <td>{k.label ?? '—'}</td>
                    <td>{k.rate_limit_per_minute}</td>
                    <td>{when(k.created_at)}</td>
                    <td>{k.revoked_at ? `révoquée le ${when(k.revoked_at)}` : when(k.last_used_at)}</td>
                    <td>
                      {!k.revoked_at && (
                        <div className="row">
                          <button className="link" disabled={busy} onClick={async () => {
                            const v = window.prompt('Requêtes par minute (1 à 10 000)', String(k.rate_limit_per_minute))
                            if (v && await call({ action: 'set-limit', key_id: k.id, rate_limit_per_minute: Number(v) })) refresh()
                          }}>Limite</button>
                          <button className="link danger" disabled={busy} onClick={async () => {
                            if (window.confirm(`Révoquer la clé ${k.prefix} ? Les appels avec cette clé échoueront tout de suite.`)
                              && await call({ action: 'revoke-key', key_id: k.id })) refresh()
                          }}>Révoquer</button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row">
            <button className="primary" disabled={busy || i.status === 'suspended'} onClick={async () => {
              const label = window.prompt('Libellé de la clé (ex. « production », « recette »)', '')
              if (label === null) return
              const r = await call({ action: 'create-key', insurer_id: i.id, label, rate_limit_per_minute: 60 })
              if (r?.key) { setNewKey({ insurer: i.name, key: r.key }); refresh() }
            }}>Nouvelle clé</button>
            <button disabled={busy} onClick={async () => {
              const status = i.status === 'active' ? 'suspended' : 'active'
              const ok = status === 'active' || window.confirm(`Suspendre ${i.name} ? Toutes ses clés seront refusées.`)
              if (ok && await call({ action: 'set-status', insurer_id: i.id, status })) refresh()
            }}>{i.status === 'active' ? 'Suspendre' : 'Réactiver'}</button>
          </div>
        </section>
      ))}

      <h2>Nouvel assureur</h2>
      <form onSubmit={async e => {
        e.preventDefault()
        if (await call({ action: 'create-insurer', ...form })) { setForm({ name: '', slug: '', contact_email: '', is_test: false }); setMessage('Assureur créé.'); refresh() }
      }}>
        <label htmlFor="name">Nom affiché aux assurés</label>
        <input id="name" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
        <label htmlFor="slug">Identifiant (a-z, 0-9, tirets)</label>
        <input id="slug" value={form.slug} onChange={e => setForm({ ...form, slug: e.target.value.toLowerCase() })} />
        <label htmlFor="contact">Contact technique</label>
        <input id="contact" type="email" value={form.contact_email} onChange={e => setForm({ ...form, contact_email: e.target.value })} />
        <label className="check">
          <input type="checkbox" checked={form.is_test} onChange={e => setForm({ ...form, is_test: e.target.checked })} />
          Assureur de test (comptes de démonstration seulement)
        </label>
        <button className="primary" type="submit" disabled={busy || !form.name.trim() || !form.slug.trim()}>Créer</button>
      </form>

      <style jsx>{`
        .page { max-width: 1040px; margin: 0 auto; padding: 32px 16px 64px; font-family: var(--font-body); color: var(--ink); background: var(--white); }
        h1 { margin: 0 0 8px; font-size: 28px; }
        h2 { font-size: 18px; margin: 0; }
        .insurer { border: 1px solid var(--border-light); border-radius: 12px; padding: 16px; margin: 20px 0; }
        .head { margin-bottom: 4px; }
        .note, small { color: var(--muted); font-size: 13px; }
        .tag { font-size: 12px; padding: 2px 8px; border-radius: 999px; background: var(--beige); }
        .tag.warn { background: var(--error-light); color: var(--error); }
        .scroll { overflow-x: auto; }
        table { width: 100%; border-collapse: collapse; font-size: 14px; }
        th, td { text-align: left; padding: 8px; border-bottom: 1px solid var(--border-light); vertical-align: top; }
        th { color: var(--muted); font-weight: 600; }
        tr.revoked td { color: var(--muted); text-decoration: line-through; }
        tr.revoked td:nth-child(5) { text-decoration: none; }
        code { background: var(--beige-2); padding: 1px 4px; border-radius: 4px; font-size: 12px; }
        label { display: block; margin: 14px 0 6px; font-size: 14px; }
        .check { display: flex; gap: 8px; align-items: center; }
        input:not([type]), input[type='email'] { width: 100%; max-width: 480px; padding: 10px; border: 1px solid var(--border); border-radius: 8px; font: inherit; box-sizing: border-box; display: block; }
        button { margin-top: 10px; padding: 10px 14px; border: 1px solid var(--border); border-radius: 8px; background: var(--white); color: var(--ink); font: inherit; cursor: pointer; }
        button:disabled { opacity: 0.5; cursor: default; }
        .primary { background: var(--orange); border-color: var(--orange); color: var(--white); }
        .link { margin: 0; padding: 0; border: 0; background: none; text-decoration: underline; font-size: 13px; }
        .danger { color: var(--error); }
        .row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
        .message { background: var(--beige-2); padding: 10px 12px; border-radius: 8px; }
        .secret { display: grid; gap: 8px; border: 2px solid var(--orange); border-radius: 12px; padding: 16px; margin: 16px 0; }
        .secret code { font-size: 14px; word-break: break-all; padding: 8px; }
      `}</style>
    </main>
  )
}
