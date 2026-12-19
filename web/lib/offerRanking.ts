// Offres reçues, regroupées par objet et classées : pour l'onglet Ventes
// (pages/ventes/index.tsx). Plusieurs acheteurs font une offre sur la même
// veste : le vendeur voit qui propose combien, du plus offrant au moins
// offrant, avec l'historique de chaque négociation, et accepte la meilleure
// en un geste (les autres sont closes avec un message poli,
// closeOtherOffers dans lib/messagingServer.ts).
//
// Règles pures, sans base (testées par __tests__/offerRanking.test.ts).
// Une offre compte si elle est ouverte, faite par l'acheteur et remise
// (delivered_at : l'invité a confirmé son adresse). Les acheteurs ne voient
// jamais les offres des autres : ce classement n'existe que pour le vendeur.

export type OfferRow = {
  id: string
  thread_id: string
  object_id: string
  author_role: 'buyer' | 'seller'
  amount: number
  currency: string
  status: 'open' | 'accepted' | 'declined' | 'countered' | 'closed'
  delivered_at: string | null
  created_at: string
}

export type OfferStep = { by: 'buyer' | 'seller'; amount: number; currency: string; at: string }

export type RankedOffer = {
  rank: number
  threadId: string
  offerId: string
  from: string
  amount: number
  currency: string
  at: string
  /** La négociation dans ce fil, de la plus ancienne à la plus récente (6 au plus). */
  history: OfferStep[]
}

export type OfferGroup = {
  objectId: string
  title: string
  /** Du plus offrant au moins offrant ; à montant égal, le premier arrivé d'abord. */
  offers: RankedOffer[]
  lastAt: string
}

export const HISTORY_MAX = 6

/** Une offre à laquelle le vendeur doit répondre. */
export function isPending(o: OfferRow): boolean {
  return o.status === 'open' && o.author_role === 'buyer' && o.delivered_at !== null
}

const byAmountThenTime = (a: { amount: number; at: string }, b: { amount: number; at: string }) =>
  b.amount - a.amount || a.at.localeCompare(b.at)

/**
 * Regroupe par objet les offres en attente et les classe.
 * `rows` : toutes les offres des fils concernés (pour l'historique).
 * Groupes : le plus récemment actif d'abord.
 */
export function rankOffers(
  rows: OfferRow[],
  names: Map<string, string>,
  titles: Map<string, string>,
): OfferGroup[] {
  const byThread = new Map<string, OfferRow[]>()
  for (const r of rows) {
    if (r.delivered_at === null) continue
    const list = byThread.get(r.thread_id) ?? []
    list.push(r)
    byThread.set(r.thread_id, list)
  }

  const groups = new Map<string, OfferGroup>()
  for (const [threadId, list] of Array.from(byThread.entries())) {
    list.sort((a, b) => a.created_at.localeCompare(b.created_at))
    // La dernière offre ouverte de l'acheteur : celle à laquelle répondre.
    const pending = list.filter(isPending).at(-1)
    if (!pending) continue
    const offer: RankedOffer = {
      rank: 0,
      threadId,
      offerId: pending.id,
      from: names.get(threadId) || '—',
      amount: Number(pending.amount),
      currency: pending.currency || 'EUR',
      at: pending.created_at,
      history: list.slice(-HISTORY_MAX).map(r => ({ by: r.author_role, amount: Number(r.amount), currency: r.currency || 'EUR', at: r.created_at })),
    }
    const group = groups.get(pending.object_id) ?? { objectId: pending.object_id, title: titles.get(pending.object_id) ?? 'Tiroir', offers: [], lastAt: '' }
    group.offers.push(offer)
    const last = list[list.length - 1].created_at
    if (last > group.lastAt) group.lastAt = last
    groups.set(pending.object_id, group)
  }

  const out = Array.from(groups.values())
  for (const g of out) {
    g.offers.sort(byAmountThenTime)
    g.offers.forEach((o, i) => { o.rank = i + 1 })
  }
  return out.sort((a, b) => b.lastAt.localeCompare(a.lastAt))
}

/** Nombre d'offres en attente, tous objets confondus. */
export function pendingCount(groups: OfferGroup[]): number {
  return groups.reduce((n, g) => n + g.offers.length, 0)
}
