// La salle des ventes, bouclée (étape 4 du brief du 16/12/2026) :
//   · à chaque enchère, le vendeur est prévenu, et celui qu'elle dépasse aussi ;
//   · à l'heure de fin, la vente est close une seule fois (auctions.closed_at,
//     mise à jour conditionnelle) : le gagnant et le vendeur reçoivent chacun
//     un e-mail et se retrouvent dans une conversation privée, ouverte par un
//     message automatique, pour convenir de la remise en main propre. Sans
//     gagnant (aucune enchère, réserve non atteinte), le vendeur est prévenu.
//
// Appelé par le cron (/api/cron/encheres, toutes les 5 minutes par pg_cron)
// et par la première visite de la page après la fin : qui arrive le premier
// clôt, l'autre ne fait rien. Un e-mail qui ne part pas (quota Resend…) est
// journalisé ; la vente reste close — mieux vaut un e-mail manquant que deux.
// Aucun paiement : l'argent se règle entre les deux, à la remise.
import type { SupabaseClient } from '@supabase/supabase-js'
import { COPIES, intlLocale } from '../locales'
import { localePrefix, type Locale } from './localeRouting'
import { outcome, minNextBid, topBid, type BidRow } from './auction'
import type { AuctionRecord } from './auctionServer'
import { renderAuctionEmail, type AuctionEmailKind, type AuctionEmailVars } from './auctionEmails'
import { formatAmount, memberContact, messagingNames, openWinnerThread, threadLink } from './messagingServer'
import { sendEmail } from './ululeServer'

const FROM = 'Tiroir <hello@tiroir.app>'
const CLOSE_BATCH = 25
/**
 * Marge avant de clore : l'heure du serveur du site et celle de la base
 * peuvent différer de quelques secondes. Sans marge, une enchère posée à la
 * dernière seconde (acceptée par la base) pourrait manquer au calcul du
 * gagnant. Audit des ventes, point 3.
 */
export const CLOSE_GRACE_MS = 60_000
/** Le vendeur reçoit au plus un e-mail « nouvelle enchère » par vente toutes les 10 minutes. */
export const NEW_BID_EMAIL_GAP_MS = 10 * 60_000

const auctionLink = (origin: string, locale: Locale, token: string) => `${origin}${localePrefix(locale)}/ventes/${token}`

/** « lundi 21 décembre à 20:00 », heure de Paris, dans la langue du destinataire. */
export function formatEnd(locale: Locale, iso: string): string {
  return new Date(iso).toLocaleString(intlLocale(locale), {
    weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris',
  })
}

async function bidsOf(admin: SupabaseClient, auctionId: string): Promise<BidRow[]> {
  const { data } = await admin.from('auction_bids').select('id, bidder_id, amount, created_at').eq('auction_id', auctionId)
    .order('created_at', { ascending: false }).limit(2000)
  return (data ?? []).map(b => ({ id: b.id as string, bidder_id: b.bidder_id as string, amount: Number(b.amount), created_at: b.created_at as string }))
}

/** Envoie un e-mail d'enchère à un compte, dans sa langue. Rend faux s'il n'est pas parti. */
async function mail(
  admin: SupabaseClient, userId: string, kind: AuctionEmailKind, auctionId: string,
  vars: (locale: Locale) => AuctionEmailVars,
): Promise<boolean> {
  const contact = await memberContact(admin, userId)
  if (!contact) return false
  const sent = await sendEmail({
    to: contact.email, from: FROM,
    email: renderAuctionEmail(COPIES[contact.locale].auctions, contact.locale, kind, vars(contact.locale)),
  })
  if (!sent.ok) console.error(`[enchères] e-mail « ${kind} » non envoyé (vente ${auctionId})`, sent.error)
  return sent.ok
}

/** Le premier enchérisseur avant une nouvelle offre : à prévenir s'il est dépassé. */
export async function currentLeader(admin: SupabaseClient, auctionId: string): Promise<string | null> {
  return topBid(await bidsOf(admin, auctionId))?.bidder_id ?? null
}

