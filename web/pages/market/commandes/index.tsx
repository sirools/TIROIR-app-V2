// pages/market/commandes/index.tsx — mes achats et mes ventes sur le Market.
import type { GetServerSidePropsContext } from 'next'
import Link from 'next/link'
import MarketShell, { useMarket } from '../../../components/market/MarketShell'
import { requireMarketPage } from '../../../lib/market/access'
import { loadMyOrders, type OrderView } from '../../../lib/market/server'
import { fill } from '../../../locales'

type Props = { purchases: OrderView[]; sales: OrderView[]; testMode: boolean }

export async function getServerSideProps(ctx: GetServerSidePropsContext) {
  const g = await requireMarketPage(ctx)
  if (!g.ok) return g.result
  const { admin, user, env } = g.m
  const { purchases, sales } = await loadMyOrders(admin, user.id, env.mode)
  return { props: { purchases, sales, testMode: env.mode === 'test' } }
}

function OrderList({ orders }: { orders: OrderView[] }) {
  const { t, money } = useMarket()
  if (!orders.length) return <p className="mk-meta">{t.orders.empty}</p>
  return (
    <div className="mk-grid">
      {orders.map(o => (
        <Link key={o.id} href={`/market/commandes/${o.id}`} legacyBehavior passHref>
          <a className="mk-tile">
            <div className="mk-img">{o.photo ? <img src={o.photo} alt="" /> : '📦'}</div>
            <div className="mk-body">
              <p className="mk-name">{o.title}</p>
              <span className="mk-badge">{t.orderStatus[o.status]}</span>
              <p className="mk-meta">{fill(o.role === 'buyer' ? t.orders.seller : t.orders.buyer, { name: o.counterpart })}</p>
              <p className="mk-meta">{money(o.role === 'buyer' ? o.amounts.buyerTotalCents : o.amounts.sellerNetCents)}</p>
            </div>
          </a>
        </Link>
      ))}
    </div>
  )
}

export default function OrdersPage({ purchases, sales, testMode }: Props) {
  const { t } = useMarket()
  return (
    <MarketShell title={t.orders.title} testMode={testMode} wide>
      <h1 className="mk-title">{t.orders.title}</h1>
      <h2 className="mk-h2">{t.orders.purchases}</h2>
      <OrderList orders={purchases} />
      <h2 className="mk-h2">{t.orders.sales}</h2>
      <OrderList orders={sales} />
    </MarketShell>
  )
}
