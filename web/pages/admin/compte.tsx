// Back-office — le détail d'un compte, ouvert en cliquant sur son adresse
// dans la liste des comptes : son identifiant à copier, son pseudo, son
// forfait. Des nombres seulement, jamais le contenu du compte
// (lib/adminAccount.ts). Réservé aux admins ; un compte inconnu rend un 404.
import { useState } from 'react'
import type { GetServerSideProps } from 'next'
import Head from 'next/head'
import { requireAdminPage } from '../../lib/adminAuth'
import { loadAdminAccount, type AdminAccount } from '../../lib/adminAccount'
import { adminNavFor, siteUrlFor, type AdminNav } from '../../lib/adminNav'
import { adminSupabase } from '../../lib/supabase'

type Props = { adminNav: AdminNav; account: AdminAccount; writeUrl: string }

export const getServerSideProps: GetServerSideProps<Props> = async (ctx) => {
  const guard = await requireAdminPage(ctx)
  if (!guard.ok) return guard.result as never
  const account = await loadAdminAccount(adminSupabase(), String(ctx.query.id ?? ''))
  if (!account) return { notFound: true }
  return {
    props: {
      adminNav: adminNavFor(guard.user, guard.isAdmin), account,
      // Sur le site public, où la messagerie se trouve : son pseudo, sinon son identifiant (admins seulement).
      writeUrl: `${siteUrlFor()}messages?a=${encodeURIComponent(account.pseudo ?? account.id)}`,
    },
  }
}

const PLAN: Record<string, string> = { free: 'Gratuit', premium: 'Premium', pro: 'Pro' }
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }) : '—')

export default function AdminAccountPage({ account: a, writeUrl }: Props) {
  const [copied, setCopied] = useState<string | null>(null)
  async function copy(key: string, value: string) {
    try { await navigator.clipboard.writeText(value); setCopied(key) } catch { setCopied(null) }
  }
  const copyable: [string, string, string | null][] = [
    ['id', 'Identifiant', a.id], ['pseudo', 'Pseudo Tiroir', a.pseudo], ['email', 'Adresse e-mail', a.email],
  ]
  return (
    <main className="page">
      <Head><title>{`${a.displayName ?? a.email ?? 'Compte'} — Back-office`}</title></Head>
      <h1>{a.displayName ?? a.email ?? 'Compte'}</h1>
      <p className="meta">{PLAN[a.plan] ?? a.plan} · inscrit le {when(a.createdAt)}</p>

      <section className="card">
        <dl>
          {copyable.map(([key, label, value]) => (
            <div key={key}>
              <dt>{label}</dt>
              <dd>
                <span className={key === 'id' ? 'mono' : ''}>{value ?? (key === 'pseudo' ? 'pas encore choisi' : '—')}</span>
                {value && <button type="button" onClick={() => copy(key, value)} aria-label={`Copier : ${label}`}>{copied === key ? 'Copié' : 'Copier'}</button>}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <p className="write">
        <a href={writeUrl} target="_blank" rel="noopener noreferrer">Lui écrire dans Tiroir</a>
        <span className="meta">S&apos;ouvre dans la messagerie du site, avec ton propre compte. Rien n&apos;est envoyé avant que tu écrives.</span>
      </p>

      <section className="card">
        <dl>
          <div><dt>Dernière connexion</dt><dd>{when(a.lastSignInAt)}</dd></div>
          <div><dt>Adresse confirmée</dt><dd>{a.emailConfirmed ? 'Oui' : 'Non'}</dd></div>
          <div><dt>Se connecte avec</dt><dd>{a.providers.join(', ') || '—'}</dd></div>
          <div><dt>Profil</dt><dd>{a.persona ?? '—'}</dd></div>
          <div><dt>Objets</dt><dd>{a.counts.objects}</dd></div>
          <div><dt>Collections</dt><dd>{a.counts.collections}</dd></div>
          <div><dt>Partages</dt><dd>{a.counts.shares}</dd></div>
        </dl>
      </section>
      <style jsx>{`
        .page { max-width: 720px; margin: 0 auto; padding: 24px 16px 64px; font-family: var(--font-body); color: var(--ink); }
        h1 { font-size: 26px; margin: 0 0 6px; overflow-wrap: anywhere; }
        .meta { color: var(--muted); font-size: 13px; margin: 0 0 16px; }
        .card { background: var(--white); border: 1px solid var(--border-light); border-radius: 12px; padding: 4px 16px; margin: 0 0 16px; }
        dl { margin: 0; }
        dl > div { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 16px; min-height: 48px; padding: 6px 0; }
        dl > div + div { border-top: 1px solid var(--border-light); }
        dt { flex: 0 0 160px; font-size: 13px; color: var(--muted); }
        dd { flex: 1 1 260px; display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 0; font-size: 15px; font-weight: 600; overflow-wrap: anywhere; }
        .mono { font-family: ui-monospace, Menlo, monospace; font-size: 13px; }
        button { flex: none; min-height: 40px; padding: 0 14px; border-radius: 8px; border: 1.5px solid var(--border); background: var(--white); color: inherit; font: inherit; font-size: 14px; font-weight: 700; cursor: pointer; }
        .write { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; margin: 0 0 16px; }
        .write .meta { flex: 1 1 240px; margin: 0; }
        .write a { display: inline-flex; align-items: center; min-height: 44px; padding: 0 18px; border-radius: 10px; background: var(--orange); color: var(--white); font-weight: 700; text-decoration: none; }
        button:focus-visible, a:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
      `}</style>
    </main>
  )
}