/**
 * Après une enchère acceptée : le vendeur reçoit « nouvelle enchère », et
 * l'ancien premier, s'il n'est pas l'auteur, « quelqu'un a offert plus ».
 */
export async function notifyBid(admin: SupabaseClient, input: {
  auction: AuctionRecord; bidderId: string; amount: number; previousLeader: string | null; origin: string
}): Promise<void> {
  const { auction, bidderId, amount, previousLeader, origin } = input
  const bids = await bidsOf(admin, auction.id)
  const names = await messagingNames(admin, [bidderId])
  const name = names.get(bidderId) || '—'
  const base = (locale: Locale) => ({
    title: auction.title,
    amount: formatAmount(locale, amount, auction.currency),
    end: formatEnd(locale, auction.ends_at),
    link: auctionLink(origin, locale, auction.token),
  })
  // Rafale d'enchères : le vendeur n'est pas prévenu à chaque fois (quota d'e-mails). L'e-mail de fin donne le résultat.
  const previous = bids.find(b => !(b.bidder_id === bidderId && b.amount === amount))
  const sellerNeedsMail = !previous || Date.now() - new Date(previous.created_at).getTime() >= NEW_BID_EMAIL_GAP_MS
  await Promise.all([
    !sellerNeedsMail ? Promise.resolve(true) : mail(admin, auction.user_id, 'newBid', auction.id, locale => ({
      ...base(locale), name,
      bids: COPIES[locale].inventory.auction[bids.length === 1 ? 'bidsOne' : 'bidsOther'].replace('{n}', String(bids.length)),
    })),
    previousLeader && previousLeader !== bidderId && previousLeader !== auction.user_id
      ? mail(admin, previousLeader, 'outbid', auction.id, locale => ({
        ...base(locale), min: formatAmount(locale, minNextBid(auction, bids), auction.currency),
      }))
      : Promise.resolve(true),
  ])
}

export type CloseResult = 'won' | 'unsold' | 'skipped' | 'error'

/**
 * Clôt une vente terminée, une seule fois. `skipped` : pas encore finie,
 * retirée, ou déjà close (par le cron ou par une visite).
 */
export async function closeAuction(
  admin: SupabaseClient, auction: AuctionRecord, origin: string, now: number = Date.now(), opts: { immediate?: boolean } = {},
): Promise<CloseResult> {
  // `immediate` : adjugée par le vendeur, la fin vient d'être posée, pas de délai de grâce à attendre.
  const grace = opts.immediate ? 0 : CLOSE_GRACE_MS
  if (auction.cancelled_at || new Date(auction.ends_at).getTime() + grace > now) return 'skipped'
  const claimed = await admin.from('auctions').update({ closed_at: new Date(now).toISOString() })
    .eq('id', auction.id).is('closed_at', null).is('cancelled_at', null).select('id')
  if (claimed.error) {
    // Colonne closed_at absente : migration 20261216130000 pas encore appliquée, rien à clore.
    if (claimed.error.code === '42703' || /closed_at/.test(claimed.error.message ?? '')) return 'skipped'
    console.error(`[enchères] clôture impossible (vente ${auction.id})`, claimed.error.message)
    return 'error'
  }
  if (!claimed.data?.length) return 'skipped'

  const bids = await bidsOf(admin, auction.id)
  const result = outcome(auction, bids, now)
  if (!result.winner) {
    await mail(admin, auction.user_id, 'unsold', auction.id, locale => ({
      title: auction.title, amount: '', link: auctionLink(origin, locale, auction.token),
    }))
    return 'unsold'
  }

  const winner = result.winner
  const thread = await openWinnerThread(admin, {
    auction, winnerId: winner.bidder_id,
    text: locale => COPIES[locale].auctions.wonAuto.replace('{amount}', formatAmount(locale, winner.amount, auction.currency)),
  })
  const names = await messagingNames(admin, [auction.user_id, winner.bidder_id])
  const link = (locale: Locale, who: 'seller' | 'buyer') => thread.ok
    ? threadLink(origin, locale, thread.threadId, thread[who])
    : auctionLink(origin, locale, auction.token)
  await Promise.all([
    mail(admin, winner.bidder_id, 'won', auction.id, locale => ({
      title: auction.title, amount: formatAmount(locale, winner.amount, auction.currency),
      seller: names.get(auction.user_id) || '—', link: link(locale, 'buyer'),
    })),
    mail(admin, auction.user_id, 'sold', auction.id, locale => ({
      title: auction.title, amount: formatAmount(locale, winner.amount, auction.currency),
      name: names.get(winner.bidder_id) || '—', link: link(locale, 'seller'),
    })),
  ])
  // Paiement en ligne (si le vendeur le reçoit) : la commande du gagnant s'ouvre, 48 h pour payer.
  await (await import('./market/sales')).openOrderFor(admin, { source: 'auction', token: auction.token }, now)
  return 'won'
}

