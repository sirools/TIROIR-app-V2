// Facture de vente du vendeur à l'acheteur : fiche de facturation, contenu
// figé selon le régime de TVA, avoir, acheteur lu dans la session Stripe,
// PDF, émission idempotente et Checkout qui demande l'adresse de facturation.
import { describe, expect, test, vi } from 'vitest'

vi.mock('../lib/supabase', () => ({ supabase: {}, adminSupabase: () => ({}) }))
import {
  buyerOfSession, creditContent, invoiceContent, invoiceYear, parseBilling, splitVat, type SellerBilling,
} from '../lib/market/saleInvoice'
import { saleInvoicePdf } from '../lib/market/saleInvoicePdf'
import { creditSaleInvoice, issueSaleInvoice } from '../lib/market/saleInvoiceServer'
import { createSaleCheckout, type SaleOrder } from '../lib/market/sales'

const seller = (over: Partial<SellerBilling> = {}): SellerBilling => ({
  legalName: 'Atelier Ougier', line1: '1 rue des Tiroirs', line2: null, postalCode: '75011', city: 'Paris', country: 'FR',
  siret: '73282932000074', vatNumber: 'FR40732829320', regime: 'franchise', prefix: 'TIROIR', ...over,
})
const order = { id: '0f1e2d3c-0000-4000-8000-000000000001', title: 'Veste en laine', price_cents: 40_000, shipping_cents: 0, paid_at: '2026-12-19T10:00:00.000Z' }

