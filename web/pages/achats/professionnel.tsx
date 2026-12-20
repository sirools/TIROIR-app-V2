// pages/achats/professionnel.tsx — la fiche « acheteur professionnel » : la
// vente Tiroir se fait sur facture, entre entreprises (lib/proSales.ts).
// Raison sociale, pays, SIRET (ou n° d'entreprise hors de France), TVA
// facultative ; elle figure sur les factures. Une entreprise qui a déjà sa
// fiche de facturation de vendeur peut acheter sans la remplir.
// `?next=` ramène à la vente d'où l'on vient (chemin du site seulement).
import type { GetServerSidePropsContext } from 'next'
import Head from 'next/head'
import Link from 'next/link'
import { useRouter } from 'next/router'
import { useState, type FormEvent } from 'react'
import HeaderApp from '../../components/layout/HeaderApp'
import FooterTiroirWeb from '../../components/layout/FooterTiroirWeb'
import { requireOwner } from '../../lib/inventoryServer'
import { proBuyerOf } from '../../lib/proSalesServer'
import { billingOf } from '../../lib/market/saleInvoiceServer'
import type { ProBuyer, ProBuyerField } from '../../lib/proSales'
import { useCopy } from '../../locales'

type Props = { buyer: ProBuyer | null; viaBilling: boolean; next: string | null }

const safeNext = (v: unknown): string | null => (typeof v === 'string' && /^\/(?!\/)[\w\-/.?=&%]*$/.test(v) ? v : null)

export async function getServerSideProps(ctx: GetServerSidePropsContext) {
  ctx.res.setHeader('Cache-Control', 'private, no-store')
  const gate = await requireOwner(ctx)
  if ('redirect' in gate) return gate
  const { admin, userId } = gate.owner
  const [buyer, billing] = await Promise.all([
    proBuyerOf(admin, userId).catch(() => null),
    billingOf(admin, userId).catch(() => null),
  ])
  return { props: { buyer, viaBilling: !buyer && !!billing, next: safeNext(ctx.query.next) } satisfies Props }
}

export default function ProBuyerPage({ buyer, viaBilling, next }: Props) {
  const { t: { sales: { proBuyer: t } } } = useCopy()
  const router = useRouter()
  const [legalName, setLegalName] = useState(buyer?.legalName ?? '')
  const [country, setCountry] = useState(buyer?.country ?? 'FR')
  const [companyId, setCompanyId] = useState(buyer?.companyId ?? '')
  const [vatNumber, setVatNumber] = useState(buyer?.vatNumber ?? '')
  const [bad, setBad] = useState<ProBuyerField[]>([])
  const [busy, setBusy] = useState(false)
  const [state, setState] = useState<'idle' | 'saved' | 'error'>('idle')

  async function save(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true); setState('idle'); setBad([])
    try {
      const res = await fetch('/api/sales/pro-buyer', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ legalName, country, companyId, vatNumber }),
      })
      const data = await res.json().catch(() => ({})) as { fields?: ProBuyerField[] }
      if (res.ok) {
        setState('saved')
        if (next) { await router.push(next); return }
      } else if (data.fields) setBad(data.fields)
      else setState('error')
    } catch {
      setState('error')
    }
    setBusy(false)
  }

  const fr = country.trim().toUpperCase() === 'FR'
  return (
    <>
      <Head><title>{t.metaTitle}</title><meta name="robots" content="noindex,nofollow" /></Head>
      <HeaderApp />
      <main className="wrap">
        <h1>{t.title}</h1>
        <p className="intro">{t.intro}</p>
        {viaBilling && <p className="note">{t.viaBilling}</p>}
        <form onSubmit={save} noValidate>
          <label htmlFor="pb-name">{t.legalName}</label>
          <input id="pb-name" value={legalName} onChange={e => setLegalName(e.target.value)} aria-invalid={bad.includes('legalName')} autoComplete="organization" />
          {bad.includes('legalName') && <p className="err">{t.errors.legalName}</p>}

          <label htmlFor="pb-country">{t.country}</label>
          <input id="pb-country" value={country} maxLength={2} onChange={e => setCountry(e.target.value.toUpperCase())} aria-invalid={bad.includes('country')} />
          <p className="hint">{t.countryHint}</p>
          {bad.includes('country') && <p className="err">{t.errors.country}</p>}

          <label htmlFor="pb-id">{fr ? t.siret : t.companyId}</label>
          <input id="pb-id" value={companyId} inputMode={fr ? 'numeric' : undefined} onChange={e => setCompanyId(e.target.value)} aria-invalid={bad.includes('companyId')} />
          {bad.includes('companyId') && <p className="err">{fr ? t.errors.siret : t.errors.companyId}</p>}

          <label htmlFor="pb-vat">{t.vatNumber}</label>
          <input id="pb-vat" value={vatNumber} onChange={e => setVatNumber(e.target.value)} aria-invalid={bad.includes('vatNumber')} />
          {bad.includes('vatNumber') && <p className="err">{t.errors.vatNumber}</p>}

          <p className="hint">{t.checkNote}</p>
          {state === 'saved' && <p className="ok" role="status">{t.saved}</p>}
          {state === 'error' && <p className="err" role="alert">{t.errors.generic}</p>}
          <div className="row">
            <button type="submit" className="save" disabled={busy}>{busy ? t.saving : next ? t.saveAndBack : t.save}</button>
            {next && <Link href={next} legacyBehavior passHref><a className="back">{t.back}</a></Link>}
          </div>
        </form>
      </main>
      <FooterTiroirWeb />
      <style jsx>{`
        .wrap { max-width: 640px; width: 100%; box-sizing: border-box; margin: 0 auto; padding: 32px 24px 64px; font-family: var(--font-body); color: var(--ink); }
        h1 { font-size: 26px; margin: 0 0 8px; }
        .intro { margin: 0 0 16px; line-height: 1.6; color: var(--muted); }
        .note { background: var(--beige); border-radius: 10px; padding: 10px 12px; font-size: 14px; margin: 0 0 16px; }
        form { background: var(--white); border: 1px solid var(--border-light); border-radius: var(--radius); padding: 20px; display: flex; flex-direction: column; }
        label { font-size: 13px; font-weight: 700; margin: 14px 0 6px; }
        label:first-child { margin-top: 0; }
        input { padding: 10px 12px; border: 1px solid var(--border); border-radius: 10px; font: inherit; font-size: 16px; }
        input[aria-invalid='true'] { border-color: var(--error); }
        .hint { font-size: 12px; color: var(--muted); margin: 6px 0 0; }
        .err { font-size: 13px; color: var(--error); margin: 6px 0 0; }
        .ok { font-size: 14px; color: var(--success, var(--ink)); font-weight: 700; margin: 12px 0 0; }
        .row { display: flex; align-items: center; gap: 14px; margin-top: 18px; }
        .save { padding: 10px 18px; border: none; border-radius: 12px; background: var(--orange); color: var(--white); font: inherit; font-weight: 700; cursor: pointer; }
        .save:disabled { opacity: 0.6; }
        .back { color: var(--muted); font-size: 14px; }
      `}</style>
    </>
  )
}
