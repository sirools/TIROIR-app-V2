// « Faire une offre » depuis la fiche de vente d'un objet partagé
// (/s/<jeton>/<objet>/vente). L'offre part dans la messagerie privée
// (lib/messagingServer.ts, contactSeller) : un fil par objet et par
// acheteur, le montant enregistré à côté du message (sale_offers).
//
// Si l'objet est dans une vente aux enchères ouverte, l'offre devient une
// enchère (place_auction_bid) : deux prix pour un même objet, ce serait
// deux ventes concurrentes.
//
// Mêmes règles d'accès que la page : lien valide, mot de passe si le
// partage en a un (vérifié par la route), objet inclus dans le partage.
import { onOtherPlatform } from './bridges'
import type { SupabaseClient } from '@supabase/supabase-js'
import { BODY_MAX } from './messaging'
import { currencyOf } from './saleSheet'
import { outcome } from './auction'

/** Le mot libre qui accompagne une offre : la place qui reste dans un message, une fois la ligne du montant écrite. */
export const OFFER_NOTE_MAX = 1500
/** Statuts qui ferment la vente. */
const GONE = ['sold', 'given', 'lost']

export type OfferTarget = {
  objectId: string
  shareToken: string
  sellerId: string
  title: string
  currency: string
  /** Hachage du mot de passe du partage, s'il en a un : la route vérifie le cookie signé. */
  passwordHash: string | null
  /** Vendu, donné ou perdu : plus d'offre possible. */
  closed: boolean
  /** Jeton de l'enchère ouverte qui contient cet objet, s'il y en a une. */
  auctionToken: string | null
  /** Une offre a été acceptée : l'objet est réservé, plus d'offre nouvelle. */
  reserved: boolean
}

export type TargetError = 'NOT_FOUND' | 'EXPIRED'

/** Ce sur quoi porte l'offre, vérifié contre le partage. Rien ne part au navigateur d'ici. */
export async function loadOfferTarget(
  admin: SupabaseClient, shareToken: string, objectId: string, now: Date = new Date(),
): Promise<{ ok: true; target: OfferTarget } | { ok: false; error: TargetError }> {
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(shareToken) || !/^[0-9a-f-]{36}$/i.test(objectId)) return { ok: false, error: 'NOT_FOUND' }
  const { data: link } = await admin.from('share_links')
    .select('user_id, object_ids, options, expires_at, is_archived').eq('token', shareToken).maybeSingle()
  if (!link) return { ok: false, error: 'NOT_FOUND' }
  if (link.is_archived || (link.expires_at && new Date(link.expires_at) < now)) return { ok: false, error: 'EXPIRED' }
  const ids: string[] = Array.isArray(link.object_ids) ? link.object_ids : []
  if (!ids.includes(objectId)) return { ok: false, error: 'NOT_FOUND' }

  const { data: o } = await admin.from('objects')
    .select('id, user_id, title, status, value_currency, listing_platform').eq('id', objectId).maybeSingle()
  // L'objet doit appartenir à celui qui a fait le partage.
  if (!o || o.user_id !== link.user_id) return { ok: false, error: 'NOT_FOUND' }

  const { data: accepted } = await admin.from('sale_offers').select('id').eq('object_id', objectId).eq('status', 'accepted').limit(1)
  const { data: running } = await admin.from('auctions').select('token')
    .eq('user_id', link.user_id).is('cancelled_at', null).is('handed_over_at', null)
    .gt('ends_at', now.toISOString()).contains('object_ids', [objectId]).limit(1)
  const wonAtAuction = await promisedAtAuction(admin, link.user_id as string, objectId, now)

  return {
    ok: true,
    target: {
      objectId,
      shareToken,
      sellerId: link.user_id as string,
      title: (o.title as string | null) ?? 'Tiroir',
      currency: currencyOf(o.value_currency as string | null),
      passwordHash: (link.options?.password_protected ? link.options?.password_hash : null) ?? null,
      // En vente ailleurs (Vinted, Vestiaire Collective) : plus d'offre ici, pour ne pas vendre deux fois (lib/bridges.ts).
      closed: GONE.includes(String(o.status ?? '')) || onOtherPlatform(o as { status: string | null; listing_platform: string | null }),
      auctionToken: (running?.[0]?.token as string | undefined) ?? null,
      reserved: !!accepted?.length || wonAtAuction,
    },
  }
}

/**
 * L'objet a été gagné aux enchères (vente finie, avec un gagnant) et n'est
 * pas encore remis : il est promis, la fiche n'accepte plus d'offre.
 */
export async function promisedAtAuction(admin: SupabaseClient, sellerId: string, objectId: string, now: Date = new Date()): Promise<boolean> {
  const { data: ended } = await admin.from('auctions').select('id, start_price, reserve_price, ends_at')
    .eq('user_id', sellerId).is('cancelled_at', null).is('handed_over_at', null)
    .lte('ends_at', now.toISOString()).contains('object_ids', [objectId]).limit(5)
  for (const a of ended ?? []) {
    const { data: bids } = await admin.from('auction_bids').select('id, bidder_id, amount, created_at').eq('auction_id', a.id)
    const result = outcome(
      { start_price: Number(a.start_price), reserve_price: a.reserve_price === null ? null : Number(a.reserve_price), ends_at: a.ends_at as string, cancelled_at: null, handed_over_at: null },
      (bids ?? []).map(b => ({ id: b.id as string, bidder_id: b.bidder_id as string, amount: Number(b.amount), created_at: b.created_at as string })),
      now.getTime(),
    )
    if (result.state === 'won') return true
  }
  return false
}

/** Le message posé dans le fil : la ligne du montant, puis le mot de l'acheteur s'il en a laissé un. */
export function offerMessage(line: string, note: string): string {
  const text = note.trim() ? `${line}\n\n${note.trim()}` : line
  return text.slice(0, BODY_MAX)
}

/** Le mot facultatif : texte brut, OFFER_NOTE_MAX caractères au plus ; null s'il est trop long. */
export function parseOfferNote(raw: unknown): string | null {
  if (raw === undefined || raw === null) return ''
  if (typeof raw !== 'string') return null
  const text = raw.replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim()
  return text.length <= OFFER_NOTE_MAX ? text : null
}