export type HammerResult =
  | { ok: true; amount: number }
  | { ok: false; error: 'NOT_ALLOWED' | 'CHANGED' | 'DB' }

/**
 * « Adjuger maintenant » : le vendeur n'attend pas la fin et vend au meilleur
 * enchérisseur, au montant qu'il a vu (`expectedBidId`, sinon CHANGED : une
 * enchère est arrivée entre-temps, la page se recharge). Seulement une vente
 * ouverte, avec au moins une enchère, réserve atteinte. La fin est posée à
 * maintenant (l'enchère suivante est refusée par place_auction_bid), puis la
 * vente est close comme à l'heure : e-mails, conversation, commande à payer.
 */
export async function hammerAuction(
  admin: SupabaseClient, auction: AuctionRecord, expectedBidId: string, origin: string, now: number = Date.now(),
): Promise<HammerResult> {
  const bids = await bidsOf(admin, auction.id)
  const result = outcome(auction, bids, now)
  const top = topBid(bids)
  if (result.state !== 'open' || !top || !result.reserveMet) return { ok: false, error: 'NOT_ALLOWED' }
  if (top.id !== expectedBidId) return { ok: false, error: 'CHANGED' }

  const endsAt = new Date(now).toISOString()
  const ended = await admin.from('auctions').update({ ends_at: endsAt })
    .eq('id', auction.id).is('cancelled_at', null).is('handed_over_at', null).gt('ends_at', endsAt).select('id')
  if (ended.error) return { ok: false, error: 'DB' }
  if (!ended.data?.length) return { ok: false, error: 'NOT_ALLOWED' }

  const closed = await closeAuction(admin, { ...auction, ends_at: endsAt }, origin, now, { immediate: true })
  if (closed === 'error') return { ok: false, error: 'DB' }
  // Une enchère glissée juste avant la fin l'emporte : elle est plus haute, le vendeur y gagne.
  const winner = topBid(await bidsOf(admin, auction.id))
  return { ok: true, amount: winner?.amount ?? top.amount }
}

export type CloseReport = { ready: boolean; closed: { id: string; result: CloseResult }[] }

/** Le cron : clôt les ventes finies qui ne le sont pas encore, par paquets. */
export async function closeDueAuctions(admin: SupabaseClient, origin: string, now: number = Date.now()): Promise<CloseReport> {
  const { data, error } = await admin.from('auctions')
    .select('id, user_id, token, title, object_ids, start_price, reserve_price, currency, password_hash, ends_at, cancelled_at, handed_over_at, created_at')
    .is('closed_at', null).is('cancelled_at', null).lte('ends_at', new Date(now - CLOSE_GRACE_MS).toISOString())
    .order('ends_at').limit(CLOSE_BATCH)
  // Sans la colonne closed_at (migration 20261216130000 pas encore appliquée) : rien à faire.
  if (error) return { ready: false, closed: [] }
  const closed: CloseReport['closed'] = []
  for (const row of data ?? []) {
    const auction = { ...row, start_price: Number(row.start_price), reserve_price: row.reserve_price === null ? null : Number(row.reserve_price) } as AuctionRecord
    closed.push({ id: auction.id, result: await closeAuction(admin, auction, origin, now) })
  }
  return { ready: true, closed }
}
