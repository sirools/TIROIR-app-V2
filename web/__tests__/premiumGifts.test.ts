import { describe, expect, test, vi } from 'vitest'
import { grantMessage, handleGiftAction, revokeMessage } from '../lib/premiumGifts'

// Premium à vie offert depuis le back-office (brief du 17/12/2026). Les
// règles vivent dans la base (supabase/drafts/tests/premium_a_vie.test.sql) ;
// ici : le chemin du back-office, et ses messages.

const ADMIN = 'ad000000-0000-0000-0000-000000000000'

function fakeDb(opts: { accounts?: { id: string; email: string }[]; grant?: string; revoke?: string } = {}) {
  const rpcs: { name: string; args: Record<string, unknown> }[] = []
  const logs: unknown[] = []
  const accounts = opts.accounts ?? [{ id: 'u1', email: 'proche@test.tiroir' }]
  const db = {
    rpc: vi.fn(async (name: string, args: Record<string, unknown>) => {
      rpcs.push({ name, args })
      if (name === 'admin_list_accounts') {
        const q = String(args.p_query).toLowerCase()
        return { data: accounts.filter(a => a.email.toLowerCase().includes(q)), error: null }
      }
      if (name === 'admin_grant_lifetime_premium') return { data: opts.grant ?? 'OK', error: null }
      if (name === 'admin_revoke_lifetime_premium') return { data: opts.revoke ?? 'free', error: null }
      return { data: null, error: null }
    }),
    from: vi.fn(() => ({ insert: async (row: unknown) => { logs.push(row); return { error: null } } })),
    auth: { admin: { getUserById: vi.fn(async (id: string) => ({ data: { user: accounts.find(a => a.id === id) ?? null } })) } },
  }
  return { db, rpcs, logs }
}

describe('offrir le Premium à vie', () => {
  test('par e-mail (casse ignorée) : offert, avec la note et l’admin, tracé', async () => {
    const { db, rpcs, logs } = fakeDb()
    const r = await handleGiftAction(db, ADMIN, { action: 'grant', email: ' Proche@Test.Tiroir ', note: ' contributeur Ulule ' })
    expect(r.status).toBe(200)
    expect(r.body.message).toContain('proche@test.tiroir')
    expect(rpcs).toContainEqual({ name: 'admin_grant_lifetime_premium', args: { p_user_id: 'u1', p_admin_id: ADMIN, p_note: 'contributeur Ulule' } })
    expect(logs).toContainEqual({ user_id: 'u1', action: 'admin.premium_gift', payload: { by: ADMIN, note: 'contributeur Ulule' } })
  })

  test('e-mail sans compte : message clair, aucune fonction d’écriture appelée', async () => {
    const { db, rpcs, logs } = fakeDb()
    const r = await handleGiftAction(db, ADMIN, { action: 'grant', email: 'inconnu@test.tiroir' })
    expect(r.status).toBe(404)
    expect(r.body.error).toBe('Aucun compte Tiroir pour inconnu@test.tiroir. Aucun compte n\'a été créé.')
    expect(rpcs.map(c => c.name)).toEqual(['admin_list_accounts'])
    expect(logs).toEqual([])
  })

  test('une adresse qui en contient une autre ne suffit pas (correspondance exacte)', async () => {
    const { db } = fakeDb({ accounts: [{ id: 'u2', email: 'marie.proche@test.tiroir' }] })
    const r = await handleGiftAction(db, ADMIN, { action: 'grant', email: 'proche@test.tiroir' })
    expect(r.status).toBe(404)
  })

  test.each(['PAYING_WEB', 'PAYING_STORE'])('compte qui paie déjà (%s) : refusé, prévenu, rien de tracé', async code => {
    const { db, logs } = fakeDb({ grant: code })
    const r = await handleGiftAction(db, ADMIN, { action: 'grant', email: 'proche@test.tiroir' })
    expect(r.status).toBe(409)
    expect(r.body.code).toBe(code)
    expect(r.body.error).toContain('Rien n\'a été changé : son abonnement continue')
    expect(logs).toEqual([])
  })

  test('note trop longue : refusée avant la base', async () => {
    const { db, rpcs } = fakeDb()
    const r = await handleGiftAction(db, ADMIN, { action: 'grant', email: 'proche@test.tiroir', note: 'x'.repeat(501) })
    expect(r.status).toBe(400)
    expect(rpcs).toEqual([])
  })
})

describe('retirer le Premium à vie', () => {
  test('par la fiche du compte : palier rendu, objets intacts, tracé', async () => {
    const { db, logs } = fakeDb({ revoke: 'free' })
    const r = await handleGiftAction(db, ADMIN, { action: 'revoke', user_id: 'u1' })
    expect(r).toEqual({ status: 200, body: { ok: true, plan: 'free', message: 'Premium à vie retiré : proche@test.tiroir est de nouveau en Gratuit. Ses objets n\'ont pas bougé.' } })
    expect(logs).toContainEqual({ user_id: 'u1', action: 'admin.premium_gift_revoked', payload: { by: ADMIN, plan: 'free' } })
  })

  test('compte sans cadeau : refusé', () => {
    expect(revokeMessage('NOT_GIFT', 'a@b.c').status).toBe(409)
  })
})

test('toute réponse inconnue de la base est une erreur, jamais un succès', () => {
  expect(grantMessage('???', 'a@b.c').status).toBe(500)
  expect(revokeMessage('???', 'a@b.c').status).toBe(500)
})
