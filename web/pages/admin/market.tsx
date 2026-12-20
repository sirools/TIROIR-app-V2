// Back-office — Tiroir Market : ventes, commandes, litiges. Réservé au
// fondateur (requireTorixOwnerPage) : c'est lui qui tranche un litige,
// libère les fonds au vendeur ou rembourse l'acheteur. Chaque décision
// passe par /api/admin/market et reste dans le journal de la commande.
//
// En haut : ce qui demande une décision (litiges, contestations bancaires,
// fonds retenus depuis longtemps, factures en erreur).
import { CHARITY, DONATION_DUE_STATUSES, donationLedger } from '../../lib/charity'
import { useState } from 'react'
import type { GetServerSideProps } from 'next'
import Head from 'next/head'
import { useRouter } from 'next/router'
import { requireTorixOwnerPage } from '../../lib/adminAuth'
import { adminSupabase } from '../../lib/supabase'
import { adminNavFor, type AdminNav } from '../../lib/adminNav'
import { marketConfig, marketStripeEnv, marketSwitchOn } from '../../lib/market/config'
import { loadAdminMarket, type AdminOrderRow } from '../../lib/market/server'
import { dac7Year, type Dac7AdminRow } from '../../lib/market/dac7Server'

type ListingRow = Awaited<ReturnType<typeof loadAdminMarket>>['listings'][number]
type Props = {
  adminNav: AdminNav
  switchOn: boolean
  stripeMode: 'test' | 'live' | null
  holdAlertDays: number
  members: number
  listings: ListingRow[]
  orders: AdminOrderRow[]
  dac7: { year: number; declaredAt: string | null; rows: Dac7AdminRow[] }[]
  /** Dons des acheteurs à reverser aux associations (lib/charity.ts), par mois. */
  donations: ReturnType<typeof donationLedger>
  donationsLive: boolean
}

export const getServerSideProps: GetServerSideProps<Props> = async (ctx) => {
  const guard = await requireTorixOwnerPage(ctx)
  if (!guard.ok) return guard.result as never
  const db = adminSupabase()
  const cfg = marketConfig()
  const env = marketStripeEnv()
  const year = new Date().getUTCFullYear()
  const [{ listings, orders }, { count }, dac7, donations] = await Promise.all([
    loadAdminMarket(db, cfg),
    db.from('market_access').select('user_id', { count: 'exact', head: true }),
    env
      ? Promise.all([year - 1, year].filter(y => y >= 2026).map(async y => ({ year: y, ...(await dac7Year(db, env.mode, y)) })))
          .catch(e => { console.error('[admin/market] DAC7', (e as Error).message); return [] })
      : Promise.resolve([]),
    // Dons à reverser : payés et pas rendus (un remboursement intégral rend aussi le don).
    env
      ? Promise.resolve(db.from('market_orders').select('donation_cents, donation_charity, status, paid_at')
          .eq('stripe_mode', env.mode).gt('donation_cents', 0).in('status', [...DONATION_DUE_STATUSES]).limit(5000))
          .then(({ data, error }) => { if (error) throw error; return donationLedger(data ?? []) })
          .catch(e => { console.error('[admin/market] dons', (e as Error).message); return [] })
      : Promise.resolve([]),
  ])
  return {
    props: {
      adminNav: adminNavFor(guard.user, guard.isAdmin),
      switchOn: marketSwitchOn(), stripeMode: env?.mode ?? null, holdAlertDays: cfg.holdAlertDays,
      members: count ?? 0, listings, orders, dac7, donations, donationsLive: CHARITY.liveForBuyers,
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

const FICHE: Record<string, string> = { none: 'pas demandée', requested: 'demandée', held: 'versements retenus', complete: 'complète' }

function Dac7Year({ y, onDone }: { y: Props['dac7'][number]; onDone: (msg: string) => void }) {
  const reportable = y.rows.filter(r => r.reportable)
  const missing = reportable.filter(r => r.status !== 'complete').length
  const current = y.year === new Date().getUTCFullYear()
  async function declared() {
    const res = await fetch('/api/admin/dac7', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ year: y.year }) })
    onDone(res.ok ? `Déclaration DAC7 ${y.year} notée comme déposée.` : 'Échec.')
  }
  return (
    <div className="card">
      <div className="row">
        <b>{y.year}{current ? ' (en cours)' : ''}</b>
        <span className="badge">{y.rows.length} vendeur(s) payé(s)</span>
        <span className="badge">{reportable.length} à déclarer</span>
        {missing > 0 && <span className="badge">{missing} fiche(s) manquante(s)</span>}
        {y.declaredAt && <span className="badge">déposée le {when(y.declaredAt)}</span>}
      </div>
      {y.rows.length > 0 && (
        <table>
          <thead><tr><th>Vendeur</th><th>Ventes</th><th>Net versé</th><th>Commissions</th><th>À déclarer</th><th>Fiche</th></tr></thead>
          <tbody>
            {y.rows.map(r => (
              <tr key={r.sellerId}><td>{r.sellerId.slice(0, 8)}</td><td>{r.sales}</td><td>{eur(r.netCents)}</td><td>{eur(r.feeCents)}</td><td>{r.reportable ? 'oui' : 'non'}</td><td>{FICHE[r.status]}</td></tr>
            ))}
          </tbody>
        </table>
      )}
      {!current && reportable.length > 0 && (
        <div className="decide">
          <a className="btn" href={`/api/admin/dac7?year=${y.year}`}>Télécharger le CSV</a>
          {!y.declaredAt && <button type="button" onClick={declared}>Déclaration déposée</button>}
        </div>
      )}
    </div>
  )
}

