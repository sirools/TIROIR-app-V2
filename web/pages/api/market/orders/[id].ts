// POST /api/market/orders/:id — actions sur une commande, par son acheteur
// ou son vendeur seulement.
//   acheteur : { action: 'pay', locale }          → { url } (Checkout, en session)
//              { action: 'received' }              → libération immédiate des fonds
//              { action: 'dispute', reason, body, photos: [path] }
//   vendeur  : { action: 'ship', carrier, tracking, label?: path }
//   les deux : { action: 'upload', kind: 'label'|'dispute', ext } → { path, url } (dépôt signé)
import type { NextApiRequest, NextApiResponse } from 'next'
import { requireMarketApi } from '../../../../lib/market/access'
import { engineDeps } from '../../../../lib/market/deps'
import { amountsOf, confirmReceived, declareShipment, markDisputed, MarketError } from '../../../../lib/market/engine'
import { DISPUTE_MAX, isDisputeReason, isUuid, parseShipment } from '../../../../lib/market/rules'
import { ensureCustomer, ownsPath, uploadSlot } from '../../../../lib/market/server'
import { checkoutExpiry, paymentCheckout } from '../../../../lib/market/stripe'
import { siteUrl } from '../../../../lib/stripeConfig'
import { asLocale, localePrefix } from '../../../../lib/localeRouting'
import { COPIES } from '../../../../locales'

const ERR: Record<string, number> = { NOT_BUYER: 403, NOT_SELLER: 403, BAD_STATUS: 409, DISPUTED: 409 }

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const m = await requireMarketApi(req, res)
  if (!m) return
  if (req.method !== 'POST') return res.status(405).json({ error: 'METHOD' })
  const id = req.query.id
  if (!isUuid(id)) return res.status(404).json({ error: 'NOT_FOUND' })
  const d = engineDeps(m.admin, m.env, m.cfg)
  const order = await d.store.getOrder(id)
  const me = m.user.id
  if (!order || (order.buyer_id !== me && order.seller_id !== me)) return res.status(404).json({ error: 'NOT_FOUND' })
  const body = (req.body ?? {}) as Record<string, unknown>

  try {
    switch (body.action) {
      case 'pay': {
        if (order.buyer_id !== me) return res.status(403).json({ error: 'NOT_BUYER' })
        if (order.status !== 'en_attente_paiement') return res.status(409).json({ error: 'BAD_STATUS' })
        if (Date.parse(order.pay_by) <= Date.now()) return res.status(409).json({ error: 'PAYMENT_EXPIRED' })
        const locale = asLocale(typeof body.locale === 'string' ? body.locale : undefined)
        const t = COPIES[locale].market
        const { data: listing } = await m.admin.from('market_listings').select('title').eq('id', order.listing_id).single()
        const amounts = amountsOf(order)
        const customer = await ensureCustomer(m.admin, d.stripe, me, m.user.email ?? null, order.stripe_mode)
        const back = `${siteUrl()}${localePrefix(locale)}/market/commandes/${order.id}`
        const session = await paymentCheckout(d.stripe, {
          orderId: order.id, customer, amounts, handDelivery: order.hand_delivery, locale,
          labels: { item: String(listing?.title ?? 'Tiroir Market').slice(0, 200), shipping: t.orders.amounts.shipping, fee: t.orders.amounts.buyerFee, description: `Tiroir Market — ${String(listing?.title ?? '').slice(0, 100)}` },
          successUrl: `${back}?paiement=ok`, cancelUrl: back, expiresAt: checkoutExpiry(Date.parse(order.pay_by)),
        })
        await d.store.annotateOrder(order.id, { checkout_session_id: session.id })
        return res.status(200).json({ url: session.url })
      }
      case 'ship': {
        const parsed = parseShipment(body, order.hand_delivery)
        if (!parsed.ok) return res.status(400).json({ error: parsed.error })
        if (order.seller_id !== me) return res.status(403).json({ error: 'NOT_SELLER' })
        if (order.status !== 'paye') return res.status(409).json({ error: 'BAD_STATUS' })
        const label = body.label === undefined || body.label === null || body.label === '' ? null : body.label
        if (label !== null && !ownsPath(order.id, label, 'label')) return res.status(400).json({ error: 'upload' })
        const { error } = await m.admin.from('market_shipments').upsert({
          order_id: order.id, carrier: parsed.value.carrier, tracking_number: parsed.value.tracking, label_photo_path: label,
        }, { onConflict: 'order_id' })
        if (error) throw new Error(error.message)
        await declareShipment(d, order, me)
        return res.status(200).json({ ok: true })
      }
      case 'received':
        await confirmReceived(d, order, me)
        return res.status(200).json({ ok: true })
      case 'dispute': {
        if (order.buyer_id !== me) return res.status(403).json({ error: 'NOT_BUYER' })
        if (!isDisputeReason(body.reason)) return res.status(400).json({ error: 'reason' })
        const text = typeof body.body === 'string' ? body.body.trim() : ''
        if (!text || text.length > DISPUTE_MAX) return res.status(400).json({ error: 'body' })
        const photos = Array.isArray(body.photos) ? body.photos : []
        if (photos.length > 8 || !photos.every(p => ownsPath(order.id, p, 'dispute'))) return res.status(400).json({ error: 'upload' })
        if (!['paye', 'expedie', 'recu'].includes(order.status)) return res.status(409).json({ error: 'BAD_STATUS' })
        const { error } = await m.admin.from('market_disputes').insert({ order_id: order.id, opened_by: me, reason: body.reason, body: text, photo_paths: photos })
        if (error) return res.status(409).json({ error: 'BAD_STATUS' })
        await markDisputed(d, order, me)
        return res.status(200).json({ ok: true })
      }
      case 'upload': {
        const kind = body.kind === 'label' ? 'label' : body.kind === 'dispute' ? 'dispute' : null
        if (!kind || (kind === 'label' && order.seller_id !== me) || (kind === 'dispute' && order.buyer_id !== me)) return res.status(403).json({ error: 'upload' })
        const ext = typeof body.ext === 'string' ? body.ext.toLowerCase().replace(/[^a-z]/g, '').slice(0, 5) : 'jpg'
        const slot = await uploadSlot(m.admin, order.id, kind, ext)
        return slot ? res.status(200).json(slot) : res.status(500).json({ error: 'upload' })
      }
      default:
        return res.status(400).json({ error: 'ACTION' })
    }
  } catch (e) {
    if (e instanceof MarketError) return res.status(ERR[e.code] ?? 409).json({ error: ERR[e.code] ? e.code : 'BAD_STATUS' })
    console.error('[market/orders]', (e as Error).message)
    return res.status(502).json({ error: 'generic' })
  }
}
