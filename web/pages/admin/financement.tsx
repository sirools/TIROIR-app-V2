// Back-office — Financement : simulateur de crédit immobilier du fondateur,
// des abonnés Tiroir et des licences Torix jusqu'à la capacité d'emprunt, et
// synthèse PDF à envoyer à un courtier (Pretto). Réservé au propriétaire de
// Torix (requireTorixOwnerPage) : ce sont ses finances personnelles.
//
// Le serveur ne fournit que les chiffres de Tiroir (abonnés, sièges
// Business), lus comme la page Facturation. Tout le reste (salaires, apport,
// biens, noms) est saisi dans le navigateur et n'y reste que dans le
// localStorage de cet appareil : rien n'est envoyé ni enregistré en base, et
// ce code (public) ne contient aucune donnée personnelle.
//
// Le PDF : bouton « Générer le PDF » → impression du navigateur, en
// choisissant « Enregistrer en PDF ». Seule la synthèse s'imprime.
import { useEffect, useMemo, useState } from 'react'
import type { GetServerSideProps } from 'next'
import Head from 'next/head'
import { requireTorixOwnerPage } from '../../lib/adminAuth'
import { adminSupabase } from '../../lib/supabase'
import { adminNavFor, type AdminNav } from '../../lib/adminNav'
import { loadRevenueReport } from '../../lib/revenueLoad'
import { monthlyHtCents } from '../../lib/subscriptionRevenue'
import CoffreDocuments from '../../components/admin/CoffreDocuments'
import { computeFinancement, computeValorisation, DEFAULT_FINANCEMENT, DEFAULT_VALORISATION, type FinancementInputs, type ValorisationInputs } from '../../lib/financement'

type Props = {
  adminNav: AdminNav
  generatedAt: string
  tiroir: { premium: number; pro: number; businessSeats: number; pPrem: number; pPro: number; pBiz: number | null }
}

const BILLED = ['active', 'trialing', 'past_due']

export const getServerSideProps: GetServerSideProps<Props> = async (ctx) => {
  const guard = await requireTorixOwnerPage(ctx)
  if (!guard.ok) return guard.result as never
  ctx.res.setHeader('Cache-Control', 'private, no-store')
  const db = adminSupabase()
  const [report, orgs] = await Promise.all([
    loadRevenueReport(db).catch(e => { console.error('[admin/financement] revenus', (e as Error).message); return null }),
    Promise.resolve(db.from('organizations').select('subscription_status, seat_quantity, seat_unit_amount'))
      .then(({ data }) => data ?? [])
      .catch(() => []),
  ])
  const billed = (orgs as { subscription_status: string | null; seat_quantity: number | null; seat_unit_amount: number | null }[])
    .filter(o => BILLED.includes(o.subscription_status ?? ''))
  const seats = billed.reduce((s, o) => s + (o.seat_quantity ?? 0), 0)
  const seatCents = billed.reduce((s, o) => s + (o.seat_quantity ?? 0) * (o.seat_unit_amount ?? 0), 0)
  return {
    props: {
      adminNav: adminNavFor(guard.user, guard.isAdmin),
      generatedAt: new Date().toISOString(),
      tiroir: {
        premium: report?.subscribers.premium ?? 0,
        pro: report?.subscribers.pro ?? 0,
        businessSeats: seats,
        pPrem: monthlyHtCents('premium', 'monthly') / 100,
        pPro: monthlyHtCents('pro', 'monthly') / 100,
        pBiz: seats > 0 ? Math.round(seatCents / seats) / 100 : null,
      },
    },
  }
}

type Identity = { emprunteur: string; coEmprunteur: string; contact: string; projet: string; garanties: string; activite: string }
const EMPTY_ID: Identity = { emprunteur: '', coEmprunteur: '', contact: '', projet: '', garanties: '', activite: '' }
const STORE = 'tiroir-admin-financement-v1'

