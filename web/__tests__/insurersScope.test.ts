// API assureurs : un assureur ne voit que ce que l'assuré a partagé avec lui.
import { describe, expect, test } from 'vitest'
import { body, makeWorld } from './insurersFixture'
import { DISCLAIMER } from '../lib/insurersApi'

function setup() {
  const w = makeWorld()
  const a = w.addKey('a').key
  const b = w.addKey('b').key
  const consentA = w.grant('a', w.user, [w.c1.id])
  const consentB = w.grant('b', w.user, [w.c2.id], { include_unfiled: true, share_purchase_prices: true })
  return { w, a, b, consentA, consentB }
}

describe('liste des assurés', () => {
  test("chaque assureur ne voit que les assurés qui l'ont choisi", async () => {
    const { w, a, consentA, b, consentB } = setup()
    w.grant('a', w.otherUser, [w.cOther.id], { status: 'revoked', revoked_at: '2026-12-01T00:00:00Z' })
    const ra = body(await w.call(a, 'GET', 'policyholders'))
    expect(ra.data.map((p: { id: string }) => p.id)).toEqual([consentA.id])
    expect(ra.data[0]).toMatchObject({
      display_name: 'Camille Martin', policy_ref: 'POL-1', includes_unfiled_objects: false,
      shared_collections: [{ id: w.c1.id, name: 'Atelier' }],
      object_count: 3, // scie, rabot, serre-joints prêtés ; ni vendu ni donné
    })
    const rb = body(await w.call(b, 'GET', 'policyholders'))
    expect(rb.data.map((p: { id: string }) => p.id)).toEqual([consentB.id])
    expect(rb.data[0].object_count).toBe(2) // canapé + lampe sans collection
  })

  test('pagination par curseur', async () => {
    const { w, a } = setup()
    w.grant('a', w.otherUser, [w.cOther.id])
    const p1 = body(await w.call(a, 'GET', 'policyholders?limit=1'))
    expect(p1.data).toHaveLength(1)
    expect(p1.next_cursor).toBeTruthy()
    const p2 = body(await w.call(a, 'GET', `policyholders?limit=1&cursor=${p1.next_cursor}`))
    expect(p2.data).toHaveLength(1)
    expect(p2.data[0].id).not.toBe(p1.data[0].id)
    expect(p2.next_cursor).toBeNull()
  })

  test("l'identifiant d'assuré n'est pas celui du compte Tiroir", async () => {
    const { w, a } = setup()
    const r = body(await w.call(a, 'GET', 'policyholders'))
    expect(JSON.stringify(r)).not.toContain(w.user)
  })
})

