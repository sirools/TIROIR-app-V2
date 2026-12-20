// Facture de vente du vendeur à l'acheteur. Module pur (sans réseau) :
// fiche de facturation du vendeur, contenu figé de la facture et de son
// avoir, mentions. Le serveur est dans saleInvoiceServer.ts, le PDF dans
// saleInvoicePdf.ts.
//
// Qui facture quoi, pour une vente payée en ligne :
//   · le vendeur facture l'acheteur pour l'objet et le port (ce module) ;
//   · Tiroir facture au vendeur sa commission (market_invoices, Stripe).
// Seul un vendeur qui a rempli sa fiche de facturation (professionnel)
// émet une facture : un particulier qui vend ses affaires n'en émet pas.
//
// Mentions (CGI art. 242 nonies A, C. com. L441-9) : date, numéro continu,
// vendeur (raison sociale, adresse, SIREN/SIRET, n° de TVA), acheteur (nom,
// adresse, n° de TVA s'il en a un), désignation, quantité, prix unitaire
// HT, taux et montant de TVA, totaux, date de la vente, date et mode de
// paiement, mention propre au régime de TVA. À faire valider par le
// comptable du vendeur.
import { validSiren } from './dac7'

export type VatRegime = 'franchise' | 'tva' | 'marge'
export const VAT_REGIMES: VatRegime[] = ['franchise', 'tva', 'marge']
/** Taux normal (biens) : 20 %. */
export const VAT_RATE_BPS = 2000

export type SellerBilling = {
  legalName: string
  line1: string
  line2: string | null
  postalCode: string
  city: string
  country: string
  siret: string
  vatNumber: string | null
  regime: VatRegime
  prefix: string
}

export type BillingField = 'legalName' | 'line1' | 'postalCode' | 'city' | 'country' | 'siret' | 'vatNumber' | 'regime' | 'prefix'

const clean = (v: unknown, max = 120) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const compact = (v: unknown) => (typeof v === 'string' ? v.replace(/[\s.\-]/g, '').toUpperCase() : '')

/** Vérifie la fiche envoyée par le vendeur ; renvoie la fiche ou les champs à corriger. */
export function parseBilling(body: Record<string, unknown>): { ok: true; billing: SellerBilling } | { ok: false; fields: BillingField[] } {
  const b: SellerBilling = {
    legalName: clean(body.legalName),
    line1: clean(body.line1),
    line2: clean(body.line2) || null,
    postalCode: clean(body.postalCode, 20),
    city: clean(body.city, 80),
    country: compact(body.country) || 'FR',
    siret: compact(body.siret),
    vatNumber: compact(body.vatNumber) || null,
    regime: (VAT_REGIMES as string[]).includes(String(body.regime)) ? body.regime as VatRegime : ('' as VatRegime),
    prefix: compact(body.prefix) || 'TIROIR',
  }
  const bad: BillingField[] = []
  if (!b.legalName) bad.push('legalName')
  if (!b.line1) bad.push('line1')
  if (!b.postalCode) bad.push('postalCode')
  if (!b.city) bad.push('city')
  if (!/^[A-Z]{2}$/.test(b.country)) bad.push('country')
  if (!validSiren(b.siret)) bad.push('siret')
  if (b.vatNumber && !/^[A-Z]{2}[A-Z0-9]{2,13}$/.test(b.vatNumber)) bad.push('vatNumber')
  if (!b.regime) bad.push('regime')
  if (b.regime === 'tva' && !b.vatNumber && !bad.includes('vatNumber')) bad.push('vatNumber')
  if (!/^[A-Z0-9]{1,12}$/.test(b.prefix)) bad.push('prefix')
  return bad.length ? { ok: false, fields: bad } : { ok: true, billing: b }
}

