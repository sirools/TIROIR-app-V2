// Facture de vente côté serveur : fiche de facturation du vendeur, émission
// au paiement (webhook), avoir au remboursement (moteur), lecture pour le
// vendeur, l'acheteur et l'admin. Calculs et contenu : saleInvoice.ts.
//
// Une erreur d'émission ne bloque jamais la vente : elle est notée sur la
// commande (invoice_error, visible au back-office) et l'émission est
// retentée au prochain passage du webhook (Stripe rejoue l'événement) ou à
// la demande de l'admin. L'émission est idempotente (une facture et au plus
// un avoir par commande : market_issue_sale_invoice).
import { companyLine, fromProRow, type ProBuyer, type ProBuyerRow } from '../proSales'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  billingFromRow, billingToRow, creditContent, invoiceContent, invoiceYear, parseBilling,
  type BillingField, type BillingRow, type BuyerDetails, type InvoiceContent, type SellerBilling,
} from './saleInvoice'

const BILLING_COLS = 'legal_name, address_line1, address_line2, postal_code, city, country, siret, vat_number, vat_regime, prefix'
const PAID = ['paye', 'expedie', 'recu', 'litige', 'fonds_verses']

export async function billingOf(admin: SupabaseClient, userId: string): Promise<SellerBilling | null> {
  const { data, error } = await admin.from('market_seller_billing').select(BILLING_COLS).eq('user_id', userId).maybeSingle()
  if (error) throw new Error(`market_seller_billing : ${error.message}`)
  return data ? billingFromRow(data as BillingRow) : null
}

