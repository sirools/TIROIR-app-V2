// Conseils de Torix gardés pour une vente (table sale_advice, écrite par la
// fonction sale-advice). Les acheteurs ne reçoivent que la partie « buyer » ;
// la partie vendeur ne part que vers le propriétaire de l'objet.
import type { SupabaseClient } from '@supabase/supabase-js'
import type { BuyerAdvice, SellerAdvice } from '../../supabase/functions/_shared/saleAdvice'

export type { BuyerAdvice, SellerAdvice }
export type AdviceView = { buyer: BuyerAdvice; seller: SellerAdvice | null; updatedAt: string }

export async function loadAdvice(admin: SupabaseClient, objectId: string, isOwner: boolean): Promise<AdviceView | null> {
  const { data } = await admin.from('sale_advice').select('seller, buyer, updated_at').eq('object_id', objectId).maybeSingle()
  if (!data) return null
  return { buyer: data.buyer as BuyerAdvice, seller: isOwner ? (data.seller as SellerAdvice) : null, updatedAt: data.updated_at as string }
}
