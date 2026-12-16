import { describe, expect, it } from 'vitest'
import { marketConfig } from '../lib/market/config'
import { applyBps, eurosToCents, orderAmounts, parseSnapshot, snapshotOf } from '../lib/market/fees'

const ASSUJETTI = { BILLING_VAT_MODE: 'assujetti' }
const snap = snapshotOf(marketConfig(ASSUJETTI))

describe('configuration du Market', () => {
  it('décision du 16/12/2026 : 5 % TTC au vendeur, rien pour l’acheteur, 20 € à 5 000 €', () => {
    expect(snap).toEqual({ sellerBps: 500, buyerBps: 0, minSellerCents: 0, minBuyerCents: 0, vatBps: 2000 })
    const c = marketConfig(ASSUJETTI)
    expect([c.minStartCents, c.maxPriceCents]).toEqual([2000, 500000])
  })
  it('le taux ne se règle pas par variable : une seule source (lib/offers.ts)', () => {
    const s = snapshotOf(marketConfig({ ...ASSUJETTI, MARKET_SELLER_FEE_PERCENT: '8', MARKET_BUYER_FEE_PERCENT: '3', MARKET_MIN_START_EUR: '5' }))
    expect(s).toEqual(snap)
    expect(marketConfig({ MARKET_MIN_START_EUR: '5' }).minStartCents).toBe(2000)
  })
  it('franchise de TVA : aucune TVA sur les commissions', () => {
    expect(marketConfig({}).vatBps).toBe(0)
  })
  it('délais par défaut : 48 h, 5 j, 7 j (brief du 16/12), anti-sniping 2 min', () => {
    const c = marketConfig({})
    expect([c.paymentHours, c.shipDays, c.releaseDays, c.antiSnipeSeconds]).toEqual([48, 5, 7, 120])
  })
})

describe('commissions et TVA', () => {
  it('exemple du brief : 3 000 € → 150 € de commission dont 25 € de TVA, le vendeur reçoit 2 850 €', () => {
    expect(orderAmounts(300000, 0, snap)).toEqual({
      priceCents: 300000, shippingCents: 0,
      buyerFeeHtCents: 0, buyerFeeVatCents: 0,
      sellerFeeHtCents: 12500, sellerFeeVatCents: 2500,
      buyerTotalCents: 300000, sellerNetCents: 285000,
      platformHtCents: 12500, platformVatCents: 2500,
    })
  })
  it('l’acheteur paie le prix et le port, sans frais cachés', () => {
    const a = orderAmounts(10000, 600, snap)
    expect(a.buyerTotalCents).toBe(10600)
    expect(a.sellerFeeHtCents + a.sellerFeeVatCents).toBe(500)
    expect(a.sellerNetCents).toBe(10100)
  })
  it('le port n’entre jamais dans l’assiette', () => {
    expect(orderAmounts(10000, 0, snap).sellerFeeHtCents).toBe(orderAmounts(10000, 5000, snap).sellerFeeHtCents)
  })
  it('petits montants : 20 € (minimum) → 1 € de commission TTC', () => {
    const a = orderAmounts(2000, 0, snap)
    expect(a.sellerFeeHtCents + a.sellerFeeVatCents).toBe(100)
    expect(a.sellerFeeHtCents).toBe(83) // 1 € / 1,2 = 0,833…
    expect(a.sellerNetCents).toBe(1900)
  })
  it('arrondi au centime, demi vers le haut, sur des entiers', () => {
    expect(applyBps(12345, 500)).toBe(617) // 617,25
    expect(applyBps(1, 5000)).toBe(1) // 0,5 → 1
    const a = orderAmounts(12345, 0, snap)
    expect(a.sellerFeeHtCents + a.sellerFeeVatCents).toBe(617)
    expect(a.sellerFeeHtCents).toBe(514) // 617 / 1,2 = 514,17
  })
  it('les totaux se tiennent : ce que paie l’acheteur = vendeur + Tiroir', () => {
    for (const price of [2000, 2001, 2999, 12345, 99999, 300000, 500000]) {
      for (const ship of [0, 490, 1290]) {
        const a = orderAmounts(price, ship, snap)
        expect(a.buyerTotalCents).toBe(a.sellerNetCents + a.platformHtCents + a.platformVatCents)
        expect(a.sellerFeeHtCents + a.sellerFeeVatCents).toBe(applyBps(price, 500))
        for (const v of Object.values(a)) expect(Number.isInteger(v)).toBe(true)
      }
    }
  })
  it('franchise : la commission est entièrement HT', () => {
    const a = orderAmounts(300000, 600, snapshotOf(marketConfig({})))
    expect([a.sellerFeeHtCents, a.sellerFeeVatCents]).toEqual([15000, 0])
    expect(a.sellerNetCents).toBe(285600)
  })
  it('refuse un prix ou un port invalide', () => {
    expect(() => orderAmounts(0, 0, snap)).toThrow()
    expect(() => orderAmounts(10.5, 0, snap)).toThrow()
    expect(() => orderAmounts(100, -1, snap)).toThrow()
  })
})

describe('instantané et montants saisis', () => {
  it('relit l’instantané gardé en base, refuse le reste', () => {
    expect(parseSnapshot(JSON.parse(JSON.stringify(snap)))).toEqual(snap)
    expect(parseSnapshot({ ...snap, vatBps: -1 })).toBeNull()
    expect(parseSnapshot({ sellerBps: 500 })).toBeNull()
    expect(parseSnapshot(null)).toBeNull()
  })
  it('euros saisis → centimes exacts (pas de flottant)', () => {
    expect(eurosToCents('12,5')).toBe(1250)
    expect(eurosToCents('0.29')).toBe(29)
    expect(eurosToCents('1 234,56 €')).toBe(123456)
    expect(eurosToCents(19.99)).toBe(1999)
    expect(eurosToCents('12,345')).toBeNull()
    expect(eurosToCents('-3')).toBeNull()
    expect(eurosToCents('0')).toBeNull()
  })
})
