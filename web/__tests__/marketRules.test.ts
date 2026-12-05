import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  TRANSITIONS, canTransition, closingOutcome, dueAction, endsAfterBid, minNextBidCents, parseNewListing,
  parseShipment, topBid, buyerActions, canCancelListing, canRelist, trackingUrl,
} from '../lib/market/rules'

const NOW = Date.parse('2026-12-05T10:00:00Z')
const cfg = { minStartCents: 500 }
const base = {
  objectId: '00000000-0000-4000-8000-000000000001', title: ' Lampe   Pixar ', description: 'Bon état',
  photoPaths: ['u/1.jpg'], startPrice: '20', reservePrice: '', shipping: '6,90', endsAt: new Date(NOW + 3 * 86_400_000).toISOString(), mode: 'open',
}

describe('mise en vente', () => {
  it('accepte un formulaire complet', () => {
    const r = parseNewListing(base, cfg, NOW)
    expect(r.ok && r.value).toMatchObject({ title: 'Lampe Pixar', startCents: 2000, reserveCents: null, shippingCents: 690, handDelivery: false, mode: 'open' })
  })
  it('prix de départ minimal, réserve ≥ départ', () => {
    expect(parseNewListing({ ...base, startPrice: '4' }, cfg, NOW)).toEqual({ ok: false, error: 'startPrice' })
    expect(parseNewListing({ ...base, reservePrice: '19' }, cfg, NOW)).toEqual({ ok: false, error: 'reservePrice' })
    expect(parseNewListing({ ...base, reservePrice: '25' }, cfg, NOW).ok).toBe(true)
  })
  it('remise en main propre : pas de port', () => {
    const r = parseNewListing({ ...base, handDelivery: true, shipping: 'n’importe quoi' }, cfg, NOW)
    expect(r.ok && r.value.shippingCents).toBe(0)
    expect(parseNewListing({ ...base, shipping: '0' }, cfg, NOW).ok).toBe(true)
    expect(parseNewListing({ ...base, shipping: '' }, cfg, NOW)).toEqual({ ok: false, error: 'shipping' })
  })
  it('fin entre 1 h et 14 jours après l’heure du serveur', () => {
    expect(parseNewListing({ ...base, endsAt: new Date(NOW + 30 * 60_000).toISOString() }, cfg, NOW)).toEqual({ ok: false, error: 'endsAt' })
    expect(parseNewListing({ ...base, endsAt: new Date(NOW + 15 * 86_400_000).toISOString() }, cfg, NOW)).toEqual({ ok: false, error: 'endsAt' })
  })
  it('mode ouvert ou invitation, rien d’autre', () => {
    expect(parseNewListing({ ...base, mode: 'invite' }, cfg, NOW).ok).toBe(true)
    expect(parseNewListing({ ...base, mode: 'public' }, cfg, NOW)).toEqual({ ok: false, error: 'mode' })
  })
})

describe('enchères', () => {
  const bids = [
    { id: '1', bidder_id: 'b', amount_cents: 1000, created_at: '2026-12-05T10:00:00Z' },
    { id: '2', bidder_id: 'c', amount_cents: 1500, created_at: '2026-12-05T10:01:00Z' },
    { id: '3', bidder_id: 'd', amount_cents: 1500, created_at: '2026-12-05T10:02:00Z' },
  ]
  it('à montant égal, la première arrivée gagne', () => {
    expect(topBid(bids)?.bidder_id).toBe('c')
  })
  it('prochaine enchère : départ, puis un pas au-dessus', () => {
    expect(minNextBidCents(800, [], 100)).toBe(800)
    expect(minNextBidCents(800, bids, 100)).toBe(1600)
  })
  it('anti-sniping : enchère dans les 2 dernières minutes → +2 min', () => {
    const end = NOW + 60_000
    expect(endsAfterBid(end, NOW, 120)).toBe(end + 120_000)
    expect(endsAfterBid(NOW + 121_000, NOW, 120)).toBe(NOW + 121_000)
  })
  it('clôture avec et sans réserve', () => {
    expect(closingOutcome(null, bids).winner?.bidder_id).toBe('c')
    expect(closingOutcome(1500, bids).winner?.bidder_id).toBe('c')
    expect(closingOutcome(2000, bids)).toEqual({ winner: null, reserveMet: false })
    expect(closingOutcome(null, [])).toEqual({ winner: null, reserveMet: false })
  })
  it('retrait sans enchère seulement, relance après une vente sans gagnant', () => {
    expect(canCancelListing('live', 0)).toBe(true)
    expect(canCancelListing('live', 1)).toBe(false)
    expect(canRelist('ended_unsold')).toBe(true)
    expect(canRelist('sold')).toBe(false)
  })
})

