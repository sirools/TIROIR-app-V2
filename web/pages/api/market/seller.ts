// POST /api/market/seller — compte vendeur Stripe Connect.
//   { action: 'onboard' }    → { url } : onboarding hébergé par Stripe (identité, RIB)
//                               (back: 'ventes' → retour sur « Mes ventes », sinon /market/vendeur)
//   { action: 'dashboard' }  → { url } : tableau de bord Express (versements)
// Le compte connecté est créé au premier passage ; Tiroir ne voit ni les
// papiers ni le RIB (collectés par Stripe).
import type { NextApiRequest, NextApiResponse } from 'next'
import { requireMarketApi } from '../../../lib/market/access'
import { stripeClient } from '../../../lib/stripe/api'
import { siteUrl } from '../../../lib/stripeConfig'
import { asLocale, localePrefix } from '../../../lib/localeRouting'
import { dashboardLink, onboardingLink } from '../../../lib/market/stripe'
import { ensureSeller, loadSeller } from '../../../lib/market/server'
import { isUuid } from '../../../lib/market/rules'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const m = await requireMarketApi(req, res)
  if (!m) return
  if (req.method !== 'POST') return res.status(405).json({ error: 'METHOD' })
  const stripe = stripeClient(m.env)
  const body = (req.body ?? {}) as Record<string, unknown>
  try {
    if (body.action === 'dashboard') {
      const seller = await loadSeller(m.admin, m.user.id, m.env.mode)
      if (!seller) return res.status(409).json({ error: 'NO_ACCOUNT' })
      return res.status(200).json({ url: await dashboardLink(stripe, seller.stripe_account_id) })
    }
    const seller = await ensureSeller(m.admin, stripe, m.user.id, m.user.email ?? null, m.env.mode)
    const object = isUuid(body.object) ? `?object=${body.object}` : ''
    const prefix = `${siteUrl()}${localePrefix(asLocale(typeof body.locale === 'string' ? body.locale : undefined))}`
    const page = body.back === 'ventes' ? `${prefix}/ventes` : `${prefix}/market/vendeur${object}`
    const url = await onboardingLink(stripe, seller.stripe_account_id, page, `${page}${page.includes('?') ? '&' : '?'}reprise=1`)
    return res.status(200).json({ url })
  } catch (e) {
    console.error('[market/seller]', (e as Error).message)
    return res.status(502).json({ error: 'STRIPE' })
  }
}
