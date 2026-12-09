// API assureurs : création et lecture des rapports de sinistre.
import { describe, expect, test } from 'vitest'
import { body, makeWorld } from './insurersFixture'
import { DISCLAIMER, parseClaimInput } from '../lib/insurersApi'

function setup() {
  const w = makeWorld()
  const a = w.addKey('a').key
  const consent = w.grant('a', w.user, [w.c1.id])
  const post = (b: unknown, h: Record<string, string> = {}) => w.call(a, 'POST', `policyholders/${consent.id}/claims`, b, h)
  return { w, a, consent, post }
}

describe('validation du corps', () => {
  const today = '2026-12-09'
  const ok = { loss_date: '2026-12-01', loss_type: 'theft', object_ids: ['00000000-0000-4000-8000-000000000001'] }
  test('corps valide', () => {
    expect(parseClaimInput(ok, today)).toMatchObject({ ok: true, input: { loss_type: 'theft', collection_id: null } })
  })
  test.each([
    [{ ...ok, loss_date: '2026-12-10' }, 'future'],
    [{ ...ok, loss_date: '2026-02-30' }, 'loss_date'],
    [{ ...ok, loss_type: 'flood' }, 'loss_type'],
    [{ loss_date: '2026-12-01', loss_type: 'fire' }, 'either'],
    [{ ...ok, collection_id: '00000000-0000-4000-8000-000000000002' }, 'either'],
    [{ ...ok, object_ids: [] }, '1 to 500'],
    [{ ...ok, object_ids: ['x'] }, 'list of ids'],
    [{ ...ok, loss_note: 'x'.repeat(2001) }, 'loss_note'],
  ])('refusé : %j', (b, hint) => {
    const r = parseClaimInput(b, today)
    expect(r.ok).toBe(false)
    expect(JSON.stringify(r)).toContain(hint)
  })
  test('doublons retirés', () => {
    const id = '00000000-0000-4000-8000-00000000000A'
    const r = parseClaimInput({ ...ok, object_ids: [id, id.toLowerCase()] }, today)
    expect(r.ok && r.input.object_ids).toEqual([id.toLowerCase()])
  })
})

describe('création', () => {
  test('201, Location, totaux par devise et mention « ordre de grandeur »', async () => {
    const { w, post } = setup()
    const r = await post({
      loss_date: '2026-12-01', loss_type: 'fire', insurer_ref: 'SIN-42',
      object_ids: [w.objects.rabot.id, w.objects.scie.id, w.objects.prete.id],
    })
    expect(r.status).toBe(201)
    const claim = body(r)
    expect(r.headers?.Location).toBe(`/api/insurers/v1/claims/${claim.id}`)
    expect(claim.items.map((i: { name: string }) => i.name)).toEqual(['Raboteuse', 'Scie sur table', 'Serre-joints prêtés'])
    expect(claim.total_estimated_value).toEqual([{ amount: 3000.5, currency: 'EUR' }, { amount: 50, currency: 'USD' }])
    expect(claim.disclaimer).toBe(DISCLAIMER)
    expect(claim).toMatchObject({ insurer_ref: 'SIN-42', loss_type: 'fire', policyholder_id: w.consents[0].id })
  })

  test('toute une collection partagée', async () => {
    const { w, post } = setup()
    const r = await post({ loss_date: '2026-12-01', loss_type: 'water', collection_id: w.c1.id })
    expect(r.status).toBe(201)
    expect(body(r).items).toHaveLength(3)
  })

  test('objets hors partage : 422 avec la liste, et rien de créé', async () => {
    const { w, post } = setup()
    const r = await post({
      loss_date: '2026-12-01', loss_type: 'theft',
      object_ids: [w.objects.scie.id, w.objects.canape.id, w.objects.vendu.id, w.objects.autre.id],
    })
    expect(r.status).toBe(422)
    expect(body(r).error).toMatchObject({
      code: 'objects_out_of_scope',
      object_ids: [w.objects.canape.id, w.objects.vendu.id, w.objects.autre.id],
    })
    expect(w.claims).toHaveLength(0)
  })

  test('collection non partagée : 422', async () => {
    const { w, post } = setup()
    const r = await post({ loss_date: '2026-12-01', loss_type: 'theft', collection_id: w.c2.id })
    expect(r.status).toBe(422)
    expect(body(r).error.collection_id).toBe(w.c2.id)
  })

  test('Idempotency-Key : le même rapport, pas un doublon', async () => {
    const { w, post } = setup()
    const payload = { loss_date: '2026-12-01', loss_type: 'fire', object_ids: [w.objects.scie.id] }
    const first = await post(payload, { 'idempotency-key': 'sin-42' })
    const second = await post(payload, { 'idempotency-key': 'sin-42' })
    expect(first.status).toBe(201)
    expect(second.status).toBe(200)
    expect(body(second).id).toBe(body(first).id)
    expect(w.claims).toHaveLength(1)
  })

  test("l'assuré est prévenu (sans bloquer la réponse)", async () => {
    const { w, post } = setup()
    const sent: string[] = []
    w.deps.notifyClaim = async (_c, insurer, claim) => { sent.push(`${insurer.name}:${claim.items.length}`) }
    await post({ loss_date: '2026-12-01', loss_type: 'fire', object_ids: [w.objects.scie.id] })
    expect(sent).toEqual(['Assureur A:1'])
    w.deps.notifyClaim = async () => { throw new Error('Resend en panne') }
    expect((await post({ loss_date: '2026-12-01', loss_type: 'fire', object_ids: [w.objects.rabot.id] })).status).toBe(201)
  })
})

describe('lecture', () => {
  test('le rapport reste figé quand l’inventaire change', async () => {
    const { w, a, post } = setup()
    const id = body(await post({ loss_date: '2026-12-01', loss_type: 'fire', object_ids: [w.objects.scie.id] })).id
    w.objects.scie.title = 'Renommée'
    w.objects.scie.market_value = 1
    w.unshare(w.consents[0], w.c1.id)
    const claim = body(await w.call(a, 'GET', `claims/${id}`))
    expect(claim.items[0]).toMatchObject({ name: 'Scie sur table', estimated_value: { amount: 1200.5 } })
    expect(claim.items[0].photos[0].url).toContain('scie-1.jpg')
  })

  test('PDF', async () => {
    const { w, a, post } = setup()
    const id = body(await post({ loss_date: '2026-12-01', loss_type: 'fire', object_ids: [w.objects.scie.id] })).id
    const r = await w.call(a, 'GET', `claims/${id}.pdf`)
    expect(r.status).toBe(200)
    expect('pdf' in r && r.pdf.toString()).toContain('%PDF')
    expect('filename' in r && r.filename).toMatch(/^tiroir-rapport-de-sinistre-[0-9a-f]{8}\.pdf$/)
  })

  test('rapport inconnu : 404', async () => {
    const { w, a } = setup()
    expect((await w.call(a, 'GET', 'claims/00000000-0000-4000-8000-999999999999')).status).toBe(404)
    expect((await w.call(a, 'GET', 'claims/pas-un-id.pdf')).status).toBe(404)
  })
})