describe('inventaire', () => {
  test('seulement les collections partagées, sans objets vendus ni donnés', async () => {
    const { w, a, consentA } = setup()
    const r = body(await w.call(a, 'GET', `policyholders/${consentA.id}/inventory`))
    expect(r.data.map((o: { name: string }) => o.name)).toEqual(['Scie sur table', 'Raboteuse', 'Serre-joints prêtés'])
    expect(r.disclaimer).toBe(DISCLAIMER)
  })

  test('objets sans collection seulement si l’assuré les a cochés', async () => {
    const { w, a, consentA, b, consentB } = setup()
    const ra = body(await w.call(a, 'GET', `policyholders/${consentA.id}/inventory`))
    expect(ra.data.some((o: { name: string }) => o.name === 'Lampe')).toBe(false)
    const rb = body(await w.call(b, 'GET', `policyholders/${consentB.id}/inventory`))
    expect(rb.data.map((o: { name: string }) => o.name)).toEqual(['Canapé', 'Lampe'])
  })

  test("valeurs : celle de l'assuré d'abord, quantité, devise ISO", async () => {
    const { w, a, consentA } = setup()
    const r = body(await w.call(a, 'GET', `policyholders/${consentA.id}/inventory`))
    const [scie, rabot, pretes] = r.data
    expect(scie.estimated_value).toMatchObject({ amount: 1200.5, total: 1200.5, currency: 'EUR', source: 'tiroir', owner_value: null })
    expect(rabot.estimated_value).toMatchObject({ amount: 900, total: 1800, source: 'owner', tiroir_estimate: 700 })
    expect(pretes.estimated_value.currency).toBe('USD')
    expect(pretes.status).toBe('loaned')
  })

  test("prix d'achat seulement si l'assuré l'a accepté", async () => {
    const { w, a, consentA } = setup()
    let r = body(await w.call(a, 'GET', `policyholders/${consentA.id}/inventory`))
    expect(r.data[0].purchase).toBeNull()
    consentA.share_purchase_prices = true
    r = body(await w.call(a, 'GET', `policyholders/${consentA.id}/inventory`))
    expect(r.data[0].purchase).toEqual({ price: 2000, currency: 'EUR', date: '2015-03-12' })
  })

  test('photos (couverture en premier) et pièces jointes en URL signées de 15 minutes', async () => {
    const { w, a, consentA } = setup()
    const r = body(await w.call(a, 'GET', `policyholders/${consentA.id}/inventory`))
    const scie = r.data[0]
    expect(scie.photos.map((p: { is_cover: boolean }) => p.is_cover)).toEqual([true, false])
    expect(scie.photos[0].url).toContain('scie-1.jpg')
    expect(scie.photos[0].expires_at).toBe('2026-12-09T10:15:30.000Z')
    expect(scie.attachments[0]).toMatchObject({ name: 'facture.pdf', type: 'facture' })
  })

  test('filtre par collection, et collection non partagée : 404', async () => {
    const { w, a, consentA } = setup()
    expect(body(await w.call(a, 'GET', `policyholders/${consentA.id}/inventory?collection_id=${w.c1.id}`)).data).toHaveLength(3)
    expect((await w.call(a, 'GET', `policyholders/${consentA.id}/inventory?collection_id=${w.c2.id}`)).status).toBe(404)
  })

  test('pagination de l’inventaire', async () => {
    const { w, a, consentA } = setup()
    const p1 = body(await w.call(a, 'GET', `policyholders/${consentA.id}/inventory?limit=2`))
    const p2 = body(await w.call(a, 'GET', `policyholders/${consentA.id}/inventory?limit=2&cursor=${p1.next_cursor}`))
    expect([...p1.data, ...p2.data].map((o: { name: string }) => o.name)).toEqual(['Scie sur table', 'Raboteuse', 'Serre-joints prêtés'])
    expect(p2.next_cursor).toBeNull()
  })

  test('collection retirée du partage : ses objets disparaissent tout de suite', async () => {
    const { w, a, consentA } = setup()
    w.unshare(consentA, w.c1.id)
    expect(body(await w.call(a, 'GET', `policyholders/${consentA.id}/inventory`)).data).toEqual([])
  })
})

describe('accès hors périmètre', () => {
  test("l'assuré d'un autre assureur : 404, comme un identifiant inconnu", async () => {
    const { w, a, consentB } = setup()
    for (const id of [consentB.id, '00000000-0000-4000-8000-999999999999', 'pas-un-id']) {
      const r = await w.call(a, 'GET', `policyholders/${id}/inventory`)
      expect(r.status).toBe(404)
      expect(body(r).error.code).toBe('not_found')
    }
    // Rien n'est noté chez l'assuré pour un accès qui ne le concerne pas.
    expect(w.log.filter(l => l.consent_id === consentB.id)).toHaveLength(0)
  })

  test("un rapport d'un autre assureur : 404", async () => {
    const { w, a, b, consentB } = setup()
    const created = body(await w.call(b, 'POST', `policyholders/${consentB.id}/claims`, {
      loss_date: '2026-12-01', loss_type: 'fire', object_ids: [w.objects.canape.id],
    }))
    expect((await w.call(a, 'GET', `claims/${created.id}`)).status).toBe(404)
    expect((await w.call(a, 'GET', `claims/${created.id}.pdf`)).status).toBe(404)
  })

  test('une clé de test ne voit que les comptes de démonstration', async () => {
    const w = makeWorld()
    const t = w.addKey('test').key
    const real = w.grant('test', w.user, [w.c1.id])
    const demo = w.grant('test', w.demoUser, [w.cDemo.id])
    const list = body(await w.call(t, 'GET', 'policyholders'))
    expect(list.data.map((p: { id: string }) => p.id)).toEqual([demo.id])
    expect((await w.call(t, 'GET', `policyholders/${real.id}/inventory`)).status).toBe(404)
    expect(body(await w.call(t, 'GET', `policyholders/${demo.id}/inventory`)).data[0].name).toBe('Toupie')
  })
})