const eur = (x: number) => `${Math.round(Number.isFinite(x) ? x : 0).toLocaleString('fr-FR')} €`
const eurM = (x: number) => `${eur(x)}/mois`

type Field = { k: keyof FinancementInputs; label: string; unit?: string; step?: number }
const BLOCKS: { title: string; hint: string; fields: Field[] }[] = [
  { title: 'Tiroir', hint: 'Abonnés actifs et sièges Business : pré-remplis depuis le back-office, modifiables pour simuler.', fields: [
    { k: 'nPrem', label: 'Abonnés Premium' }, { k: 'pPrem', label: 'Prix Premium', unit: '€ HT/mois' },
    { k: 'nPro', label: 'Abonnés Pro' }, { k: 'pPro', label: 'Prix Pro', unit: '€ HT/mois' },
    { k: 'nBiz', label: 'Sièges Business' }, { k: 'pBiz', label: 'Prix par siège', unit: '€ HT/mois' },
    { k: 'volMkt', label: 'Ventes marketplace', unit: '€/mois' }, { k: 'comMkt', label: 'Commission', unit: '%', step: 0.5 },
    { k: 'stripe', label: 'Frais Stripe', unit: '%', step: 0.1 }, { k: 'iaPrem', label: 'Coût IA par Premium', unit: '€/mois', step: 0.1 },
    { k: 'iaPro', label: 'Coût IA par Pro / siège', unit: '€/mois', step: 0.1 },
  ] },
  { title: 'Torix — licences', hint: 'Abonnement par entreprise, plus un montant par appareil. Saisie manuelle.', fields: [
    { k: 'nEnt', label: 'Entreprises clientes' }, { k: 'pEnt', label: 'Base par entreprise', unit: '€/mois' },
    { k: 'nApp', label: 'Appareils par entreprise' }, { k: 'pApp', label: 'Prix par appareil', unit: '€/mois' },
  ] },
  { title: 'Charges de l’activité', hint: 'À faire vérifier par le comptable.', fields: [
    { k: 'fixes', label: 'Frais fixes', unit: '€/mois' }, { k: 'charges', label: 'Charges et impôts mis de côté', unit: '%' },
  ] },
  { title: 'Revenus du foyer', hint: 'Salaire CDI en brut annuel, converti en net mensuel. Revenus irréguliers (intermittence) : la banque fait souvent une moyenne sur deux ou trois ans.', fields: [
    { k: 'salBrut', label: 'Salaire brut annuel (CDI)', unit: '€/an', step: 1000 }, { k: 'tauxNet', label: 'Taux brut → net', step: 0.01 },
    { k: 'salCo', label: 'Revenus nets du co-emprunteur', unit: '€/mois' }, { k: 'autres', label: 'Autres revenus réguliers', unit: '€/mois' },
    { k: 'creditsEnCours', label: 'Crédits en cours', unit: '€/mois' },
    { k: 'leasing', label: 'Leasing véhicule électrique', unit: '€/mois' },
  ] },
  { title: 'Crédit et bien', hint: 'Règles HCSF : 35 % d’endettement assurance comprise, 25 ans au plus.', fields: [
    { k: 'prix', label: 'Prix du bien', unit: '€', step: 5000 }, { k: 'notaire', label: 'Frais de notaire', unit: '%', step: 0.5 },
    { k: 'taux', label: 'Taux du crédit', unit: '%', step: 0.05 }, { k: 'duree', label: 'Durée', unit: 'ans' },
    { k: 'assur', label: 'Assurance emprunteur', unit: '%/an', step: 0.05 }, { k: 'effort', label: 'Endettement max', unit: '%' },
  ] },
  { title: 'Apport', hint: 'Ce que vous mettez de votre poche, à deux.', fields: [
    { k: 'apportBiens', label: 'Vente d’un bien (terrain…)', unit: '€' }, { k: 'epargne', label: 'Épargne disponible', unit: '€' },
    { k: 'epMois', label: 'Épargne par mois', unit: '€' }, { k: 'horizon', label: 'Achat prévu dans', unit: 'mois' },
    { k: 'perco', label: 'PERCO', unit: '€' },
  ] },
]

