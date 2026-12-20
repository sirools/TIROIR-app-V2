import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CHARITY, donationCentsFor, donationColumns, donationFor, donationLedger, donationPercentOf } from '../lib/charity'

const read = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8')

describe('Don à La Cravate Solidaire (prototype)', () => {
  it('paliers en pourcentage du prix, sans don par défaut', () => {
    expect(CHARITY.tiers).toEqual([0, 2, 5, 10])
    expect(CHARITY.defaultTier).toBe(0)
    expect(donationFor(400, 5)).toBe(20)
    expect(donationFor(129, 2)).toBe(2.58)
    expect(donationFor(400, 0)).toBe(0)
    expect(donationFor(0, 10)).toBe(0)
  })

  it('aperçu réservé au vendeur, rien d’encaissé tant que l’accord n’est pas signé', () => {
    expect(CHARITY.liveForBuyers).toBe(false)
    const page = read('pages/s/[token]/[objectId]/vente.tsx')
    expect(page).toContain("(viewer === 'owner' || CHARITY.liveForBuyers)")
    // Le prototype n'appelle aucune API et ne touche pas au paiement.
    const comp = read('components/sales/CharityTips.tsx')
    expect(comp).not.toMatch(/fetch\(|\/api\//)
  })

  it('textes dans les 4 langues, avec la mention de prototype', () => {
    for (const l of ['fr', 'en', 'es', 'de']) {
      const c = JSON.parse(read(`../design/i18n/site/${l}.json`)).share.sale.charity
      for (const k of ['preview', 'title', 'lead', 'legend', 'none', 'total', 'noGift', 'previewNote']) expect(c[k], `${l}.${k}`).toBeTruthy()
      expect(c.title).toContain('{name}')
    }
  })
})

describe('Circuit du don, en réserve', () => {
  it('le serveur ramène tout don à 0 tant que le don est fermé', () => {
    expect(donationPercentOf(10)).toBe(0)
    expect(donationPercentOf(10, true)).toBe(10)
    expect(donationPercentOf('5', true)).toBe(5)
    expect(donationPercentOf(7, true)).toBe(0)
    expect(donationPercentOf(-2, true)).toBe(0)
    expect(donationPercentOf('beaucoup', true)).toBe(0)
  })

  it('montant en centimes et colonnes cohérentes', () => {
    expect(donationCentsFor(40000, 5)).toBe(2000)
    expect(donationCentsFor(12999, 2)).toBe(260)
    expect(donationColumns(40000, 10)).toEqual({ donation_cents: 4000, donation_percent: 10, donation_charity: 'la-cravate-solidaire' })
    expect(donationColumns(40000, 0)).toEqual({ donation_cents: 0, donation_percent: null, donation_charity: null })
  })

  it('relevé : dons payés et non rendus, par mois', () => {
    const rows = [
      { donation_cents: 2000, donation_charity: 'la-cravate-solidaire', status: 'fonds_verses', paid_at: '2027-01-03T10:00:00Z' },
      { donation_cents: 800, donation_charity: 'la-cravate-solidaire', status: 'paye', paid_at: '2027-01-20T10:00:00Z' },
      { donation_cents: 4000, donation_charity: 'la-cravate-solidaire', status: 'rembourse', paid_at: '2027-01-21T10:00:00Z' },
      { donation_cents: 500, donation_charity: 'la-cravate-solidaire', status: 'recu', paid_at: '2026-12-30T10:00:00Z' },
      { donation_cents: 0, donation_charity: null, status: 'paye', paid_at: '2027-01-05T10:00:00Z' },
    ]
    expect(donationLedger(rows)).toEqual([
      { charity: 'la-cravate-solidaire', month: '2027-01', count: 2, cents: 2800 },
      { charity: 'la-cravate-solidaire', month: '2026-12', count: 1, cents: 500 },
    ])
  })

  it('le don est une ligne à part, compté dans le total attendu, jamais dans la part du vendeur', () => {
    const sales = read('lib/market/sales.ts')
    expect(sales).toContain('if (p.donation && p.donation.cents > 0) lines.push(line(p.donation.label, p.donation.cents))')
    expect(sales).toContain('const donation = CHARITY.liveForBuyers ? donationColumns(order.price_cents, donationPercentOf(input.donationPercent)) : null')
    const engine = read('lib/market/engine.ts')
    expect(engine).toContain('const expected = amounts.buyerTotalCents + (order.donation_cents ?? 0)')
    // La part du vendeur ne dépend que du prix et du port.
    expect(read('lib/market/fees.ts')).not.toMatch(/donation/)
  })

  it('migration : colonnes du don, cohérence don / association', () => {
    const sql = readFileSync(join(__dirname, '..', '..', 'supabase', 'migrations', '20261220180000_dons_association.sql'), 'utf8')
    expect(sql).toContain('donation_cents   INTEGER  NOT NULL DEFAULT 0')
    expect(sql).toContain('market_orders_donation_coherent')
  })
})

describe('association en exemple selon la langue (/marketplace)', () => {
  it('une association du pays pour chaque langue du site, en https', async () => {
    const { CHARITY_EXAMPLE_URLS, charityExampleUrl, CHARITY: C } = await import('../lib/charity')
    for (const l of ['fr', 'en', 'es', 'de']) expect(CHARITY_EXAMPLE_URLS[l]).toMatch(/^https:\/\//)
    expect(charityExampleUrl('fr')).toBe(C.url)
    expect(charityExampleUrl('xx')).toBe(C.url)
  })
})
