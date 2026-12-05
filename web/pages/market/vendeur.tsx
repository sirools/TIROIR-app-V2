// pages/market/vendeur.tsx — compte vendeur (Stripe Connect). Au retour de
// l'onboarding Stripe, l'état du compte est relu chez Stripe (le webhook
// account.updated le tient aussi à jour). Tiroir ne voit ni les papiers ni
// le RIB : seulement « prêt » ou ce qui manque.
import type { GetServerSidePropsContext } from 'next'
import Link from 'next/link'
import { useState } from 'react'
import MarketShell, { postJson, useMarket } from '../../components/market/MarketShell'
import { requireMarketPage } from '../../lib/market/access'
import { stripeClient } from '../../lib/stripe/api'
import { loadSeller, syncSeller } from '../../lib/market/server'
import { sellerReady } from '../../lib/market/stripe'
import { isUuid } from '../../lib/market/rules'
import { fill } from '../../locales'

type Props = { exists: boolean; ready: boolean; payouts: boolean; due: number; object: string | null; testMode: boolean }

export async function getServerSideProps(ctx: GetServerSidePropsContext) {
  const g = await requireMarketPage(ctx)
  if (!g.ok) return g.result
  const { admin, user, env } = g.m
  let seller = await loadSeller(admin, user.id, env.mode)
  if (seller) {
    try { seller = await syncSeller(admin, stripeClient(env), seller.stripe_account_id) } catch (e) { console.error('[market/vendeur]', (e as Error).message) }
  }
  return {
    props: {
      exists: !!seller, ready: sellerReady(seller), payouts: !!seller?.payouts_enabled,
      due: seller?.requirements_due.length ?? 0, object: isUuid(ctx.query.object) ? ctx.query.object : null,
      testMode: env.mode === 'test',
    },
  }
}

export default function SellerPage({ exists, ready, due, object, testMode }: Props) {
  const { t, locale } = useMarket()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  async function go(action: 'onboard' | 'dashboard') {
    setBusy(true); setError(false)
    const r = await postJson<{ url: string }>('/api/market/seller', { action, locale, object })
    if (r.ok && r.data.url) { window.location.href = r.data.url; return }
    setError(true); setBusy(false)
  }
  return (
    <MarketShell title={t.seller.title} testMode={testMode}>
      <h1 className="mk-title">{t.seller.title}</h1>
      <p className="mk-intro">{t.seller.intro}</p>
      <div className="mk-card">
        {ready ? <p className="mk-ok">{t.seller.ready}</p> : exists && <p className="mk-alert">{t.seller.pending}{due > 0 ? ` ${fill(t.seller.requirements, { n: due })}` : ''}</p>}
        {error && <p className="mk-alert" role="alert">{t.orders.errors.generic}</p>}
        <div className="mk-actions">
          {!ready && <button type="button" className="mk-primary" disabled={busy} onClick={() => go('onboard')}>{exists ? t.seller.resume : t.seller.start}</button>}
          {exists && <button type="button" className="mk-ghost" disabled={busy} onClick={() => go('dashboard')}>{t.seller.dashboard}</button>}
          {ready && object && <Link href={`/market/nouvelle?object=${object}`} legacyBehavior passHref><a className="mk-primary">{t.seller.back}</a></Link>}
        </div>
      </div>
    </MarketShell>
  )
}