export default function Financement({ generatedAt, tiroir }: Props) {
  const live = useMemo(() => ({
    nPrem: tiroir.premium, nPro: tiroir.pro, nBiz: tiroir.businessSeats,
    pPrem: tiroir.pPrem, pPro: tiroir.pPro, ...(tiroir.pBiz !== null ? { pBiz: tiroir.pBiz } : {}),
  }), [tiroir])
  const [inp, setInp] = useState<FinancementInputs>({ ...DEFAULT_FINANCEMENT, ...live })
  const [id, setId] = useState<Identity>(EMPTY_ID)
  const [val, setVal] = useState<ValorisationInputs>(DEFAULT_VALORISATION)
  const [loaded, setLoaded] = useState(false)

  // Saisies du fondateur : dans ce navigateur seulement. Les chiffres de
  // Tiroir repartent toujours du back-office.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORE)
      if (raw) {
        const saved = JSON.parse(raw) as { inp?: Partial<FinancementInputs>; id?: Partial<Identity>; val?: Partial<ValorisationInputs> }
        setInp(p => ({ ...p, ...(saved.inp ?? {}), ...live }))
        setId(p => ({ ...p, ...(saved.id ?? {}) }))
        setVal(p => ({ ...p, ...(saved.val ?? {}) }))
      }
    } catch { /* stockage indisponible : on garde les valeurs par défaut */ }
    setLoaded(true)
  }, [live])
  useEffect(() => {
    if (!loaded) return
    try { window.localStorage.setItem(STORE, JSON.stringify({ inp, id, val })) } catch { /* rien */ }
  }, [inp, id, val, loaded])

  const r = computeFinancement(inp)
  const v = computeValorisation(inp, val)
  const setV = (k: keyof ValorisationInputs) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const x = parseFloat(e.target.value)
    setVal(p => ({ ...p, [k]: Number.isFinite(x) ? x : 0 }))
  }
  const set = (k: keyof FinancementInputs) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = parseFloat(e.target.value)
    setInp(p => ({ ...p, [k]: Number.isFinite(v) ? v : 0 }))
  }
  const setText = (k: keyof Identity) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setId(p => ({ ...p, [k]: e.target.value }))
  const dateFr = new Date(generatedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
  const verdictText = r.verdict === 'ok'
    ? 'Le projet passe : revenus et apport couvrent le bien.'
    : r.verdict === 'apport'
      ? `Les revenus suffisent, mais l’apport est léger : viser au moins les frais de notaire plus 10 % (${eur(r.apportMin)}).`
      : `Il manque ${eur(r.manque)} pour ce bien.`

  return (
    <main className="page">
      <Head>
        <title>Financement — Tiroir</title>
        <meta name="robots" content="noindex, nofollow" />
      </Head>

      <div className="screen">
        <header className="head">
          <h1>Financement</h1>
          <p className="meta">
            Chiffres Tiroir lus dans le back-office le {new Date(generatedAt).toLocaleString('fr-FR')}. Tes autres saisies restent
            dans ce navigateur, sur cet appareil : rien n’est envoyé ni enregistré en base.
          </p>
          <div className="actions">
            <button type="button" onClick={() => window.print()}>Générer le PDF pour Pretto</button>
            <button type="button" className="ghost" onClick={() => setInp(p => ({ ...p, ...live }))}>Reprendre les chiffres du back-office</button>
          </div>
          <p className="meta">Dans la fenêtre d’impression, choisis « Enregistrer en PDF ». Seule la synthèse s’imprime.</p>
        </header>

        <div className="grid">
          <div>
            <section className="card">
              <h2>Pour la synthèse</h2>
              <div className="fields">
                <label>Emprunteur<input value={id.emprunteur} onChange={setText('emprunteur')} /></label>
                <label>Co-emprunteur<input value={id.coEmprunteur} onChange={setText('coEmprunteur')} /></label>
                <label>Contact (e-mail, téléphone)<input value={id.contact} onChange={setText('contact')} /></label>
                <label>Projet<input value={id.projet} onChange={setText('projet')} placeholder="Résidence secondaire, Seine-et-Marne" /></label>
              </div>
              <label>Garanties<textarea rows={2} value={id.garanties} onChange={setText('garanties')} /></label>
              <label>Activité entrepreneuriale (complément)<textarea rows={3} value={id.activite} onChange={setText('activite')} /></label>
            </section>

            {BLOCKS.map(b => (
              <section className="card" key={b.title}>
                <h2>{b.title}</h2>
                <p className="meta">{b.hint}</p>
                <div className="fields">
                  {b.fields.map(f => (
                    <label key={f.k}>
                      {f.label}{f.unit && <span className="u">{f.unit}</span>}
                      <input id={`fin-${f.k}`} type="number" min={0} step={f.step ?? 1} value={String(inp[f.k])} onChange={set(f.k)} />
                    </label>
                  ))}
                </div>
                {b.title === 'Charges de l’activité' && (
                  <label>Revenus d’entreprise retenus par la banque
                    <select value={String(inp.poids)} onChange={e => setInp(p => ({ ...p, poids: parseFloat(e.target.value) }))}>
                      <option value="0">0 % — moins de 2 ans de bilans</option>
                      <option value="0.7">70 % — 2 ans, revenus irréguliers</option>
                      <option value="1">100 % — 3 ans, revenus stables</option>
                    </select>
                  </label>
                )}
                {b.title === 'Apport' && (
                  <>
                    <label className="check"><input type="checkbox" checked={inp.percoOk} onChange={e => setInp(p => ({ ...p, percoOk: e.target.checked }))} /> Le PERCO peut être débloqué pour cet achat</label>
                    <p className="meta">Le déblocage anticipé du PERCO vaut pour la résidence principale ; pour une résidence secondaire, il reste en principe bloqué.</p>
                  </>
                )}
              </section>
            ))}
          </div>

          <aside className="card result">
            <h2>Résultat</h2>
            <Row k="Marge Tiroir" v={eurM(r.margeTiroir)} />
            <Row k="Licences Torix" v={eurM(r.margeTorix)} />
            <Row k="Net entreprise, après charges" v={eurM(r.netEntreprise)} />
            <Row k="Revenus retenus du foyer" v={eurM(r.revenusRetenus)} />
            <Row k="Mensualité maximale" v={eurM(r.mensualiteMax)} />
            <p className="big">{eur(r.capacite)}</p>
            <p className="meta">capacité d’emprunt</p>
            <Row k="Coût total (prix + notaire)" v={eur(r.cout)} />
            <Row k="Apport à la date d’achat" v={eur(r.apport)} />
            <Row k="Prix atteignable" v={eur(r.prixMax)} />
            <p className={`verdict ${r.verdict}`}>{verdictText}</p>
            <Row k="Revenu net manquant" v={eurM(r.revenuManquant)} />
            <Row k="soit clients Pro en plus" v={r.clientsPro === null ? 'non retenu' : String(r.clientsPro)} />
            <Row k="ou entreprises Torix en plus" v={r.entreprisesTorix === null ? 'non retenu' : String(r.entreprisesTorix)} />
          </aside>
        </div>

        <section className="card valo">
          <h2>Valeur de la start-up</h2>
          <p className="meta">
            Ordre de grandeur pour une revente : revenu annuel récurrent (abonnements Tiroir, commission marketplace,
            licences Torix) multiplié par un multiple de logiciel par abonnement. Jeune société sans croissance prouvée :
            souvent 2 à 4 fois ; forte croissance et peu de désabonnements : 6 à 10 fois. Ce n’est pas une évaluation :
            un expert ou une vraie offre d’achat fixe le prix.
          </p>
          <div className="fields">
            <label>Multiple bas<span className="u">× ARR</span><input id="val-bas" type="number" min={0} step={0.5} value={String(val.multipleBas)} onChange={setV('multipleBas')} /></label>
            <label>Multiple haut<span className="u">× ARR</span><input id="val-haut" type="number" min={0} step={0.5} value={String(val.multipleHaut)} onChange={setV('multipleHaut')} /></label>
            <label>Trésorerie nette (dettes en négatif)<span className="u">€</span><input id="val-treso" type="number" step={1000} value={String(val.tresorerie)} onChange={setV('tresorerie')} /></label>
          </div>
          <Row k="Revenu mensuel récurrent (MRR)" v={eurM(v.mrr)} />
          <Row k="Revenu annuel récurrent (ARR)" v={eur(v.arr)} />
          <p className="big">{eur(v.bas)} – {eur(v.haut)}</p>
          <p className="meta">valeur indicative, milieu de fourchette : {eur(v.milieu)}</p>
        </section>

        <CoffreDocuments />
      </div>

      {/* Synthèse imprimée (PDF) */}
      <article className="rapport">
        <h1>Synthèse de financement</h1>
        <p className="meta">{[id.emprunteur, id.coEmprunteur].filter(Boolean).join(' et ') || 'Emprunteur'} · {dateFr}{id.contact ? ` · ${id.contact}` : ''}</p>
        {id.projet && <p><b>Projet :</b> {id.projet}</p>}

        <h2>Le projet</h2>
        <table><tbody>
          <tr><td>Prix du bien</td><td>{eur(inp.prix)}</td></tr>
          <tr><td>Frais de notaire ({inp.notaire} %)</td><td>{eur(r.cout - inp.prix)}</td></tr>
          <tr><td>Coût total</td><td>{eur(r.cout)}</td></tr>
          <tr><td>Apport</td><td>{eur(r.apport)}</td></tr>
          <tr><td>Montant à emprunter</td><td>{eur(r.emprunt)}</td></tr>
          <tr><td>Durée, taux, assurance</td><td>{inp.duree} ans, {inp.taux} %, {inp.assur} %/an</td></tr>
        </tbody></table>

        <h2>Revenus et endettement</h2>
        <table><tbody>
          {inp.salBrut > 0 && <tr><td>Salaire CDI</td><td>{eur(inp.salBrut)} bruts/an, soit {eurM((inp.salBrut * inp.tauxNet) / 12)} nets</td></tr>}
          {inp.salCo > 0 && <tr><td>Co-emprunteur</td><td>{eurM(inp.salCo)} nets</td></tr>}
          {inp.autres > 0 && <tr><td>Autres revenus</td><td>{eurM(inp.autres)}</td></tr>}
          {inp.poids > 0 && r.netEntreprise > 0 && <tr><td>Revenus d’entreprise retenus</td><td>{eurM(r.netEntreprise * inp.poids)}</td></tr>}
          <tr><td>Revenus retenus du foyer</td><td>{eurM(r.revenusRetenus)}</td></tr>
          <tr><td>Crédits en cours</td><td>{inp.creditsEnCours > 0 ? eurM(inp.creditsEnCours) : 'aucun'}</td></tr>
          {inp.leasing > 0 && <tr><td>Leasing véhicule électrique</td><td>{eurM(inp.leasing)}</td></tr>}
          <tr><td>Taux d’endettement du projet</td><td>{r.tauxEffort.toFixed(1)} % (plafond {inp.effort} %)</td></tr>
          <tr><td>Capacité d’emprunt</td><td>{eur(r.capacite)}</td></tr>
        </tbody></table>
        <p><b>Conclusion :</b> {verdictText}</p>

        {id.garanties && (<><h2>Garanties</h2><p className="pre">{id.garanties}</p></>)}

        <h2>Activité entrepreneuriale (complément)</h2>
        {id.activite && <p className="pre">{id.activite}</p>}
        <table><tbody>
          <tr><td>Tiroir — abonnés Premium / Pro / sièges Business</td><td>{inp.nPrem} / {inp.nPro} / {inp.nBiz}</td></tr>
          <tr><td>Tiroir — marge mensuelle</td><td>{eurM(r.margeTiroir)}</td></tr>
          <tr><td>Torix — entreprises sous licence</td><td>{inp.nEnt}</td></tr>
          <tr><td>Torix — marge mensuelle</td><td>{eurM(r.margeTorix)}</td></tr>
        </tbody></table>
        <p className="meta">Abonnés Tiroir lus dans le back-office (Stripe et base Tiroir) le {dateFr}. Licences Torix déclarées par l’emprunteur.</p>

        <p className="foot">Estimation indicative établie par l’emprunteur, à valider par le courtier et la banque.</p>
      </article>

      <style jsx>{`
        .page { max-width: 1100px; margin: 0 auto; padding: 24px 16px 64px; font-family: var(--font-body); color: var(--ink); }
        h1 { font-size: 26px; margin: 0 0 6px; }
        h2 { font-size: 16px; margin: 0 0 6px; }
        .meta { color: var(--muted); font-size: 13px; margin: 2px 0 10px; }
        .actions { display: flex; gap: 8px; flex-wrap: wrap; margin: 10px 0 4px; }
        button { min-height: 44px; padding: 0 16px; border-radius: 8px; border: 1.5px solid var(--ink); background: var(--ink); color: var(--white); font: inherit; font-weight: 700; cursor: pointer; }
        button.ghost { background: var(--white); color: var(--ink); border-color: var(--border); }
        .grid { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 16px; align-items: start; margin-top: 16px; }
        @media (max-width: 860px) { .grid { grid-template-columns: minmax(0, 1fr); } }
        .card { background: var(--white); border: 1px solid var(--border-light); border-radius: 12px; padding: 14px 16px; margin: 0 0 12px; }
        .result { position: sticky; top: 16px; }
        .fields { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 10px 14px; margin-bottom: 8px; }
        label { display: block; font-size: 13px; color: var(--muted); margin-bottom: 8px; }
        .u { float: right; }
        input, select, textarea { width: 100%; margin-top: 4px; min-height: 40px; padding: 8px 10px; border: 1.5px solid var(--border); border-radius: 8px; font: inherit; font-size: 16px; color: var(--ink); background: var(--white); box-sizing: border-box; }
        .check { display: flex; gap: 8px; align-items: center; color: var(--ink); }
        .check input { width: auto; min-height: 0; margin: 0; }
        .big { font-size: 30px; font-weight: 800; margin: 10px 0 0; }
        .verdict { border-radius: 10px; padding: 10px 12px; font-size: 14px; background: var(--beige); }
        .verdict.manque { border-left: 3px solid var(--orange); }
        .valo { margin-top: 4px; }
        .rapport { display: none; }
        .pre { white-space: pre-wrap; }
        @media print {
          :global(body *) { visibility: hidden; }
          .rapport, .rapport :global(*) { visibility: visible; }
          .rapport { display: block; position: absolute; left: 0; top: 0; width: 100%; color: #000; font-size: 12pt; }
          .rapport h1 { font-size: 20pt; }
          .rapport h2 { font-size: 13pt; margin: 14pt 0 4pt; }
          .rapport table { width: 100%; border-collapse: collapse; }
          .rapport td { padding: 3pt 0; border-bottom: 0.5pt solid #ccc; }
          .rapport td:last-child { text-align: right; }
          .rapport .meta { color: #555; font-size: 10pt; }
          .rapport .foot { margin-top: 16pt; font-size: 9pt; color: #555; }
          @page { size: A4; margin: 18mm; }
        }
      `}</style>
    </main>
  )
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="row">
      <span>{k}</span><b>{v}</b>
      <style jsx>{`
        .row { display: flex; justify-content: space-between; gap: 12px; padding: 6px 0; border-top: 1px solid var(--border-light); font-size: 14px; }
        b { white-space: nowrap; }
      `}</style>
    </div>
  )
}