export async function saveBilling(admin: SupabaseClient, userId: string, body: Record<string, unknown>): Promise<{ ok: true; billing: SellerBilling } | { ok: false; fields: BillingField[] }> {
  const parsed = parseBilling(body)
  if (!parsed.ok) return parsed
  const { error } = await admin.from('market_seller_billing')
    .upsert({ user_id: userId, ...billingToRow(parsed.billing), updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
  if (error) throw new Error(`market_seller_billing : ${error.message}`)
  return parsed
}

/** Le vendeur facture-t-il ? (Checkout demande alors l'adresse de facturation et le n° de TVA.) */
export async function sellerInvoices(admin: SupabaseClient, sellerId: string): Promise<boolean> {
  return !!(await billingOf(admin, sellerId).catch(() => null))
}

type OrderForInvoice = { id: string; source: string | null; status: string; seller_id: string; buyer_id: string; title: string | null; price_cents: number; shipping_cents: number; paid_at: string | null }

async function orderOf(admin: SupabaseClient, orderId: string): Promise<OrderForInvoice | null> {
  const { data } = await admin.from('market_orders')
    .select('id, source, status, seller_id, buyer_id, title, price_cents, shipping_cents, paid_at').eq('id', orderId).maybeSingle()
  return (data as OrderForInvoice | null) ?? null
}

async function issue(admin: SupabaseClient, orderId: string, kind: 'facture' | 'avoir', prefix: string, content: InvoiceContent, credits: string | null) {
  const { data, error } = await admin.rpc('market_issue_sale_invoice', {
    p_order_id: orderId, p_kind: kind, p_prefix: prefix, p_year: invoiceYear(content.issuedAt),
    p_total_cents: content.totals.ttcCents, p_content: content, p_credits: credits,
  })
  if (error) throw new Error(`market_issue_sale_invoice : ${error.message}`)
  const row = (Array.isArray(data) ? data[0] : data) as { id: string; number: string; created: boolean } | undefined
  if (!row) throw new Error('market_issue_sale_invoice : pas de réponse')
  return row
}

async function notify(admin: SupabaseClient, orderId: string, kind: 'facture' | 'avoir', userIds: string[]) {
  for (const userId of userIds) {
    await admin.from('market_notifications').upsert(
      { dedupe_key: `sale_invoice_${kind}:${orderId}:${userId}`, user_id: userId, kind: 'sale_invoice', payload: { orderId } },
      { onConflict: 'dedupe_key', ignoreDuplicates: true },
    )
  }
}

async function noteError(admin: SupabaseClient, orderId: string, message: string) {
  console.error(`[ventes] facture ${orderId}`, message)
  await admin.from('market_orders').update({ invoice_error: `facture de vente : ${message}`.slice(0, 500) }).eq('id', orderId)
}

export type IssueResult = 'issued' | 'already' | 'no_profile' | 'not_sale' | 'not_paid' | 'error'

/**
 * Facture de la vente, au paiement. Le vendeur sans fiche de facturation
 * (particulier) n'en émet pas. Jamais d'exception : une erreur est notée.
 */
/**
 * Vente entre professionnels (lib/proSales.ts) : l'entreprise qui achète —
 * sa fiche acheteur, à défaut sa fiche de facturation — prend la place du
 * nom saisi au paiement, avec son SIRET et sa TVA.
 */
async function withBuyerCompany(admin: SupabaseClient, buyerId: string, buyer: BuyerDetails | null): Promise<BuyerDetails | null> {
  const { data: pro } = await admin.from('market_pro_buyers').select('legal_name, country, company_id, vat_number').eq('user_id', buyerId).maybeSingle()
  const company: ProBuyer | null = pro
    ? fromProRow(pro as ProBuyerRow)
    : await billingOf(admin, buyerId).then(b => (b ? { legalName: b.legalName, country: b.country, companyId: b.siret, vatNumber: b.vatNumber } : null)).catch(() => null)
  if (!company) return buyer
  return {
    name: buyer?.name ?? null,
    businessName: company.legalName,
    address: buyer?.address ?? null,
    vatNumber: company.vatNumber ?? buyer?.vatNumber ?? null,
    companyLine: companyLine(company),
  }
}

export async function issueSaleInvoice(admin: SupabaseClient, orderId: string, buyer: BuyerDetails | null, now: Date = new Date()): Promise<IssueResult> {
  try {
    const order = await orderOf(admin, orderId)
    if (!order || !order.source || order.source === 'market') return 'not_sale'
    if (!PAID.includes(order.status)) return 'not_paid'
    const billing = await billingOf(admin, order.seller_id)
    if (!billing) return 'no_profile'
    const content = invoiceContent(order, billing, await withBuyerCompany(admin, order.buyer_id, buyer), now.toISOString())
    const r = await issue(admin, order.id, 'facture', billing.prefix, content, null)
    if (!r.created) return 'already'
    await notify(admin, order.id, 'facture', [order.buyer_id, order.seller_id])
    return 'issued'
  } catch (e) {
    await noteError(admin, orderId, (e as Error).message).catch(() => undefined)
    return 'error'
  }
}

/** Avoir : la vente facturée est remboursée. Sans facture émise, rien à faire. */
export async function creditSaleInvoice(admin: SupabaseClient, orderId: string, reason = 'vente remboursée', now: Date = new Date()): Promise<'credited' | 'already' | 'none' | 'error'> {
  try {
    const { data } = await admin.from('market_sale_invoices')
      .select('id, number, prefix, content').eq('order_id', orderId).eq('kind', 'facture').maybeSingle()
    if (!data) return 'none'
    const invoice = data as { id: string; number: string; prefix: string; content: InvoiceContent }
    const content = creditContent({ ...invoice.content, number: invoice.number }, now.toISOString(), reason)
    const r = await issue(admin, orderId, 'avoir', invoice.prefix, content, invoice.id)
    if (!r.created) return 'already'
    const order = await orderOf(admin, orderId)
    if (order) await notify(admin, orderId, 'avoir', [order.buyer_id, order.seller_id])
    return 'credited'
  } catch (e) {
    await noteError(admin, orderId, `avoir : ${(e as Error).message}`).catch(() => undefined)
    return 'error'
  }
}

export type InvoiceSummary = { id: string; orderId: string; kind: 'facture' | 'avoir'; number: string; issuedAt: string; totalCents: number; title: string; role: 'seller' | 'buyer' }

const summary = (userId: string) => (r: { id: string; order_id: string; kind: 'facture' | 'avoir'; number: string; issued_at: string; total_cents: number; seller_id: string; content: InvoiceContent }): InvoiceSummary => ({
  id: r.id, orderId: r.order_id, kind: r.kind, number: r.number, issuedAt: r.issued_at, totalCents: r.total_cents,
  title: r.content?.lines?.[0]?.label ?? '', role: r.seller_id === userId ? 'seller' : 'buyer',
})
const SUMMARY_COLS = 'id, order_id, kind, number, issued_at, total_cents, seller_id, content'

/** Factures et avoirs d'une commande, pour l'un des deux (vendeur ou acheteur). */
export async function invoicesOfOrder(admin: SupabaseClient, orderId: string, userId: string): Promise<InvoiceSummary[]> {
  const { data } = await admin.from('market_sale_invoices').select(SUMMARY_COLS)
    .eq('order_id', orderId).or(`seller_id.eq.${userId},buyer_id.eq.${userId}`).order('issued_at')
  return ((data ?? []) as Parameters<ReturnType<typeof summary>>[0][]).map(summary(userId))
}

/** Factures émises par un vendeur (pour sa comptabilité), les plus récentes d'abord. */
export async function invoicesOfSeller(admin: SupabaseClient, sellerId: string, limit = 200): Promise<InvoiceSummary[]> {
  const { data } = await admin.from('market_sale_invoices').select(SUMMARY_COLS)
    .eq('seller_id', sellerId).order('issued_at', { ascending: false }).limit(limit)
  return ((data ?? []) as Parameters<ReturnType<typeof summary>>[0][]).map(summary(sellerId))
}

/** Contenu d'une facture, si ce membre en est le vendeur ou l'acheteur (ou l'admin : `any`). */
export async function invoiceFor(admin: SupabaseClient, invoiceId: string, userId: string | null, any = false): Promise<(InvoiceContent & { number: string }) | null> {
  if (!/^[0-9a-f-]{36}$/i.test(invoiceId)) return null
  const { data } = await admin.from('market_sale_invoices').select('number, seller_id, buyer_id, content').eq('id', invoiceId).maybeSingle()
  if (!data) return null
  const r = data as { number: string; seller_id: string; buyer_id: string; content: InvoiceContent }
  if (!any && r.seller_id !== userId && r.buyer_id !== userId) return null
  return { ...r.content, number: r.number }
}
