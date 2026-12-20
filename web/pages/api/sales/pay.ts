// POST /api/sales/pay — « Payer » une vente de Tiroir en ligne (Stripe Checkout).
//   { source: 'offer', offerId } | { source: 'auction', token } | { source: 'fixed', shareToken, objectId },
//   delivery: 'hand' | 'fr' | 'eu' | 'world' ('post' = France), locale
//   → { url } (page Stripe) ; 401 LOGIN sans compte ; 409 + code sinon.
// Rien n'est payé ici : le webhook du Market (checkout.session.completed)
// enregistre le paiement. Voir lib/market/sales.ts.
import type { NextApiRequest, NextApiResponse } from 'next'
import { createServerSupabaseClient } from '@supabase/auth-helpers-nextjs'
import { adminSupabase } from '../../../lib/supabase'
import { siteUrl } from '../../../lib/stripeConfig'
import { asLocale } from '../../../lib/localeRouting'
import { loadSale, parseSaleRef, startSalePayment } from '../../../lib/market/sales'
import { buyerAllowed } from '../../../lib/proSalesServer'
import { PRO_REQUIRED } from '../../../lib/proSales'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'POST') return res.status(405).json({ error: 'METHOD' })
  const body = (req.body ?? {}) as Record<string, unknown>
  const ref = parseSaleRef(body)
  if (!ref) return res.status(400).json({ error: 'NOT_FOUND' })
  const { data: { user } } = await createServerSupabaseClient({ req, res }).auth.getUser()
  if (!user) return res.status(401).json({ error: 'LOGIN' })
  // Vendeur professionnel : vente entre professionnels (lib/proSales.ts), l'acheteur est une entreprise.
  const sale = await loadSale(adminSupabase(), ref)
  if (sale && !(await buyerAllowed(adminSupabase(), sale.sellerId, user.id))) return res.status(403).json({ error: PRO_REQUIRED })
  const r = await startSalePayment(adminSupabase(), {
    ref, buyerId: user.id, buyerEmail: user.email ?? null, delivery: body.delivery, donationPercent: body.donationPercent,
    locale: asLocale(typeof body.locale === 'string' ? body.locale : undefined), origin: siteUrl(),
  })
  if (!r.ok) return res.status(r.error === 'STRIPE' || r.error === 'DB' ? 502 : r.error === 'OFF' ? 404 : 409).json({ error: r.error })
  return res.status(200).json({ url: r.url, orderId: r.orderId })
}
