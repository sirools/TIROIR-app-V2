// pages/market/index.tsx — accueil de Tiroir Market : les ventes ouvertes
// à tous les membres, mes ventes, mes enchères et invitations. Derrière le
// drapeau market_enabled (404 sinon, lib/market/access.ts).
import type { GetServerSidePropsContext } from 'next'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import MarketShell, { useDuration, useMarket } from '../../components/market/MarketShell'
import { requireMarketPage } from '../../lib/market/access'
import { loadMarketHome, type ListingCard } from '../../lib/market/server'
import { fill } from '../../locales'

type Props = { open: ListingCard[]; mine: ListingCard[]; bidding: ListingCard[]; testMode: boolean; serverNow: string }

export async function getServerSideProps(ctx: GetServerSidePropsContext) {
  const g = await requireMarketPage(ctx)
  if (!g.ok) return g.result
  const home = await loadMarketHome(g.m.admin, g.m.user.id, g.m.env.mode)
  return { props: { ...home, testMode: g.m.env.mode === 'test', serverNow: new Date().toISOString() } }
}

function Tiles({ items, offset }: { items: ListingCard[]; offset: number }) {
  const { t, money } = useMarket()
  const duration = useDuration()
  const [now, setNow] = useState(() => Date.now() + offset)
  useEffect(() => { const i = setInterval(() => setNow(Date.now() + offset), 30_000); return () => clearInterval(i) }, [offset])
  if (!items.length) return <p className="mk-meta">{t.home.empty}</p>
  return (
    <div className="mk-grid">
      {items.map(l => (
        <Link key={l.id} href={`/market/${l.id}`} legacyBehavior passHref>
          <a className="mk-tile">
            <div className="mk-img">{l.photo ? <img src={l.photo} alt="" /> : <span aria-hidden="true">📦</span>}</div>
            <div className="mk-body">
              <p className="mk-name">{l.title}</p>
              <span className="mk-badge">{t.status[l.status]}</span>
              {l.mode === 'invite' && <span className="mk-badge">{t.home.invitation}</span>}
              {l.leading && l.status === 'live' && <span className="mk-badge">{t.home.leading}</span>}
              <p className="mk-meta">{money(l.priceCents)} · {fill(t.home.bids, { n: l.bidCount })}</p>
              {l.status === 'live' && <p className="mk-meta">{fill(t.home.endsIn, { time: duration(Date.parse(l.endsAt) - now) })}</p>}
            </div>
          </a>
        </Link>
      ))}
    </div>
  )
}

export default function MarketHome({ open, mine, bidding, testMode, serverNow }: Props) {
  const { t } = useMarket()
  // Les comptes à rebours suivent l'heure du serveur, pas celle de l'appareil.
  const [offset] = useState(() => Date.parse(serverNow) - Date.now())
  return (
    <MarketShell title={t.title} testMode={testMode} wide>
      <h1 className="mk-title">{t.title}</h1>
      <p className="mk-intro">{t.tagline}</p>
      <h2 className="mk-h2">{t.home.open}</h2>
      <Tiles items={open} offset={offset} />
      <h2 className="mk-h2">{t.home.bidding}</h2>
      <Tiles items={bidding} offset={offset} />
      <h2 className="mk-h2">{t.home.mine}</h2>
      <p className="mk-meta" style={{ marginBottom: 12 }}>{t.home.sellHint}</p>
      <Tiles items={mine} offset={offset} />
    </MarketShell>
  )
}
