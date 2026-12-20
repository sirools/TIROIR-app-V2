import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { companyLine, parseProBuyer } from '../lib/proSales'
import { invoiceContent } from '../lib/market/saleInvoice'

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8')

describe('Vente entre professionnels : fiche acheteur (lib/proSales)', () => {
  it('accepte un SIRET valable, refuse un SIRET faux', () => {
    const ok = parseProBuyer({ legalName: '  Atelier  Dupont ', country: 'fr', companyId: '732 829 320 00074' })
    expect(ok).toEqual({ ok: true, buyer: { legalName: 'Atelier Dupont', country: 'FR', companyId: '73282932000074', vatNumber: null } })
    expect(parseProBuyer({ legalName: 'X', country: 'FR', companyId: '73282932000075' })).toEqual({ ok: false, fields: ['companyId'] })
  })

  it('hors de France, un numéro d’immatriculation libre ; TVA au bon format', () => {
    expect(parseProBuyer({ legalName: 'GmbH', country: 'DE', companyId: 'HRB 12345' }).ok).toBe(true)
    expect(parseProBuyer({ legalName: '', country: 'DE', companyId: 'HRB12345', vatNumber: '12' })).toEqual({ ok: false, fields: ['legalName', 'vatNumber'] })
  })

  it('la facture porte l’entreprise qui achète et son SIRET', () => {
    expect(companyLine({ country: 'FR', companyId: '73282932000074' })).toBe('SIRET : 73282932000074')
    const c = invoiceContent(
      { id: '12345678-aaaa', title: 'Veste', price_cents: 40000, shipping_cents: 0, paid_at: '2027-01-02T10:00:00Z' },
      { legalName: 'Vendeur', line1: '1 rue', line2: null, postalCode: '21000', city: 'Dijon', country: 'FR', siret: '73282932000074', vatNumber: null, regime: 'franchise', prefix: 'TIROIR' },
      { name: null, businessName: 'Atelier Dupont', address: null, vatNumber: null, companyLine: 'SIRET : 73282932000074' },
      '2027-01-02T10:00:00Z',
    )
    expect(c.buyer).toMatchObject({ name: 'Atelier Dupont', companyLine: 'SIRET : 73282932000074' })
  })
})

describe('Vente entre professionnels : gardes des API', () => {
  it('offre, enchère et paiement exigent une entreprise', () => {
    expect(read('pages/api/offers/index.ts')).toContain('if (!user || !(await canBuyPro(admin, user.id)))')
    expect(read('pages/api/auctions/[token].ts')).toContain('if (!(await canBuyPro(admin, user.id))) return res.status(403).json({ error: PRO_REQUIRED })')
    expect(read('pages/api/sales/pay.ts')).toContain('if (!(await canBuyPro(adminSupabase(), user.id))) return res.status(403).json({ error: PRO_REQUIRED })')
  })

  it('mettre en vente exige la fiche de facturation du vendeur', () => {
    expect(read('pages/api/auctions/index.ts')).toContain('canSellPro(adminSupabase(), user.id)')
    expect(read('pages/api/shares/[token]/encheres.ts')).toContain('canSellPro(adminSupabase(), user.id)')
    expect(read('pages/api/shares/settings.ts')).toContain("body.saleMode === true && link.options?.sale_mode !== true && !(await canSellPro(admin, user.id))")
  })

  it('plus de « entre particuliers » dans les textes du site', () => {
    for (const l of ['fr', 'en', 'es', 'de']) {
      const s = read(`../design/i18n/site/${l}.json`)
      expect(s).not.toMatch(/entre particuliers|between individuals|entre particulares|unter Privatleuten|von privat an privat/)
    }
  })
})