describe('commandes', () => {
  it('les transitions du code sont celles de la base', () => {
    const sql = readFileSync(path.join(__dirname, '../../supabase/drafts/market.sql'), 'utf8')
    const body = sql.slice(sql.indexOf('FUNCTION public.market_transition_allowed'), sql.indexOf('FUNCTION public.market_orders_guard'))
    const pairs = Array.from(body.matchAll(/\('([a-z_]+)',\s*'([a-z_]+)'\)/g)).map(m => `${m[1]}>${m[2]}`).sort()
    expect(pairs).toEqual(TRANSITIONS.map(([a, b]) => `${a}>${b}`).sort())
  })
  it('jamais de versement sans paiement', () => {
    expect(canTransition('en_attente_paiement', 'fonds_verses')).toBe(false)
    expect(canTransition('litige', 'recu')).toBe(false)
  })
  const o = { pay_by: new Date(NOW - 1).toISOString(), ship_by: new Date(NOW - 1).toISOString(), release_at: new Date(NOW - 1).toISOString(), paid_at: null, hasOpenDispute: false }
  it('échéances : paiement, expédition, libération automatique', () => {
    expect(dueAction({ ...o, status: 'en_attente_paiement' }, NOW)).toBe('expire')
    expect(dueAction({ ...o, status: 'paye' }, NOW)).toBe('refund_not_shipped')
    expect(dueAction({ ...o, status: 'expedie' }, NOW)).toBe('release')
    expect(dueAction({ ...o, status: 'expedie', release_at: new Date(NOW + 1000).toISOString() }, NOW)).toBeNull()
  })
  it('un litige suspend la libération automatique', () => {
    expect(dueAction({ ...o, status: 'expedie', hasOpenDispute: true }, NOW)).toBeNull()
    expect(dueAction({ ...o, status: 'expedie', card_dispute_id: 'dp_1' }, NOW)).toBeNull()
    expect(dueAction({ ...o, status: 'litige' }, NOW)).toBeNull()
  })
  it('actions de l’acheteur', () => {
    expect(buyerActions('en_attente_paiement', false)).toEqual(['pay'])
    expect(buyerActions('en_attente_paiement', true)).toEqual([])
    expect(buyerActions('expedie', false)).toEqual(['received', 'dispute'])
    expect(buyerActions('fonds_verses', false)).toEqual([])
  })
  it('expédition déclarée', () => {
    expect(parseShipment({ carrier: ' Colissimo ', tracking: '6A 123' }, false)).toEqual({ ok: true, value: { carrier: 'Colissimo', tracking: '6A123' } })
    expect(parseShipment({ carrier: '' }, false)).toEqual({ ok: false, error: 'carrier' })
    expect(parseShipment({}, true)).toEqual({ ok: true, value: { carrier: 'main_propre', tracking: null } })
    expect(parseShipment({ carrier: 'X', tracking: '<script>' }, false)).toEqual({ ok: false, error: 'tracking' })
    expect(trackingUrl('Colissimo', '6A1')).toContain('laposte.fr')
  })
})
