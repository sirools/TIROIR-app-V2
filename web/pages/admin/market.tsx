// Back-office — Tiroir Market : ventes, commandes, litiges. Réservé au
// fondateur (requireTorixOwnerPage) : c'est lui qui tranche un litige,
// libère les fonds au vendeur ou rembourse l'acheteur. Chaque décision
// passe par /api/admin/market et reste dans le journal de la commande.
//
// En haut : ce qui demande une décision (litiges, contestations bancaires,
// fonds retenus depuis longtemps, factures en erreur).
import { useState } from 'react'
import type { GetServerSideProps } from 'next'
import Head from 'next/head'
import { useRouter } from 'next/router'
import { requireTorixOwnerPage } from '../../lib/adminAuth'
import { adminSupabase } from '../../lib/supabase'
import { adminNavFor, type AdminNav } from '../../lib/adminNav'
import { marketConfig, marketStripeEnv, marketSwitchOn } from '../../lib/market/config'
import { loadAdminMarket, type AdminOrderRow } from '../../lib/market/server'

type ListingRow = Awaited<ReturnType<typeof loadAdminMarket>>['listings'][number]
type Props = {
  adminNav: AdminNav
  switchOn: boolean
  stripeMode: 'test' | 'live' | null
  holdAlertDays: number
  members: number
  listings: ListingRow[]
  orders: AdminOrderRow[]
}

export const getServerSideProps: GetServerSideProps<Props> = async (ctx) => {
  const guard = await requireTorixOwnerPage(ctx)
  if (!guard.ok) return guard.result as never
  const db = adminSupabase()
  const cfg = marketConfig()
  const env = marketStripeEnv()
  const [{ listings, orders }, { count }] = await Promise.all([
    loadAdminMarket(db, cfg),
    db.from('market_access').select('user_id', { count: 'exact', head: true }),
  ])
  return {
    props: {
      adminNav: adminNavFor(guard.user, guard.isAdmin),
      switchOn: marketSwitchOn(), stripeMode: env?.mode ?? null, holdAlertDays: cfg.holdAlertDays,
      members: count ?? 0, listings, orders,
    },
  }
}

const eur = (c: number) => (c / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—')

const STATUS: Record<string, string> = {
  en_attente_paiement: 'attente paiement', paye: 'payée', expedie: 'expédiée', recu: 'reçue',
  fonds_verses: 'fonds versés', rembourse: 'remboursée', litige: 'litige', expire: 'expirée',
  live: 'en cours', ended_unsold: 'close sans vente', awaiting_payment: 'attente paiement', sold: 'vendue', cancelled: 'annulée',
}
const DECIDABLE = ['paye', 'expedie', 'recu', 'litige']

function OrderCard({ o, onDone }: { o: AdminOrderRow; onDone: (msg: string) => void }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState(false)
  async function decide(decision: 'release' | 'refund') {
    const label = decision === 'release' ? `verser ${eur(o.sellerNetCents)} à ${o.seller}` : `rembourser ${eur(o.totalCents)} à ${o.buyer}`
    if (!window.confirm(`Confirmer : ${label} ? Irréversible.`)) return
    setBusy(true)
    const res = await fetch('/api/admin/market', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ order: o.id, decision, note }) })
    const data = await res.json().catch(() => ({}))
    setBusy(false)
    onDone(res.ok ? `${o.title} : ${data.result}` : `${o.title} : échec (${data.error ?? res.status})`)
  }
  return (
    <div className={`card ${o.dispute || o.cardDispute || o.holdAlert || o.invoiceError ? 'warn' : ''}`}>
      <div className="row">
        <b>{o.title}</b>
        <span className="badge">{STATUS[o.status] ?? o.status}</span>
        {o.mode === 'test' && <span className="badge">test</span>}
      </div>
      <p className="meta">Acheteur {o.buyer} · Vendeur {o.seller} · payé {when(o.paidAt)}{o.releaseAt ? ` · versement auto ${when(o.releaseAt)}` : ''}</p>
      <p className="meta">Total {eur(o.totalCents)} · net vendeur {eur(o.sellerNetCents)} · Tiroir {eur(o.platformCents)} TTC</p>
      {o.holdAlert && <p className="alert">Fonds retenus depuis {o.heldDays} jours : Stripe ne garde pas un paiement plus de 90 jours. Décide.</p>}
      {o.cardDispute && <p className="alert">Contestation bancaire : {o.cardDispute}. À traiter dans le tableau de bord Stripe ; versement automatique suspendu.</p>}
      {o.invoiceError && <p className="alert">Facture non émise : {o.invoiceError}</p>}
      {o.dispute && (
        <div className="dispute">
          <p><b>Litige ({o.dispute.reason === 'not_received' ? 'non reçu' : 'non conforme'})</b>, ouvert {when(o.dispute.openedAt)}</p>
          <p className="body">{o.dispute.body}</p>
          {o.dispute.photos.length > 0 && <div className="photos">{o.dispute.photos.map(src => <a key={src} href={src} target="_blank" rel="noopener noreferrer"><img src={src} alt="" /></a>)}</div>}
        </div>
      )}
      {DECIDABLE.includes(o.status) && (
        <div className="decide">
          <input type="text" placeholder="Note (motif de la décision)" value={note} maxLength={500} onChange={e => setNote(e.target.value)} />
          <button type="button" disabled={busy} onClick={() => decide('release')}>Verser au vendeur</button>
          <button type="button" disabled={busy} onClick={() => decide('refund')}>Rembourser l’acheteur</button>
        </div>
      )}
      {o.events.length > 0 && (
        <details open={open} onToggle={e => setOpen((e.target as HTMLDetailsElement).open)}>
          <summary>Journal ({o.events.length})</summary>
          <ul>{o.events.map((e, i) => <li key={i}>{when(e.at)} — {e.from ?? '∅'} → {e.to} ({e.actor}){e.note ? ` : ${e.note}` : ''}</li>)}</ul>
        </details>
      )}
    </div>
  )
}

