// API assureurs : clés (format, hachage, refus uniformes, limite de requêtes).
import { describe, expect, test } from 'vitest'
import { bearerKey, generateApiKey, hashApiKey, hashIp, keyMatches, parseApiKey } from '../lib/insurersAuth'
import { body, makeWorld } from './insurersFixture'

describe('format des clés', () => {
  test('une clé neuve se relit, et seule son empreinte est gardée', () => {
    const g = generateApiKey('live')
    expect(g.key).toMatch(/^tir_live_[a-z0-9]{8}_[A-Za-z0-9_-]{43}$/)
    expect(parseApiKey(g.key)).toEqual({ mode: 'live', prefix: g.prefix })
    expect(g.hash).toBe(hashApiKey(g.key))
    expect(g.hash).not.toContain(g.key.split('_')[3])
    expect(keyMatches(g.key, g.hash)).toBe(true)
    expect(keyMatches(`${g.key.slice(0, -1)}A`, g.hash)).toBe(false)
    expect(keyMatches(g.key, '')).toBe(false)
  })

  test('les clés de test portent tir_test_', () => {
    expect(parseApiKey(generateApiKey('test').key)?.mode).toBe('test')
  })

  test.each(['', 'tir_live_abc', 'tir_prod_abcdefgh_' + 'a'.repeat(43), 'Bearer x', 'tir_live_ABCDEFGH_' + 'a'.repeat(43)])(
    'clé mal formée refusée : %s', raw => expect(parseApiKey(raw)).toBeNull(),
  )

  test('en-tête Authorization', () => {
    expect(bearerKey('Bearer abc')).toBe('abc')
    expect(bearerKey('bearer   abc ')).toBe('abc')
    expect(bearerKey('Basic abc')).toBeNull()
    expect(bearerKey(undefined)).toBeNull()
  })

  test("l'IP n'est jamais gardée en clair", () => {
    const h = hashIp('203.0.113.7', 'sel')!
    expect(h).toHaveLength(32)
    expect(h).not.toContain('203')
    expect(hashIp(null, 'sel')).toBeNull()
  })
})

describe('clé invalide', () => {
  test('sans clé, mal formée, inconnue ou fausse : le même 401', async () => {
    const w = makeWorld()
    const { key } = w.addKey('a')
    const forged = `${key.slice(0, -4)}AAAA`
    const unknown = generateApiKey('live').key
    for (const k of [null, 'nimporte-quoi', forged, unknown]) {
      const r = await w.call(k, 'GET', 'policyholders')
      expect(r.status).toBe(401)
      expect(body(r)).toEqual({ error: { code: 'invalid_api_key', message: 'Missing or invalid API key.' } })
      expect(r.headers?.['WWW-Authenticate']).toBe('Bearer')
    }
    expect(w.log).toHaveLength(0)
  })

  test('clé révoquée : refusée dès la requête suivante', async () => {
    const w = makeWorld()
    const { key, record } = w.addKey('a')
    expect((await w.call(key, 'GET', 'policyholders')).status).toBe(200)
    record.revoked_at = new Date().toISOString()
    expect((await w.call(key, 'GET', 'policyholders')).status).toBe(401)
  })

  test('assureur suspendu : toutes ses clés refusées', async () => {
    const w = makeWorld()
    const { key } = w.addKey('a')
    w.insurers.a.status = 'suspended'
    expect((await w.call(key, 'GET', 'policyholders')).status).toBe(401)
  })

  test("une clé tir_test_ sur un assureur réel (et l'inverse) est refusée", async () => {
    const w = makeWorld()
    expect((await w.call(w.addKey('a', { mode: 'test' }).key, 'GET', 'policyholders')).status).toBe(401)
    expect((await w.call(w.addKey('test', { mode: 'live' }).key, 'GET', 'policyholders')).status).toBe(401)
  })
})

describe('limite de requêtes', () => {
  test('au-delà de la limite par minute : 429 avec Retry-After', async () => {
    const w = makeWorld()
    const { key } = w.addKey('a', { limit: 2 })
    expect((await w.call(key, 'GET', 'policyholders')).status).toBe(200)
    expect((await w.call(key, 'GET', 'policyholders')).status).toBe(200)
    const r = await w.call(key, 'GET', 'policyholders')
    expect(r.status).toBe(429)
    expect(body(r).error.code).toBe('rate_limited')
    expect(r.headers?.['Retry-After']).toBe('30')
  })

  test('chaque clé a sa propre limite', async () => {
    const w = makeWorld()
    const k1 = w.addKey('a', { limit: 1 }).key
    const k2 = w.addKey('a', { limit: 1 }).key
    expect((await w.call(k1, 'GET', 'policyholders')).status).toBe(200)
    expect((await w.call(k2, 'GET', 'policyholders')).status).toBe(200)
    expect((await w.call(k1, 'GET', 'policyholders')).status).toBe(429)
  })
})

describe('routes', () => {
  test('route inconnue : 404 ; mauvaise méthode : 405', async () => {
    const w = makeWorld()
    const { key } = w.addKey('a')
    expect((await w.call(key, 'GET', 'nope')).status).toBe(404)
    const r = await w.call(key, 'DELETE', 'policyholders')
    expect(r.status).toBe(405)
    expect(r.headers?.Allow).toBe('GET')
  })

  test('limite de page invalide ou curseur illisible : 400', async () => {
    const w = makeWorld()
    const { key } = w.addKey('a')
    expect((await w.call(key, 'GET', 'policyholders?limit=0')).status).toBe(400)
    expect((await w.call(key, 'GET', 'policyholders?limit=101')).status).toBe(400)
    expect((await w.call(key, 'GET', 'policyholders?cursor=zzz')).status).toBe(400)
  })
})
