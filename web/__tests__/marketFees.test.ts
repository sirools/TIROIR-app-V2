import { describe, expect, it } from 'vitest'
import { marketConfig } from '../lib/market/config'
import { applyBps, eurosToCents, orderAmounts, parseSnapshot, snapshotOf } from '../lib/market/fees'

const ASSUJETTI = { BILLING_VAT_MODE: 'assujetti' }
const snap = snapshotOf(marketConfig(ASSUJETTI))

describe('configuration du Market', () => {
  it('valeurs par défaut décidées le 05/12/2026 : 8 % / 3 % HT, minimum 2 € et 1 € HT', () => {
    expect(snap).toEqual({ sellerBps: 800, buyerBps: 300, minSellerCents: 200, minBuyerCents: 100, vatBps: 2000 })
  })
  it('tout vient de l’environnement, jamais en dur', () => {
    const s = snapshotOf(marketConfig({ ...ASSUJETTI, MARKET_SELLER_FEE_PERCENT: '7,5', MARKET_BUYER_FEE_PERCENT: '0', MARKET_MIN_SELLER_FEE_EUR: '3', MARKET_MIN_BUYER_FEE_EUR: '0' }))
    expect(s).toEqual({ sellerBps: 750, buyerBps: 0, minSellerCents: 300, minBuyerCents: 0, vatBps: 2000 })
  })
  it('valeur absurde ignorée (défaut)', () => {
    expect(marketConfig({ MARKET_SELLER_FEE_PERCENT: '80' }).sellerFeeBps).toBe(800)
    expect(marketConfig({ MARKET_SELLER_FEE_PERCENT: 'abc' }).sellerFeeBps).toBe(800)
  })
  it('franchise de TVA : aucune TVA sur les commissions', () => {
    expect(marketConfig({}).vatBps).toBe(0)
  })
  it('délais par défaut : 48 h, 5 j, 10 j, anti-sniping 2 min', () => {
    const c = marketConfig({})
    expect([c.paymentHours, c.shipDays, c.releaseDays, c.antiSnipeSeconds]).toEqual([48, 5, 10, 120])
  })
})

describe('commissions et TVA', () => {
  it('exemple du plan : objet 100 €, port 6 €', () => {
    const a = orderAmounts(10000, 600, snap)
    expect(a).toEqual({
      priceCents: 10000, shippingCents: 600,
      buyerFeeHtCents: 300, buyerFeeVatCents: 60,
      sellerFeeHtCents: 800, sellerFeeVatCents: 160,
      buyerTotalCents: 10960, sellerNetCents: 9640,
      platformHtCents: 1100, platformVatCents: 220,
    })
  })
  it('le port n’entre jamais dans l’assiette', () => {
    expect(orderAmounts(10000, 0, snap).sellerFeeHtCents).toBe(orderAmounts(10000, 5000, snap).sellerFeeHtCents)
    expect(orderAmounts(10000, 0, snap).buyerFeeHtCents).toBe(orderAmounts(10000, 5000, snap).buyerFeeHtCents)
  })
  it('minimum de commission sur les petits montants', () => {
    const a = orderAmounts(1000, 0, snap) // 8 % = 0,80 € < 2 € ; 3 % = 0,30 € < 1 €
    expect(a.sellerFeeHtCents).toBe(200)
    expect(a.sellerFeeVatCents).toBe(40)
    expect(a.buyerFeeHtCents).toBe(100)
    expect(a.buyerTotalCents).toBe(1120)
    expect(a.sellerNetCents).toBe(760)
  })
  it('arrondi au centime, demi vers le haut, sur des entiers', () => {
    expect(applyBps(12345, 800)).toBe(988) // 987,6
    expect(applyBps(1250, 2000)).toBe(250)
    expect(applyBps(1, 5000)).toBe(1) // 0,5 → 1
    const a = orderAmounts(12345, 0, snap)
    expect(a.sellerFeeHtCents).toBe(988)
    expect(a.sellerFeeVatCents).toBe(198) // 197,6
    expect(a.buyerFeeHtCents).toBe(370) // 370,35
    expect(a.buyerFeeVatCents).toBe(74)
  })
  it('les totaux se tiennent : ce que paie l’acheteur = vendeur + Tiroir', () => {
    for (const price of [500, 999, 1001, 2500, 12345, 99999, 1234567]) {
      for (const ship of [0, 490, 1290]) {
        const a = orderAmounts(price, ship, snap)
        expect(a.buyerTotalCents).toBe(a.sellerNetCents + a.platformHtCents + a.platformVatCents)
        expect(a.sellerNetCents).toBeGreaterThanOrEqual(0)
        for (const v of Object.values(a)) expect(Number.isInteger(v)).toBe(true)
      }
    }
  })
  it('jamais de versement négatif : commission plafonnée à la vente', () => {
    const a = orderAmounts(100, 0, snap) // 1 € de vente, minimum 2 € HT
    expect(a.sellerNetCents).toBe(0)
    expect(a.sellerFeeHtCents + a.sellerFeeVatCents).toBe(100)
  })
  it('franchise : pas de TVA', () => {
    const a = orderAmounts(10000, 600, snapshotOf(marketConfig({})))
    expect(a.buyerFeeVatCents + a.sellerFeeVatCents).toBe(0)
    expect(a.buyerTotalCents).toBe(10900)
    expect(a.sellerNetCents).toBe(9800)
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
    expect(parseSnapshot({ sellerBps: 800 })).toBeNull()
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
