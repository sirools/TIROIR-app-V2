// API assureurs : le retrait du consentement agit à la requête suivante,
// sur tout (liste, inventaire, création et lecture des rapports).
import { describe, expect, test } from 'vitest'
import { body, makeWorld } from './insurersFixture'

function setup() {
  const w = makeWorld()
  const a = w.addKey('a').key
  const consent = w.grant('a', w.user, [w.c1.id])
  return { w, a, consent }
}

describe('révocation', () => {
  test("l'assuré disparaît de la liste", async () => {
    const { w, a, consent } = setup()
    expect(body(await w.call(a, 'GET', 'policyholders')).data).toHaveLength(1)
    w.revoke(consent)
    expect(body(await w.call(a, 'GET', 'policyholders')).data).toHaveLength(0)
  })

  test('inventaire : 403 consent_revoked, noté dans le journal', async () => {
    const { w, a, consent } = setup()
    expect((await w.call(a, 'GET', `policyholders/${consent.id}/inventory`)).status).toBe(200)
    w.revoke(consent)
    const r = await w.call(a, 'GET', `policyholders/${consent.id}/inventory`)
    expect(r.status).toBe(403)
    expect(body(r).error.code).toBe('consent_revoked')
    expect(w.log.at(-1)).toMatchObject({ action: 'read_inventory', status_code: 403, consent_id: consent.id, user_id: w.user })
  })

  test('plus de rapport de sinistre après la révocation', async () => {
    const { w, a, consent } = setup()
    w.revoke(consent)
    const r = await w.call(a, 'POST', `policyholders/${consent.id}/claims`, {
      loss_date: '2026-12-01', loss_type: 'fire', object_ids: [w.objects.scie.id],
    })
    expect(r.status).toBe(403)
    expect(w.claims).toHaveLength(0)
    expect(w.log.at(-1)).toMatchObject({ action: 'create_claim', status_code: 403 })
  })

  test('un rapport déjà créé ne se lit plus, ni en JSON ni en PDF', async () => {
    const { w, a, consent } = setup()
    const created = body(await w.call(a, 'POST', `policyholders/${consent.id}/claims`, {
      loss_date: '2026-12-01', loss_type: 'fire', object_ids: [w.objects.scie.id],
    }))
    expect((await w.call(a, 'GET', `claims/${created.id}`)).status).toBe(200)
    w.revoke(consent)
    expect((await w.call(a, 'GET', `claims/${created.id}`)).status).toBe(403)
    expect((await w.call(a, 'GET', `claims/${created.id}.pdf`)).status).toBe(403)
    expect(w.log.slice(-2).map(l => [l.action, l.status_code])).toEqual([['read_claim', 403], ['read_claim_pdf', 403]])
  })

  test('un nouveau consentement ne rouvre pas les rapports de l’ancien', async () => {
    const { w, a, consent } = setup()
    const created = body(await w.call(a, 'POST', `policyholders/${consent.id}/claims`, {
      loss_date: '2026-12-01', loss_type: 'water', object_ids: [w.objects.scie.id],
    }))
    w.revoke(consent)
    const again = w.grant('a', w.user, [w.c1.id])
    expect((await w.call(a, 'GET', `claims/${created.id}`)).status).toBe(403)
    expect((await w.call(a, 'GET', `policyholders/${again.id}/inventory`)).status).toBe(200)
  })
})
