// lib/sellerPanelServer.ts — les données du bloc « mode vendeur »
// (components/share/SellerPanel), communes à la fiche du partage et à la
// fiche de vente. Appelé seulement quand le propriétaire regarde sa pièce.
import type { SupabaseClient } from '@supabase/supabase-js'
import type { SellerPanelData } from '../components/share/SellerPanel'
import type { ShareAuctionBadge } from './shareAuctions'
import { likesOn } from './likesServer'
import { bridgeRowFor } from './bridgesServer'

export async function sellerPanelFor(
  admin: SupabaseClient, userId: string,
  object: { id: string; status: string | null; listing_platform?: string | null },
  badge: ShareAuctionBadge | undefined,
  /** Le pays de connexion du vendeur, pour la plateforme conseillée (lib/bridgeAdvice.ts). */
  country: string | null,
): Promise<SellerPanelData> {
  const [likes, bridge] = await Promise.all([
    likesOn(admin, [object.id], { userId: null, anonId: null }).catch(() => ({} as Awaited<ReturnType<typeof likesOn>>)),
    bridgeRowFor(admin, userId, object.id, { visitCountry: country }).catch(() => null),
  ])
  return {
    status: object.status,
    listingPlatform: object.listing_platform ?? null,
    auction: badge ? { token: badge.token, price: badge.price, currency: badge.currency, bids: badge.bids, endsAt: badge.endsAt, ...(badge.sold ? { sold: true } : {}) } : null,
    likes: likes[object.id]?.count ?? 0,
    bridge,
  }
}
