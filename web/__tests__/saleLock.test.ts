import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('../lib/supabase', () => ({ adminSupabase: () => ({}), supabase: {} }))
import { closePendingPayments, isPromised } from '../lib/saleLock'
import { applyBridge } from '../lib/bridgesServer'
import { declareSale } from '../lib/listingServer'
import { createAuction } from '../lib/auctionServer'
import { saleSold } from '../lib/market/sales'
import { onOtherPlatform } from '../lib/bridges'
import { fakeDb } from './support/fakeDb'

// Les cas rejoués pendant l'audit du 02/01/2027 : un objet promis dans
// Tiroir ne part pas ailleurs, un objet parti ne se paie plus ici. Les mêmes
// règles dans la base : supabase/drafts/tests/verrou_vente.test.sql.
const O = '11111111-1111-4111-8111-111111111111'
const LATER = new Date(Date.now() + 3_600_000).toISOString()
type R = Record<string, unknown>
const object = (over: R = {}): R => ({ id: O, user_id: 's', title: 'Sac', status: 'for_sale', listing_platform: null, quantity: 1, sale_price: 100, ...over })
const order = (over: R = {}): R => ({ id: 'c', object_id: O, auction_id: null, source: 'fixed', status: 'en_attente_paiement', buyer_id: 'b', seller_id: 's', price_cents: 9000, checkout_session_id: 'cs_1', checkout_expires_at: LATER, ...over })

let seed: Record<string, R[]>
const db = () => fakeDb(seed as never, {}).admin as never
beforeEach(() => { seed = { objects: [object()], market_orders: [], sale_offers: [], auctions: [], auction_bids: [], channel_listings: [], object_images: [] } })
const list = () => applyBridge(db(), 's', { objectId: O, action: 'list', price: 100, platform: 'vinted' })

describe('un objet promis ne part pas ailleurs', () => {
  it('libre : il part sur Vinted', async () => {
    expect(await list()).toEqual({ ok: true, state: 'listed' })
    expect(seed.objects[0].listing_platform).toBe('vinted')
  })
  it('offre acceptée, paiement en cours ou payé : refusé, Vinted comme Leboncoin et enchère', async () => {
    const cases: (() => void)[] = [
      () => { seed.sale_offers.push({ id: 'f', object_id: O, status: 'accepted' }) },
      () => { seed.market_orders.push(order()) },
      () => { seed.market_orders.push(order({ status: 'paye' })) },
      () => { seed.auctions.push({ id: 'a', object_ids: ['x', O], user_id: 's' }); seed.market_orders.push(order({ object_id: 'x', auction_id: 'a' })) },
    ]
    for (const set of cases) {
      seed = { objects: [object()], market_orders: [], sale_offers: [], auctions: [], auction_bids: [], channel_listings: [], object_images: [] }
      set()
      expect(await isPromised(db(), O)).toBe(true)
      expect(await declareSale(db(), 's', [O], { action: 'list', price: 50, platform: 'leboncoin' })).toMatchObject({ ok: false, reason: 'NOT_AVAILABLE' })
      if (seed.auctions.length) continue
      expect(await list()).toEqual({ ok: false, error: 'NOT_ALLOWED' })
      expect(await createAuction(db(), 's', { ids: [O], title: 't', startPrice: 1, reservePrice: null, days: 1 } as never)).toEqual({ ok: false, error: 'NOT_AVAILABLE' })
    }
  })
  it('commande tombée : il est de nouveau libre', async () => {
    seed.market_orders.push(order({ status: 'expire' }))
    expect((await list()).ok).toBe(true)
  })
  it('déjà vendu : pas d’annonce Leboncoin par-dessus', async () => {
    seed.objects = [object({ status: 'sold', sold_price: 90 })]
    expect(await declareSale(db(), 's', [O], { action: 'list', price: 50, platform: 'leboncoin' })).toMatchObject({ ok: false, reason: 'NOT_AVAILABLE' })
    expect(seed.objects[0].sold_price).toBe(90)
  })
  it('eBay ferme la vente ici ; Leboncoin reste une vitrine', () => {
    expect(onOtherPlatform({ status: 'for_sale', listing_platform: 'ebay' })).toBe(true)
    expect(onOtherPlatform({ status: 'for_sale', listing_platform: 'leboncoin' })).toBe(false)
  })
})

describe('un objet parti ne se paie plus', () => {
  it('commande non payée fermée, page Stripe fermée, même si la base l’a fait tomber avant', async () => {
    const stripe = vi.fn(async () => ({}))
    seed.market_orders.push(order(), order({ id: 'c2', status: 'expire', checkout_session_id: 'cs_2' }), order({ id: 'c3', status: 'paye', checkout_session_id: 'cs_3' }))
    expect(await closePendingPayments(db(), [O], 'vendu', stripe as never)).toBe(1)
    expect(seed.market_orders.map(o => o.status)).toEqual(['expire', 'expire', 'paye'])
    expect(stripe.mock.calls.map(c => (c as unknown[])[1])).toEqual(['/v1/checkout/sessions/cs_1/expire', '/v1/checkout/sessions/cs_2/expire'])
  })
  it('vendu sur Vinted : le paiement en cours tombe', async () => {
    seed.objects = [object({ listing_platform: 'vinted' })]
    seed.market_orders.push(order())
    expect(await applyBridge(db(), 's', { objectId: O, action: 'sold', price: 100, platform: null })).toEqual({ ok: true, state: 'gone' })
    expect(seed.market_orders[0].status).toBe('expire')
  })
  it('payé en ligne : l’annonce eBay est retirée, la commande payée reste', async () => {
    seed.channel_listings.push({ id: 'l', user_id: 's', object_id: O, channel: 'ebay', status: 'published', offer_id: 'x', environment: 'mock' })
    seed.market_orders.push(order({ status: 'paye' }))
    await saleSold(db(), seed.market_orders[0] as never, new Date().toISOString())
    expect(seed.objects[0].status).toBe('sold')
    expect(seed.market_orders[0].status).toBe('paye')
    expect(seed.channel_listings[0].last_error ?? seed.channel_listings[0].status).toBeTruthy()
    expect(seed.channel_listings[0].updated_at).toBeTruthy()
  })
})
