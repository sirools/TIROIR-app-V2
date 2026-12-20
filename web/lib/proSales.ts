// lib/proSales.ts — la vente Tiroir est une vente entre professionnels
// (décision du 20/12/2026) : le vendeur et l'acheteur sont des entreprises,
// la vente se fait sur facture. Le vendeur l'est par sa fiche de
// facturation (lib/market/saleInvoice.ts) ; l'acheteur par sa fiche
// « acheteur professionnel », ici. Module pur, testable ; la base est dans
// lib/proSalesServer.ts.
//
// Seul le format est vérifié (SIREN/SIRET : clé de Luhn) : ni l'existence
// de l'entreprise à l'INSEE, ni sa trésorerie.
import { validSiren } from './market/dac7'

export type ProBuyer = { legalName: string; country: string; companyId: string; vatNumber: string | null }
export type ProBuyerField = 'legalName' | 'country' | 'companyId' | 'vatNumber'

/** Code d'erreur des API quand l'acheteur n'a pas de fiche professionnelle. */
export const PRO_REQUIRED = 'PRO_REQUIRED'
/** Code d'erreur quand le vendeur n'a pas de fiche de facturation. */
export const BILLING_REQUIRED = 'BILLING_REQUIRED'
/** Où l'acheteur remplit sa fiche. */
export const PRO_BUYER_PATH = '/achats/professionnel'

const compact = (v: unknown): string => (typeof v === 'string' ? v.replace(/[\s.\-]/g, '').toUpperCase() : '')
const text = (v: unknown): string => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '')

export function parseProBuyer(body: Record<string, unknown>): { ok: true; buyer: ProBuyer } | { ok: false; fields: ProBuyerField[] } {
  const b: ProBuyer = {
    legalName: text(body.legalName).slice(0, 200),
    country: compact(body.country) || 'FR',
    companyId: compact(body.companyId),
    vatNumber: compact(body.vatNumber) || null,
  }
  const bad: ProBuyerField[] = []
  if (!b.legalName || b.legalName.length > 120) bad.push('legalName')
  if (!/^[A-Z]{2}$/.test(b.country)) bad.push('country')
  if (b.country === 'FR' ? !validSiren(b.companyId) : !/^[A-Z0-9]{4,30}$/.test(b.companyId)) bad.push('companyId')
  if (b.vatNumber && !/^[A-Z]{2}[A-Z0-9]{2,13}$/.test(b.vatNumber)) bad.push('vatNumber')
  return bad.length ? { ok: false, fields: bad } : { ok: true, buyer: b }
}

export type ProBuyerRow = { legal_name: string; country: string; company_id: string; vat_number: string | null }
export const toProRow = (b: ProBuyer): ProBuyerRow => ({ legal_name: b.legalName, country: b.country, company_id: b.companyId, vat_number: b.vatNumber })
export const fromProRow = (r: ProBuyerRow): ProBuyer => ({ legalName: r.legal_name, country: r.country, companyId: r.company_id, vatNumber: r.vat_number })

/** La ligne « SIRET » (ou n° d'entreprise) de l'acheteur sur la facture. */
export function companyLine(b: { country: string; companyId: string }): string {
  return b.country === 'FR' ? `${b.companyId.length === 9 ? 'SIREN' : 'SIRET'} : ${b.companyId}` : `N° d'entreprise : ${b.companyId}`
}