export default function AdminMarketPage({ switchOn, stripeMode, holdAlertDays, members, listings, orders }: Props) {
  const router = useRouter()
  const [message, setMessage] = useState<string | null>(null)
  const urgent = orders.filter(o => o.dispute || o.cardDispute || o.holdAlert || o.invoiceError)
  const others = orders.filter(o => !urgent.includes(o))
  const done = (msg: string) => { setMessage(msg); router.replace(router.asPath, undefined, { scroll: false }) }

  return (
    <main className="page">
      <Head>
        <title>Market — Tiroir</title>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <h1>Tiroir Market</h1>
      <p className="meta">
        Interrupteur MARKET_ENABLED : <b>{switchOn ? 'allumé' : 'éteint'}</b> · Stripe Market : <b>{stripeMode ?? 'non configuré'}</b> · {members} membre(s) autorisé(s) (table market_access)
        · alerte de retenue à {holdAlertDays} j
      </p>
      {message && <p className="ok" role="status">{message}</p>}

      <h2>À décider ({urgent.length})</h2>
      {urgent.length === 0 ? <p className="meta">Rien en attente.</p> : urgent.map(o => <OrderCard key={o.id} o={o} onDone={done} />)}

      <h2>Commandes ({others.length})</h2>
      {others.length === 0 ? <p className="meta">Aucune.</p> : others.map(o => <OrderCard key={o.id} o={o} onDone={done} />)}

      <h2>Ventes ({listings.length})</h2>
      <table>
        <thead><tr><th>Titre</th><th>Vendeur</th><th>Statut</th><th>Fin</th><th>Enchères</th></tr></thead>
        <tbody>
          {listings.map(l => (
            <tr key={l.id}><td>{l.title}{l.mode === 'test' ? ' (test)' : ''}</td><td>{l.seller}</td><td>{STATUS[l.status] ?? l.status}</td><td>{when(l.endsAt)}</td><td>{l.bids}</td></tr>
          ))}
        </tbody>
      </table>

      <style jsx>{`
        .page { max-width: 980px; margin: 0 auto; padding: 24px 16px 64px; font-family: var(--font-body); color: var(--ink); }
        h1 { font-size: 26px; margin: 0 0 6px; }
        h2 { font-size: 18px; margin: 28px 0 10px; }
        .meta { color: var(--muted); font-size: 13px; margin: 2px 0; }
        .ok { background: var(--beige); padding: 8px 12px; border-radius: 10px; }
        .card { background: var(--white); border: 1px solid var(--border-light); border-radius: 12px; padding: 14px 16px; margin: 0 0 10px; }
        .card.warn { border-color: var(--orange); }
        .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
        .badge { background: var(--beige); border-radius: 999px; padding: 1px 8px; font-size: 12px; font-weight: 700; }
        .alert { border-left: 3px solid var(--orange); padding-left: 8px; margin: 6px 0; font-size: 14px; }
        .dispute { background: var(--beige-2); border-radius: 10px; padding: 8px 12px; margin: 8px 0; }
        .body { white-space: pre-wrap; margin: 4px 0; }
        .photos { display: flex; gap: 6px; flex-wrap: wrap; }
        .photos img { width: 80px; height: 80px; object-fit: cover; border-radius: 8px; }
        .decide { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
        .decide input { flex: 1; min-width: 200px; min-height: 40px; padding: 6px 10px; border-radius: 8px; border: 1.5px solid var(--border); font: inherit; }
        .decide button { min-height: 40px; padding: 0 14px; border-radius: 8px; border: 1.5px solid var(--border); background: var(--white); font: inherit; font-weight: 700; cursor: pointer; }
        details { margin-top: 8px; font-size: 13px; }
        ul { margin: 6px 0 0; padding-left: 18px; }
        table { width: 100%; border-collapse: collapse; font-size: 14px; background: var(--white); }
        th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--border-light); }
      `}</style>
    </main>
  )
}
