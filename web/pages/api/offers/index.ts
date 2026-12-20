// pages/api/offers/index.ts — « Faire une offre » depuis la fiche de vente
// d'un objet partagé (/s/<jeton>/<objet>/vente). Voir lib/offerServer.ts.
//
//   connecté      l'offre part aussitôt dans une conversation privée avec
//                 le vendeur ; il reçoit un e-mail (montant, pseudo, lien),
//                 l'acheteur une copie. Un compte sans pseudo en choisit un ;
//   sans compte   pseudo + e-mail : l'offre attend que le visiteur ouvre le
//                 lien reçu par e-mail (cet e-mail lui sert de copie) ;
//   aux enchères  l'objet est dans une vente aux enchères ouverte : un
//                 compte enchérit (place_auction_bid), un invité est
//                 renvoyé vers la page de la vente.
//
// Garde-fous : partage valide et mot de passe s'il en a un, piège à robots
// (champ caché `website`), débit par IP et par adresse (RATE_LIMITED),
// vendeur exclu de son propre objet. L'adresse saisie n'est jamais
// renvoyée ni montrée au vendeur.
import { buyerAllowed } from '../../../lib/proSalesServer'
import { PRO_REQUIRED } from '../../../lib/proSales'
import type { NextApiRequest, NextApiResponse } from 'next'
import { createPagesServerClient } from '@supabase/auth-helpers-nextjs'
import { adminSupabase } from '../../../lib/supabase'
import { hasSignedCookie } from '../../../lib/shareCookieSignature'
import { asLocale } from '../../../lib/localeRouting'
import { parseEmail, parsePseudo } from '../../../lib/messaging'
import { parseOffer } from '../../../lib/saleSheet'
import { clientIp, contactSeller, formatAmount, offersReady, originOf } from '../../../lib/messagingServer'
import { loadOfferTarget, offerMessage, parseOfferNote } from '../../../lib/offerServer'
import { COPIES, fill } from '../../../locales'
import { bidAllowed, loadAuctionByToken } from '../../../lib/auctionServer'
import { currentLeader, notifyBid } from '../../../lib/auctionClose'

