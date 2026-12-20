import { describe, expect, test, vi } from 'vitest'

vi.mock('../lib/supabase', () => ({ supabase: null, adminSupabase: () => null, serverSupabase: () => null }))
import { deliveryOf, FIXED_PAY_MS, nextBidder, parseRates, parseShipping, payBlock, payByOf } from '../lib/market/saleRules'
import { NO_SHIPPING, SHIP_ZONES, ZONE_COUNTRIES, zoneOfCountry } from '../lib/market/shippingZones'
import { expireSaleOrder, parseSaleRef, type SaleOrder } from '../lib/market/sales'
import { marketConfig } from '../lib/market/config'
import { fakeDb } from './support/fakeDb'

describe('paiement en ligne : qui peut payer', () => {
  test('pas de « Payer » si le vendeur n’a pas de compte actif', () => {
    expect(payBlock({ priceCents: 300_000, currency: 'EUR', sellerActive: false })).toBe('SELLER_INACTIVE')
  })
  test('de 20 € à 5 000 €, en euros', () => {
    expect(payBlock({ priceCents: 1_999, currency: 'EUR', sellerActive: true })).toBe('TOO_LOW')
    expect(payBlock({ priceCents: 2_000, currency: 'EUR', sellerActive: true })).toBeNull()
    expect(payBlock({ priceCents: 500_000, currency: 'EUR', sellerActive: true })).toBeNull()
    expect(payBlock({ priceCents: 500_001, currency: 'EUR', sellerActive: true })).toBe('TOO_HIGH')
    expect(payBlock({ priceCents: 10_000, currency: 'USD', sellerActive: true })).toBe('CURRENCY')
  })
  test('48 h pour payer une offre ou une enchère, 1 h au prix affiché', () => {
    const now = Date.parse('2026-12-16T10:00:00Z')
    expect(payByOf('offer', now, 48)).toBe('2026-12-18T10:00:00.000Z')
    expect(payByOf('auction', now, 48)).toBe('2026-12-18T10:00:00.000Z')
    expect(Date.parse(payByOf('fixed', now, 48)) - now).toBe(FIXED_PAY_MS)
  })
})

describe('livraison', () => {
  const rates = { fr: 690, eu: 1500, world: null }
  test('main propre sans port ; envoi au port de la zone ; pas d’envoi là où le vendeur n’envoie pas', () => {
    expect(deliveryOf('hand', rates)).toEqual({ ok: true, handDelivery: true, shippingCents: 0, zone: null })
    expect(deliveryOf('fr', rates)).toEqual({ ok: true, handDelivery: false, shippingCents: 690, zone: 'fr' })
    expect(deliveryOf('eu', rates)).toEqual({ ok: true, handDelivery: false, shippingCents: 1500, zone: 'eu' })
    expect(deliveryOf('world', rates)).toEqual({ ok: false, error: 'NO_SHIPPING' })
    expect(deliveryOf('drone', rates)).toEqual({ ok: false, error: 'DELIVERY' })
  })
  test('« post » (ancien bouton) veut dire la France', () => {
    expect(deliveryOf('post', rates)).toEqual({ ok: true, handDelivery: false, shippingCents: 690, zone: 'fr' })
    expect(deliveryOf('post', NO_SHIPPING)).toEqual({ ok: false, error: 'NO_SHIPPING' })
  })
  test('port des trois zones : vide = pas d’envoi ; un montant faux refuse tout', () => {
    expect(parseRates({ fr: '6,90', eu: '15', world: '' })).toEqual({ ok: true, rates: { fr: 690, eu: 1500, world: null } })
    expect(parseRates({ shipping: '6,90' })).toEqual({ ok: true, rates: { fr: 690, eu: null, world: null } })
    expect(parseRates({ fr: '6,90', world: 'beaucoup' })).toEqual({ ok: false, fields: ['world'] })
  })
  test('zones : chaque pays dans une seule zone, l’Inde dans le reste du monde, pas de pays sous sanctions', () => {
    const all = SHIP_ZONES.flatMap(z => ZONE_COUNTRIES[z])
    expect(new Set(all).size).toBe(all.length)
    expect(all.every(c => /^[A-Z]{2}$/.test(c))).toBe(true)
    expect(zoneOfCountry('FR')).toBe('fr')
    expect(zoneOfCountry('de')).toBe('eu')
    expect(zoneOfCountry('GB')).toBe('eu')
    expect(zoneOfCountry('CH')).toBe('eu')
    expect(zoneOfCountry('IN')).toBe('world')
    expect(zoneOfCountry('US')).toBe('world')
    expect(zoneOfCountry('RE')).toBe('world')
    for (const c of ['RU', 'BY', 'IR', 'KP', 'SY', 'CU']) expect(zoneOfCountry(c)).toBeNull()
  })
  test('port saisi par le vendeur', () => {
    expect(parseShipping('6,90')).toEqual({ ok: true, cents: 690 })
    expect(parseShipping('')).toEqual({ ok: true, cents: null })
    expect(parseShipping('0')).toEqual({ ok: true, cents: 0 })
    expect(parseShipping('1000,01')).toEqual({ ok: false })
    expect(parseShipping('-3')).toEqual({ ok: false })
  })
})

