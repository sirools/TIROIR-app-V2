// lib/proSalesServer.ts — fiche « acheteur professionnel » et gardes de la
// vente entre professionnels (lib/proSales.ts). Clé de service seulement.
import type { SupabaseClient } from '@supabase/supabase-js'
import { fromProRow, parseProBuyer, toProRow, type ProBuyer, type ProBuyerField, type ProBuyerRow } from './proSales'
import { billingOf } from './market/saleInvoiceServer'

const COLS = 'legal_name, country, company_id, vat_number'

export async function proBuyerOf(admin: SupabaseClient, userId: string): Promise<ProBuyer | null> {
  const { data, error } = await admin.from('market_pro_buyers').select(COLS).eq('user_id', userId).maybeSingle()
  if (error) throw new Error(`market_pro_buyers : ${error.message}`)
  return data ? fromProRow(data as ProBuyerRow) : null
}

export async function saveProBuyer(admin: SupabaseClient, userId: string, body: Record<string, unknown>): Promise<{ ok: true; buyer: ProBuyer } | { ok: false; fields: ProBuyerField[] }> {
  const parsed = parseProBuyer(body)
  if (!parsed.ok) return parsed
  const { error } = await admin.from('market_pro_buyers')
    .upsert({ user_id: userId, ...toProRow(parsed.buyer), updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
  if (error) throw new Error(`market_pro_buyers : ${error.message}`)
  return parsed
}

/**
 * L'entreprise qui achète : sa fiche acheteur, à défaut sa fiche de
 * facturation de vendeur (une entreprise qui vend est aussi une entreprise
 * qui peut acheter). Null : pas une entreprise pour Tiroir.
 */
export async function buyerCompanyOf(admin: SupabaseClient, userId: string): Promise<ProBuyer | null> {
  const own = await proBuyerOf(admin, userId)
  if (own) return own
  const billing = await billingOf(admin, userId)
  return billing ? { legalName: billing.legalName, country: billing.country, companyId: billing.siret, vatNumber: billing.vatNumber } : null
}

/** Peut acheter dans une vente Tiroir (offre, enchère, paiement). Dans le doute (base illisible), non. */
export async function canBuyPro(admin: SupabaseClient, userId: string | null | undefined): Promise<boolean> {
  if (!userId) return false
  return Boolean(await buyerCompanyOf(admin, userId).catch(() => null))
}

/**
 * Deux voies (décision du 20/12/2026) : un particulier (un salarié, par
 * exemple) vend librement, sans facture, à qui il veut ; un vendeur qui a
 * sa fiche de facturation vend sur facture, entre professionnels.
 */
export async function sellerIsPro(admin: SupabaseClient, sellerId: string): Promise<boolean> {
  return Boolean(await billingOf(admin, sellerId).catch(() => null))
}

/** Peut acheter à ce vendeur : libre chez un particulier, une entreprise chez un vendeur pro. */
export async function buyerAllowed(admin: SupabaseClient, sellerId: string, buyerId: string | null | undefined): Promise<boolean> {
  if (!(await sellerIsPro(admin, sellerId))) return true
  return canBuyPro(admin, buyerId)
}
