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

describe('Deux voies : particuliers libres, professionnels entre eux', () => {
  it('l’acheteur n’est contrôlé que chez un vendeur professionnel', () => {
    expect(read('pages/api/offers/index.ts')).toContain('if (!(await buyerAllowed(admin, target.sellerId, user?.id)))')
    expect(read('pages/api/auctions/[token].ts')).toContain('if (!(await buyerAllowed(admin, auction.user_id, user.id))) return res.status(403).json({ error: PRO_REQUIRED })')
    expect(read('pages/api/sales/pay.ts')).toContain('buyerAllowed(adminSupabase(), sale.sellerId, user.id)')
    expect(read('lib/proSalesServer.ts')).toContain('if (!(await sellerIsPro(admin, sellerId))) return true')
  })

  it('un particulier peut toujours mettre en vente : aucune garde côté vendeur', () => {
    for (const f of ['pages/api/auctions/index.ts', 'pages/api/shares/[token]/encheres.ts', 'pages/api/shares/settings.ts']) {
      expect(read(f)).not.toMatch(/proSales/)
    }
  })

  it('deux jeux de textes : particulier et professionnel', () => {
    const fr = JSON.parse(read('../design/i18n/site/fr.json'))
    expect(fr.share.sale.member).toMatch(/entre particuliers/)
    expect(fr.share.sale.memberPro).toMatch(/entre professionnels/)
    expect(fr.share.meta.ogSalePro).toMatch(/sur facture, entre professionnels/)
    expect(read('pages/s/[token]/[objectId]/vente.tsx')).toContain('{proSale && <ProSaleNotice />}')
  })
})