const STATUS = { OWN_LISTING: 403, RATE_LIMITED: 429, PSEUDO_REQUIRED: 400, PSEUDO_TAKEN: 409, EMAIL_FAILED: 503, DB: 500 } as const
const BID_ERRORS: Record<string, number> = { AUCTION_NOT_FOUND: 404, AUCTION_CLOSED: 409, OWN_AUCTION: 403, BID_TOO_LOW: 409 }

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' })
  }
  const body = (req.body ?? {}) as Record<string, unknown>
  const admin = adminSupabase()
  if (!(await offersReady(admin))) return res.status(503).json({ error: 'NOT_READY' })

  const found = await loadOfferTarget(admin, String(body.token ?? '').trim(), String(body.objectId ?? '').trim())
  if (!found.ok) return res.status(found.error === 'EXPIRED' ? 410 : 404).json({ error: found.error })
  const target = found.target
  if (target.closed) return res.status(409).json({ error: 'CLOSED' })
  if (target.reserved) return res.status(409).json({ error: 'RESERVED' })

  // getUser() et non getSession() : le jeton est vérifié auprès de Supabase.
  const { data: { user } } = await createPagesServerClient({ req, res }).auth.getUser()
  if (user?.id === target.sellerId) return res.status(403).json({ error: 'OWN_LISTING' })
  if (target.passwordHash && !hasSignedCookie(target.shareToken, req, target.passwordHash)) {
    return res.status(403).json({ error: 'PASSWORD_REQUIRED' })
  }

  // Vendeur professionnel (fiche de facturation) : vente entre professionnels
  // (lib/proSales.ts), un compte et une entreprise. Chez un particulier, rien ne change.
  if (!(await buyerAllowed(admin, target.sellerId, user?.id))) {
    return res.status(user ? 403 : 401).json({ error: PRO_REQUIRED, ...(target.auctionToken ? { auction: target.auctionToken } : {}) })
  }

  // Piège à robots : un humain ne voit pas ce champ. Même réponse qu'un envoi réussi.
  if (typeof body.website === 'string' && body.website.trim()) return res.status(200).json({ ok: true, pending: true })

  const amount = parseOffer(String(body.amount ?? ''))
  if (amount === null) return res.status(400).json({ error: 'INVALID_AMOUNT' })
  const note = parseOfferNote(body.body)
  if (note === null) return res.status(400).json({ error: 'INVALID_MESSAGE' })
  const locale = asLocale(typeof body.locale === 'string' ? body.locale : null)

  // Aux enchères : l'offre est une enchère, avec les règles de la salle des ventes.
  if (target.auctionToken) {
    if (!user) return res.status(409).json({ error: 'IN_AUCTION', auction: target.auctionToken })
    if (!(await bidAllowed(admin, user.id))) return res.status(429).json({ error: 'RATE_LIMITED' })
    const auction = await loadAuctionByToken(admin, target.auctionToken)
    const previousLeader = auction ? await currentLeader(admin, auction.id) : null
    const { error } = await admin.rpc('place_auction_bid', { p_token: target.auctionToken, p_bidder: user.id, p_amount: amount })
    if (error) {
      const known = Object.keys(BID_ERRORS).find(code => error.message.includes(code))
      if (known === 'OWN_AUCTION') return res.status(403).json({ error: 'OWN_LISTING' })
      if (known === 'AUCTION_CLOSED' || known === 'AUCTION_NOT_FOUND') return res.status(409).json({ error: 'CLOSED' })
      if (known) return res.status(BID_ERRORS[known]).json({ error: known, auction: target.auctionToken })
      console.error('[offres] place_auction_bid', error.message)
      return res.status(500).json({ error: 'INTERNAL_ERROR' })
    }
    if (auction) {
      await notifyBid(admin, { auction, bidderId: user.id, amount, previousLeader, origin: originOf(req) })
        .catch(e => console.error('[offres] notification d’enchère', e))
    }
    return res.status(201).json({ ok: true, bid: true, auction: target.auctionToken })
  }

  let buyer: { userId: string; pseudo: string | null } | { name: string; email: string }
  if (user) {
    const wanted = typeof body.pseudo === 'string' && body.pseudo.trim() ? parsePseudo(body.pseudo) : null
    if (typeof body.pseudo === 'string' && body.pseudo.trim() && !wanted) return res.status(400).json({ error: 'INVALID_NAME' })
    buyer = { userId: user.id, pseudo: wanted }
  } else {
    const name = parsePseudo(body.name)
    if (!name) return res.status(400).json({ error: 'INVALID_NAME' })
    const email = parseEmail(body.email)
    if (!email) return res.status(400).json({ error: 'INVALID_EMAIL' })
    buyer = { name, email }
  }

  // Le message du fil, dans la langue de l'acheteur : « Offre de 2 400 € pour « Apple Vision Pro ». »
  const line = fill(COPIES[locale].share.sale.offerMessage, { amount: formatAmount(locale, amount, target.currency), title: target.title })
  const result = await contactSeller(admin, {
    listing: { kind: 'object', id: target.objectId, sellerId: target.sellerId, title: target.title, shareToken: target.shareToken },
    buyer, text: offerMessage(line, note), offer: { amount, currency: target.currency },
    locale, ip: clientIp(req), origin: originOf(req),
  })
  if (!result.ok) return res.status(STATUS[result.error]).json({ error: result.error })
  // L'identifiant du fil ne part qu'à un compte : un invité y entre par le lien de son e-mail.
  return res.status(201).json(result.pending
    ? { ok: true, pending: true }
    : { ok: true, pending: false, threadId: result.threadId, notified: result.notified })
}