export default function AdminMarketPage({ switchOn, stripeMode, holdAlertDays, members, listings, orders, dac7, donations, donationsLive }: Props) {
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

      <h2 id="dac7">Déclaration DAC7</h2>
      <p className="meta">
        Vendeurs à déclarer : 30 ventes ou plus, ou plus de 2 000 € versés dans l&apos;année (CGI art. 1649 ter A).
        Dépôt avant le 31 janvier sur impots.gouv.fr (espace professionnel, formulaire en ligne DPI-DAC7), à partir du CSV.
        Les récapitulatifs partent seuls aux vendeurs à partir du 2 janvier.
      </p>
      {dac7.length === 0 ? <p className="meta">Market non configuré.</p> : dac7.map(y => <Dac7Year key={y.year} y={y} onDone={done} />)}

      <h2 id="dons">Dons à reverser</h2>
      <p className="meta">
        {donationsLive
          ? <>Dons ajoutés par les acheteurs, payés et non remboursés. Ils restent sur le solde Stripe de Tiroir (le vendeur ne reçoit que sa part) : à reverser à l&apos;association, avec ce relevé.</>
          : <>Fermé : les acheteurs ne voient pas encore les paliers de don, et aucun don n&apos;est encaissé (lib/charity.ts, en attente de l&apos;accord de {CHARITY.name}).</>}
      </p>
      {donations.length > 0 && (
        <table>
          <thead><tr><th>Mois</th><th>Association</th><th>Dons</th><th>Montant</th></tr></thead>
          <tbody>
            {donations.map(d => (
              <tr key={`${d.charity}-${d.month}`}><td>{d.month}</td><td>{d.charity === CHARITY.id ? CHARITY.name : d.charity}</td><td>{d.count}</td><td>{eur(d.cents)}</td></tr>
            ))}
          </tbody>
        </table>
      )}

      <style jsx>{`
        .btn { display: inline-flex; align-items: center; min-height: 40px; padding: 0 14px; border-radius: 8px; border: 1.5px solid var(--border); background: var(--white); color: inherit; font-weight: 700; text-decoration: none; }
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
