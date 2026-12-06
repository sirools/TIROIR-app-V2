// Webhook Stripe du Market (/api/market/stripe/webhook) : signature,
// mode test/réel, doublons. Le traitement lui-même (lib/market/webhook.ts)
// est remplacé par un espion ; le moteur a ses propres tests.
import { createHmac } from 'crypto'
import { Readable } from 'stream'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { NextApiRequest, NextApiResponse } from 'next'

const SECRET = 'whsec_market_test'
const CONNECT_SECRET = 'whsec_market_connect'

const events = new Map<string, { processed_at: string | null; error?: string | null }>()
const handled: string[] = []
let failNext = false

vi.mock('../lib/supabase', () => ({
  adminSupabase: () => ({
    from: () => {
      let id = ''
      let patch: Record<string, unknown> | null = null
      const q = {
        select: () => q,
        eq: (_c: string, v: string) => { id = v; if (patch) { const row = events.get(id); if (row) Object.assign(row, patch) } return q },
        maybeSingle: async () => ({ data: events.get(id) ?? null, error: null }),
        upsert: async (row: { id: string }) => { if (!events.has(row.id)) events.set(row.id, { processed_at: null }); return { error: null } },
        update: (p: Record<string, unknown>) => { patch = p; return q },
      }
      return q
    },
  }),
}))

vi.mock('../lib/market/webhook', async (importOriginal) => {
  const real = await importOriginal<typeof import('../lib/market/webhook')>()
  return {
    ...real,
    handleMarketEvent: vi.fn(async (e: { id: string }) => {
      if (failNext) { failNext = false; throw new Error('Stripe indisponible') }
      handled.push(e.id)
      return 'ok'
    }),
  }
})

import handler from '../pages/api/market/stripe/webhook'

function sign(payload: string, secret = SECRET, t = Math.floor(Date.now() / 1000)) {
  const v1 = createHmac('sha256', secret).update(`${t}.${payload}`).digest('hex')
  return `t=${t},v1=${v1}`
}

async function call(payload: string, signature: string | undefined) {
  const req = Object.assign(Readable.from([Buffer.from(payload)]), {
    method: 'POST', headers: signature ? { 'stripe-signature': signature } : {},
  }) as unknown as NextApiRequest
  let status = 0
  let body: unknown = null
  const res = {
    status(s: number) { status = s; return res },
    json(b: unknown) { body = b; return res },
    end() { return res },
  } as unknown as NextApiResponse
  await handler(req, res)
  return { status, body: body as Record<string, unknown> }
}

const event = (over: Record<string, unknown> = {}) => JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed', livemode: false, data: { object: {} }, ...over })

beforeEach(() => {
  events.clear(); handled.length = 0; failNext = false
  process.env.MARKET_STRIPE_MODE = 'test'
  process.env.MARKET_STRIPE_SECRET_KEY = 'sk_test_market'
  process.env.MARKET_STRIPE_WEBHOOK_SECRET = SECRET
  process.env.MARKET_STRIPE_CONNECT_WEBHOOK_SECRET = CONNECT_SECRET
})

describe('webhook du Market', () => {
  test('signature absente ou fausse : 400, rien de traité', async () => {
    expect((await call(event(), undefined)).status).toBe(400)
    expect((await call(event(), sign(event(), 'whsec_autre'))).status).toBe(400)
    expect((await call(event(), sign(event().replace('evt_1', 'evt_2')))).status).toBe(400)
    expect(handled).toEqual([])
  })

  test('signature trop ancienne (rejeu) : 400', async () => {
    expect((await call(event(), sign(event(), SECRET, Math.floor(Date.now() / 1000) - 3600))).status).toBe(400)
  })

  test('signée par l’un ou l’autre secret (compte, comptes connectés) : traitée', async () => {
    expect((await call(event(), sign(event()))).status).toBe(200)
    const connect = event({ id: 'evt_c', type: 'account.updated' })
    expect((await call(connect, sign(connect, CONNECT_SECRET))).status).toBe(200)
    expect(handled).toEqual(['evt_1', 'evt_c'])
  })

  test('événement réel reçu par un serveur en mode test : refusé', async () => {
    const live = event({ livemode: true })
    expect((await call(live, sign(live))).status).toBe(400)
    expect(handled).toEqual([])
  })

  test('même événement reçu deux fois : traité une seule fois', async () => {
    await call(event(), sign(event()))
    const again = await call(event(), sign(event()))
    expect(again.status).toBe(200)
    expect(again.body).toMatchObject({ duplicate: true })
    expect(handled).toEqual(['evt_1'])
  })

  test('erreur pendant le traitement : 500, Stripe renverra, le second essai passe', async () => {
    failNext = true
    expect((await call(event(), sign(event()))).status).toBe(500)
    expect(events.get('evt_1')?.processed_at).toBeNull()
    expect((await call(event(), sign(event()))).status).toBe(200)
    expect(handled).toEqual(['evt_1'])
  })

  test('Market non configuré : 503', async () => {
    delete process.env.MARKET_STRIPE_SECRET_KEY
    expect((await call(event(), sign(event()))).status).toBe(503)
  })
})

describe('adresse de livraison selon la version d’API', async () => {
  const { paidSession } = await import('../lib/market/stripe')
  const stripe = (async () => ({ latest_charge: 'ch_1' })) as never
  const base = { id: 'cs_1', payment_intent: 'pi_1', payment_status: 'paid', amount_total: 1000, metadata: { kind: 'market_order', order_id: 'o1' } }
  const address = { line1: '1 rue', city: 'Dijon', postal_code: '21000', country: 'FR' }
  test('ancienne place : shipping_details', async () => {
    expect((await paidSession(stripe, { ...base, shipping_details: { name: 'A', address } }))?.shippingAddress).toMatchObject({ name: 'A', city: 'Dijon' })
  })
  test('nouvelle place : collected_information.shipping_details', async () => {
    expect((await paidSession(stripe, { ...base, collected_information: { shipping_details: { name: 'B', address } } }))?.shippingAddress).toMatchObject({ name: 'B', city: 'Dijon' })
  })
})
