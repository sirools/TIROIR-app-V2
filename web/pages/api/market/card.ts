// POST /api/market/card — enregistrer une carte pour pouvoir enchérir
// (Checkout en mode « setup », SetupIntent). La carte n'est jamais débitée
// à l'insu du membre : s'il gagne, il revient payer lui-même.
//   { listing?: uuid, locale } → { url }
import type { NextApiRequest, NextApiResponse } from 'next'
import { requireMarketApi } from '../../../lib/market/access'
import { stripeClient } from '../../../lib/stripe/api'
import { siteUrl } from '../../../lib/stripeConfig'
import { asLocale, localePrefix } from '../../../lib/localeRouting'
import { COPIES, fill } from '../../../locales'
import { ensureCustomer } from '../../../lib/market/server'
import { setupCheckout } from '../../../lib/market/stripe'
import { isUuid } from '../../../lib/market/rules'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const m = await requireMarketApi(req, res)
  if (!m) return
  if (req.method !== 'POST') return res.status(405).json({ error: 'METHOD' })
  const body = (req.body ?? {}) as Record<string, unknown>
  const locale = asLocale(typeof body.locale === 'string' ? body.locale : undefined)
  const back = `${siteUrl()}${localePrefix(locale)}/market${isUuid(body.listing) ? `/${body.listing}` : ''}`
  const sep = back.includes('?') ? '&' : '?'
  try {
    const stripe = stripeClient(m.env)
    const customer = await ensureCustomer(m.admin, stripe, m.user.id, m.user.email ?? null, m.env.mode)
    const url = await setupCheckout(stripe, {
      customer, userId: m.user.id, locale,
      notice: fill(COPIES[locale].market.listing.cardNeeded, { hours: m.cfg.paymentHours }),
      successUrl: `${back}${sep}carte=ok&session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: back,
    })
    return res.status(200).json({ url })
  } catch (e) {
    console.error('[market/card]', (e as Error).message)
    return res.status(502).json({ error: 'STRIPE' })
  }
}