/** Ligne de la table market_seller_billing ↔ fiche. */
export type BillingRow = {
  legal_name: string; address_line1: string; address_line2: string | null; postal_code: string; city: string
  country: string; siret: string; vat_number: string | null; vat_regime: VatRegime; prefix: string
}
export const billingToRow = (b: SellerBilling): BillingRow => ({
  legal_name: b.legalName, address_line1: b.line1, address_line2: b.line2, postal_code: b.postalCode, city: b.city,
  country: b.country, siret: b.siret, vat_number: b.vatNumber, vat_regime: b.regime, prefix: b.prefix,
})
export const billingFromRow = (r: BillingRow): SellerBilling => ({
  legalName: r.legal_name, line1: r.address_line1, line2: r.address_line2, postalCode: r.postal_code, city: r.city,
  country: r.country, siret: r.siret, vatNumber: r.vat_number, regime: r.vat_regime, prefix: r.prefix,
})

// ── Acheteur (Stripe Checkout : customer_details) ────────────────────
export type BuyerDetails = {
  name: string | null
  businessName: string | null
  address: { line1: string | null; line2: string | null; postalCode: string | null; city: string | null; country: string | null } | null
  vatNumber: string | null
  /** « SIRET : … » de l'entreprise qui achète (vente entre professionnels, lib/proSales.ts). */
  companyLine?: string | null
}

const o = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? v as Record<string, unknown> : {})
const s = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 200) : null)

/** Nom, raison sociale, adresse de facturation et n° de TVA saisis au paiement. */
export function buyerOfSession(session: Record<string, unknown>): BuyerDetails | null {
  const c = o(session.customer_details)
  const collected = o(session.collected_information)
  const a = o(c.address)
  const taxIds = Array.isArray(c.tax_ids) ? c.tax_ids.map(o) : []
  const vat = taxIds.find(t => typeof t.value === 'string' && t.value)
  const buyer: BuyerDetails = {
    name: s(c.individual_name) ?? s(c.name),
    businessName: s(c.business_name) ?? s(collected.business_name),
    address: Object.keys(a).length ? {
      line1: s(a.line1), line2: s(a.line2), postalCode: s(a.postal_code), city: s(a.city), country: s(a.country),
    } : null,
    vatNumber: vat ? compact(vat.value) : null,
  }
  return buyer.name || buyer.businessName || buyer.address ? buyer : null
}

// ── Contenu figé ─────────────────────────────────────────────────────
export type InvoiceLine = { label: string; qty: number; unitHtCents: number; vatRateBps: number; htCents: number; vatCents: number; ttcCents: number }
export type InvoiceContent = {
  v: 1
  kind: 'facture' | 'avoir'
  /** Posé par la base à l'émission (market_issue_sale_invoice). */
  number?: string
  issuedAt: string
  saleDate: string
  paidAt: string
  orderRef: string
  regime: VatRegime
  seller: { legalName: string; address: string[]; siret: string; vatNumber: string | null }
  buyer: { name: string; address: string[]; vatNumber: string | null; companyLine?: string | null }
  lines: InvoiceLine[]
  totals: { htCents: number; vatCents: number; ttcCents: number }
  mentions: string[]
  credits?: { number: string; issuedAt: string }
}

export type InvoiceOrder = { id: string; title: string | null; price_cents: number; shipping_cents: number; paid_at: string | null }

/** Montant TTC → HT et TVA, selon le régime du vendeur. */
export function splitVat(ttcCents: number, regime: VatRegime): { htCents: number; vatCents: number; rateBps: number } {
  if (regime !== 'tva') return { htCents: ttcCents, vatCents: 0, rateBps: 0 }
  const ht = Math.round(ttcCents * 10_000 / (10_000 + VAT_RATE_BPS))
  return { htCents: ht, vatCents: ttcCents - ht, rateBps: VAT_RATE_BPS }
}

const frDate = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric' })