describe('second enchérisseur', () => {
  const bids = [
    { bidder_id: 'A', amount: 3000, created_at: '2026-12-16T10:05:00Z' },
    { bidder_id: 'B', amount: 2500, created_at: '2026-12-16T10:01:00Z' },
    { bidder_id: 'B', amount: 2800, created_at: '2026-12-16T10:03:00Z' },
    { bidder_id: 'C', amount: 2800, created_at: '2026-12-16T10:04:00Z' },
  ]
  test('la meilleure offre suivante, à égalité la première arrivée', () => {
    expect(nextBidder(bids, ['A'], null)).toMatchObject({ bidder_id: 'B', amount: 2800 })
    expect(nextBidder(bids, ['A', 'B'], null)).toMatchObject({ bidder_id: 'C', amount: 2800 })
  })
  test('personne sous la réserve, personne déjà sollicité', () => {
    expect(nextBidder(bids, ['A'], 2900)).toBeNull()
    expect(nextBidder(bids, ['A', 'B', 'C'], null)).toBeNull()
  })
})

describe('référence de vente envoyée par le navigateur', () => {
  test('refuse ce qui n’a pas la bonne forme', () => {
    expect(parseSaleRef({ source: 'offer', offerId: '00000000-0000-4000-8000-000000000001' })).toEqual({ source: 'offer', offerId: '00000000-0000-4000-8000-000000000001' })
    expect(parseSaleRef({ source: 'offer', offerId: 'x' })).toBeNull()
    expect(parseSaleRef({ source: 'auction', token: 'abc123' })).toEqual({ source: 'auction', token: 'abc123' })
    expect(parseSaleRef({ source: 'fixed', shareToken: 'tok_123', objectId: 'nope' })).toBeNull()
    expect(parseSaleRef({ source: 'market' })).toBeNull()
  })
})

describe('48 h passées sans paiement', () => {
  const now = Date.parse('2026-12-18T12:00:00Z')
  const cfg = { ...marketConfig({}), paymentHours: 48 }
  const base = (over: Partial<SaleOrder>): SaleOrder => ({
    id: 'o1', source: 'offer', listing_id: null, object_id: 'obj', sale_offer_id: null, auction_id: null, title: 'Commode',
    buyer_id: 'A', seller_id: 'S', stripe_mode: 'test', rank: 1, status: 'en_attente_paiement', hand_delivery: true,
    fee_snapshot: {}, price_cents: 300_000, shipping_cents: 0, buyer_total_cents: null, seller_net_cents: null,
    payment_intent_id: null, charge_id: null, transfer_id: null, refund_id: null, card_dispute_id: null,
    pay_by: '2026-12-18T10:00:00.000Z', paid_at: null, ship_by: null, shipped_at: null, release_at: null, released_at: null,
    checkout_session_id: null, checkout_url: null, checkout_expires_at: null, created_at: '2026-12-16T10:00:00Z', ...over,
  })

  test('offre : la commande tombe, la réservation est levée', async () => {
    const order = base({ sale_offer_id: 'off1' })
    const db = fakeDb({ market_orders: [{ ...order }], sale_offers: [{ id: 'off1', status: 'accepted' }] }, {})
    expect(await expireSaleOrder(db.admin, cfg, order, now)).toEqual({ expired: true, next_order: null })
    expect(db.tables.market_orders[0].status).toBe('expire')
    expect(db.tables.sale_offers[0].status).toBe('closed')
    // Rejouée (cron deux fois) : rien de plus.
    expect(await expireSaleOrder(db.admin, cfg, order, now)).toEqual({ expired: false, next_order: null })
  })

  test('pas encore l’heure : rien ne bouge', async () => {
    const order = base({ pay_by: '2026-12-18T13:00:00.000Z' })
    const db = fakeDb({ market_orders: [{ ...order }] }, {})
    expect((await expireSaleOrder(db.admin, cfg, order, now)).expired).toBe(false)
    expect(db.tables.market_orders[0].status).toBe('en_attente_paiement')
  })

  test('enchère : la vente est proposée au second, 48 h à son tour, à sa meilleure offre', async () => {
    const order = base({ source: 'auction', auction_id: 'auc', price_cents: 300_000 })
    const db = fakeDb({
      market_orders: [{ ...order }],
      auctions: [{ id: 'auc', reserve_price: 2600, title: 'Commode', user_id: 'S', object_ids: ['obj'] }],
      auction_bids: [
        { id: 'b1', auction_id: 'auc', bidder_id: 'A', amount: 3000, created_at: '2026-12-16T10:05:00Z' },
        { id: 'b2', auction_id: 'auc', bidder_id: 'B', amount: 2800, created_at: '2026-12-16T10:03:00Z' },
      ],
    }, {})
    const r = await expireSaleOrder(db.admin, cfg, order, now)
    expect(r.expired).toBe(true)
    const next = db.tables.market_orders.find(o => o.id === r.next_order)!
    expect(next).toMatchObject({ source: 'auction', buyer_id: 'B', rank: 2, price_cents: 280_000, status: 'en_attente_paiement', pay_by: '2026-12-20T12:00:00.000Z' })
  })
})