describe('fiche de facturation', () => {
  test('fiche complète : nettoyée et acceptée', () => {
    const r = parseBilling({ legalName: '  Atelier  Ougier ', line1: '1 rue des Tiroirs', postalCode: '75011', city: 'Paris', siret: '732 829 320 00074', regime: 'franchise', prefix: 'tir' })
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.billing).toMatchObject({ legalName: 'Atelier Ougier', siret: '73282932000074', prefix: 'TIR', country: 'FR', vatNumber: null })
  })
  test('SIRET faux, régime absent : refusés', () => {
    const r = parseBilling({ legalName: 'A', line1: 'x', postalCode: '1', city: 'y', siret: '12345678901234' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.fields).toEqual(expect.arrayContaining(['siret', 'regime']))
  })
  test('TVA à 20 % sans numéro de TVA : refusée', () => {
    const r = parseBilling({ legalName: 'A', line1: 'x', postalCode: '1', city: 'y', siret: '552100554', regime: 'tva' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.fields).toEqual(['vatNumber'])
  })
})

describe('contenu de la facture', () => {
  test('TVA à 20 % : le prix payé est TTC, HT et TVA en sont tirés', () => {
    expect(splitVat(40_000, 'tva')).toEqual({ htCents: 33_333, vatCents: 6_667, rateBps: 2000 })
    expect(splitVat(40_000, 'franchise')).toEqual({ htCents: 40_000, vatCents: 0, rateBps: 0 })
  })
  test('franchise : mention 293 B, total = prix payé, acheteur pro avec son n° de TVA', () => {
    const c = invoiceContent({ ...order, shipping_cents: 900 }, seller(), {
      name: 'Tom Martin', businessName: 'Studio Martin', vatNumber: 'FR12345678901',
      address: { line1: '5 rue Haute', line2: null, postalCode: '69001', city: 'Lyon', country: 'FR' },
    }, '2026-12-19T10:00:05.000Z')
    expect(c.totals).toEqual({ htCents: 40_900, vatCents: 0, ttcCents: 40_900 })
    expect(c.lines.map(l => l.label)).toEqual(['Veste en laine', 'Frais de port'])
    expect(c.buyer).toEqual({ name: 'Studio Martin — Tom Martin', address: ['5 rue Haute', '69001 Lyon'], vatNumber: 'FR12345678901' })
    expect(c.mentions[0]).toContain('293 B')
    expect(c.mentions.join(' ')).toContain('acquittée le 19/12/2026')
  })
  test('régime de la marge : pas de TVA détaillée, mention biens d’occasion', () => {
    const c = invoiceContent(order, seller({ regime: 'marge' }), null, '2026-12-19T10:00:05.000Z')
    expect(c.totals.vatCents).toBe(0)
    expect(c.mentions[0]).toContain('Biens d’occasion')
    expect(c.buyer.name).toBe('Client Tiroir')
  })
  test('année de la série à l’heure de Paris', () => {
    expect(invoiceYear('2026-12-31T23:30:00.000Z')).toBe(2027)
    expect(invoiceYear('2026-12-31T22:30:00.000Z')).toBe(2026)
  })
  test('avoir : mêmes montants, rattaché à la facture annulée', () => {
    const f = { ...invoiceContent(order, seller(), null, '2026-12-19T10:00:05.000Z'), number: 'TIROIR-2026-0001' }
    const a = creditContent(f, '2026-12-22T09:00:00.000Z', 'vente remboursée')
    expect(a.kind).toBe('avoir')
    expect(a.totals).toEqual(f.totals)
    expect(a.credits).toEqual({ number: 'TIROIR-2026-0001', issuedAt: f.issuedAt })
    expect(a.mentions[0]).toContain('TIROIR-2026-0001')
    expect('number' in a).toBe(false)
  })
})

describe('acheteur lu dans la session Stripe', () => {
  test('raison sociale, adresse de facturation et n° de TVA', () => {
    expect(buyerOfSession({
      customer_details: {
        name: 'Tom Martin', business_name: 'Studio Martin', email: 'x@y.z',
        address: { line1: '5 rue Haute', postal_code: '69001', city: 'Lyon', country: 'FR' },
        tax_ids: [{ type: 'eu_vat', value: 'fr 12 345678901' }],
      },
    })).toEqual({
      name: 'Tom Martin', businessName: 'Studio Martin', vatNumber: 'FR12345678901',
      address: { line1: '5 rue Haute', line2: null, postalCode: '69001', city: 'Lyon', country: 'FR' },
    })
  })
  test('rien de saisi : null', () => {
    expect(buyerOfSession({})).toBeNull()
  })
})

describe('PDF', () => {
  test('facture et avoir s’écrivent en PDF', async () => {
    const f = { ...invoiceContent(order, seller({ regime: 'tva' }), null, '2026-12-19T10:00:05.000Z'), number: 'TIROIR-2026-0001' }
    const pdf = await saleInvoicePdf(f)
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF')
    const avoir = await saleInvoicePdf({ ...creditContent(f, '2026-12-20T10:00:00.000Z', 'vente remboursée'), number: 'TIROIR-2026-0002' })
    expect(avoir.length).toBeGreaterThan(1000)
  })
})

// ── Émission : base simulée ──────────────────────────────────────────
function fakeDb(opts: { status?: string; billing?: boolean; rpcCreated?: boolean; existing?: Record<string, unknown> | null } = {}) {
  const rpc = vi.fn(async (_fn: string, args: Record<string, unknown>) => ({ data: [{ id: 'inv-1', number: `${args.p_prefix}-2026-0001`, created: opts.rpcCreated ?? true }], error: null }))
  const notifications: unknown[] = []
  const orderErrors: unknown[] = []
  const row = { id: order.id, source: 'auction', status: opts.status ?? 'paye', seller_id: 's1', buyer_id: 'b1', ...order }
  const billingRow = { legal_name: 'Atelier Ougier', address_line1: '1 rue des Tiroirs', address_line2: null, postal_code: '75011', city: 'Paris', country: 'FR', siret: '73282932000074', vat_number: null, vat_regime: 'franchise', prefix: 'TIROIR' }
  const db = {
    rpc,
    from: (table: string) => {
      const q: Record<string, unknown> = {}
      Object.assign(q, {
        select: () => q, eq: () => q, or: () => q, order: () => q, limit: () => q,
        maybeSingle: async () => ({
          data: table === 'market_orders' ? row : table === 'market_seller_billing' ? (opts.billing === false ? null : billingRow) : table === 'market_sale_invoices' ? opts.existing ?? null : null,
          error: null,
        }),
        upsert: async (r: unknown) => { notifications.push(r); return { error: null } },
        update: (p: unknown) => { orderErrors.push(p); return q },
      })
      return q
    },
  }
  return { db: db as never, rpc, notifications, orderErrors }
}

describe('émission', () => {
  test('vente payée, vendeur pro : facture émise, acheteur et vendeur prévenus', async () => {
    const f = fakeDb()
    expect(await issueSaleInvoice(f.db, order.id, null)).toBe('issued')
    expect(f.rpc).toHaveBeenCalledWith('market_issue_sale_invoice', expect.objectContaining({ p_kind: 'facture', p_prefix: 'TIROIR', p_total_cents: 40_000, p_credits: null }))
    expect(f.notifications).toHaveLength(2)
  })
  test('webhook rejoué : la base renvoie la facture déjà émise, personne n’est prévenu deux fois', async () => {
    const f = fakeDb({ rpcCreated: false })
    expect(await issueSaleInvoice(f.db, order.id, null)).toBe('already')
    expect(f.notifications).toHaveLength(0)
  })
  test('vendeur particulier (sans fiche) : pas de facture', async () => {
    const f = fakeDb({ billing: false })
    expect(await issueSaleInvoice(f.db, order.id, null)).toBe('no_profile')
    expect(f.rpc).not.toHaveBeenCalled()
  })
  test('commande pas encore payée : rien', async () => {
    const f = fakeDb({ status: 'en_attente_paiement' })
    expect(await issueSaleInvoice(f.db, order.id, null)).toBe('not_paid')
  })
  test('erreur de la base : notée sur la commande, jamais levée', async () => {
    const f = fakeDb()
    f.rpc.mockResolvedValueOnce({ data: null, error: { message: 'boom' } } as never)
    expect(await issueSaleInvoice(f.db, order.id, null)).toBe('error')
    expect(JSON.stringify(f.orderErrors)).toContain('boom')
  })
  test('remboursement : avoir rattaché à la facture', async () => {
    const content = { ...invoiceContent(order, seller(), null, '2026-12-19T10:00:05.000Z') }
    const f = fakeDb({ existing: { id: 'inv-1', number: 'TIROIR-2026-0001', prefix: 'TIROIR', content } })
    expect(await creditSaleInvoice(f.db, order.id)).toBe('credited')
    expect(f.rpc).toHaveBeenCalledWith('market_issue_sale_invoice', expect.objectContaining({ p_kind: 'avoir', p_credits: 'inv-1' }))
  })
  test('remboursement sans facture : rien', async () => {
    const f = fakeDb({ existing: null })
    expect(await creditSaleInvoice(f.db, order.id)).toBe('none')
  })
})

describe('Checkout', () => {
  const saleOrder = { id: order.id, title: 'Veste', price_cents: 40_000, shipping_cents: 0, hand_delivery: true } as SaleOrder
  const base = { order: saleOrder, amountsTotal: 40_000, labels: { shipping: 'Port', description: 'Tiroir — Veste' }, locale: 'fr' as const, successUrl: 'https://x/ok', cancelUrl: 'https://x', expiresAt: 2_000_000_000, email: null }
  test('vendeur qui facture : adresse de facturation et n° de TVA demandés', async () => {
    const stripe = vi.fn(async () => ({ id: 'cs_1', url: 'https://stripe' }))
    await createSaleCheckout(stripe as never, { ...base, invoicing: true })
    const body = (stripe.mock.calls[0] as unknown[])[2] as Record<string, unknown>
    expect(body.billing_address_collection).toBe('required')
    expect(body.tax_id_collection).toEqual({ enabled: true })
  })
  test('envoi : l’adresse n’est acceptée que dans les pays de la zone payée', async () => {
    const call = async (o: Partial<SaleOrder>) => {
      const stripe = vi.fn(async () => ({ id: 'cs_1', url: 'https://stripe' }))
      await createSaleCheckout(stripe as never, { ...base, order: { ...saleOrder, hand_delivery: false, shipping_cents: 2500, ...o } as SaleOrder })
      return (stripe.mock.calls[0] as unknown[])[2] as { shipping_address_collection?: { allowed_countries: string[] } }
    }
    const world = await call({ shipping_zone: 'world' })
    expect(world.shipping_address_collection?.allowed_countries).toContain('IN')
    expect(world.shipping_address_collection?.allowed_countries).not.toContain('FR')
    expect((await call({ shipping_zone: 'eu' })).shipping_address_collection?.allowed_countries).toContain('DE')
    expect((await call({ shipping_zone: null })).shipping_address_collection?.allowed_countries).toEqual(['FR', 'MC'])
    expect((await call({ hand_delivery: true })).shipping_address_collection).toBeUndefined()
  })
  test('vendeur particulier : rien de plus demandé', async () => {
    const stripe = vi.fn(async () => ({ id: 'cs_1', url: 'https://stripe' }))
    await createSaleCheckout(stripe as never, base)
    const body = (stripe.mock.calls[0] as unknown[])[2] as Record<string, unknown>
    expect(body.billing_address_collection).toBeUndefined()
    expect(body.tax_id_collection).toBeUndefined()
  })
})