/** Année de la série (heure de Paris : une facture du 31 décembre à 23 h 30 reste dans son année). */
export const invoiceYear = (iso: string) => Number(new Date(iso).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', year: 'numeric' }))

export function addressLines(a: { line1: string | null; line2?: string | null; postalCode: string | null; city: string | null; country: string | null } | null): string[] {
  if (!a) return []
  const cityLine = [a.postalCode, a.city].filter(Boolean).join(' ')
  return [a.line1, a.line2 ?? null, cityLine || null, a.country && a.country !== 'FR' ? a.country : null].filter((x): x is string => !!x)
}

export const REGIME_MENTION: Record<VatRegime, string | null> = {
  franchise: 'TVA non applicable, art. 293 B du CGI.',
  tva: null,
  marge: 'Régime particulier – Biens d’occasion (art. 297 A du CGI) : TVA sur la marge, non récupérable.',
}

export function invoiceContent(order: InvoiceOrder, seller: SellerBilling, buyer: BuyerDetails | null, issuedAt: string): InvoiceContent {
  const paidAt = order.paid_at ?? issuedAt
  const line = (label: string, ttc: number): InvoiceLine => {
    const v = splitVat(ttc, seller.regime)
    return { label, qty: 1, unitHtCents: v.htCents, vatRateBps: v.rateBps, htCents: v.htCents, vatCents: v.vatCents, ttcCents: ttc }
  }
  const lines = [line((order.title ?? 'Objet').slice(0, 120), order.price_cents)]
  if (order.shipping_cents > 0) lines.push(line('Frais de port', order.shipping_cents))
  const totals = lines.reduce((t, l) => ({ htCents: t.htCents + l.htCents, vatCents: t.vatCents + l.vatCents, ttcCents: t.ttcCents + l.ttcCents }), { htCents: 0, vatCents: 0, ttcCents: 0 })
  const buyerName = [buyer?.businessName, buyer?.name].filter(Boolean).join(' — ') || 'Client Tiroir'
  const mentions = [
    REGIME_MENTION[seller.regime],
    `Facture acquittée le ${frDate(paidAt)} par carte bancaire (paiement en ligne sur Tiroir).`,
    'Opération : livraison de biens. Escompte pour paiement anticipé : néant.',
    'Pénalités de retard : trois fois le taux d’intérêt légal ; indemnité forfaitaire pour frais de recouvrement : 40 € (entre professionnels).',
    `Vente conclue sur tiroir.app, commande ${order.id.slice(0, 8)}.`,
  ].filter((m): m is string => !!m)
  return {
    v: 1, kind: 'facture', issuedAt, saleDate: paidAt, paidAt, orderRef: order.id.slice(0, 8), regime: seller.regime,
    seller: {
      legalName: seller.legalName,
      address: addressLines({ line1: seller.line1, line2: seller.line2, postalCode: seller.postalCode, city: seller.city, country: seller.country }),
      siret: seller.siret, vatNumber: seller.vatNumber,
    },
    buyer: { name: buyerName, address: addressLines(buyer?.address ?? null), vatNumber: buyer?.vatNumber ?? null, ...(buyer?.companyLine ? { companyLine: buyer.companyLine } : {}) },
    lines, totals, mentions,
  }
}

/** Avoir : mêmes lignes et montants, rattaché à la facture qu'il annule. */
export function creditContent(invoice: InvoiceContent & { number: string }, issuedAt: string, reason: string): InvoiceContent {
  const { number: _n, ...rest } = invoice
  return {
    ...rest,
    kind: 'avoir',
    issuedAt,
    credits: { number: invoice.number, issuedAt: invoice.issuedAt },
    mentions: [
      `Avoir annulant la facture n° ${invoice.number} du ${frDate(invoice.issuedAt)} : ${reason}`,
      `Montant remboursé à l’acheteur sur sa carte bancaire.`,
      ...invoice.mentions.filter(m => m === REGIME_MENTION[invoice.regime] || m.startsWith('Vente conclue')),
    ],
  }
}
