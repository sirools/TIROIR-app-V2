import { createVerify, generateKeyPairSync } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { assertion, googleTtsAuth, lireCompteDeService, oublierJeton } from '../lib/googleServiceAccount'

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
const sa = { type: 'service_account', client_email: 'torix-voix@projet.iam.gserviceaccount.com', private_key: pem }
const json = JSON.stringify(sa)

beforeEach(() => oublierJeton())
afterEach(() => vi.unstubAllGlobals())

describe('lecture du fichier JSON', () => {
  test('collé brut, en base64, ou avec des \\n en toutes lettres', () => {
    expect(lireCompteDeService(json)?.client_email).toBe(sa.client_email)
    expect(lireCompteDeService(Buffer.from(json).toString('base64'))?.client_email).toBe(sa.client_email)
    const echappe = json.replace(/\\n/g, '\\\\n')
    expect(lireCompteDeService(echappe)?.private_key).toBe(pem)
  })
  test('autre chose : refusé', () => {
    expect(lireCompteDeService('pas du json')).toBeNull()
    expect(lireCompteDeService('{"client_id":"x"}')).toBeNull()
    expect(lireCompteDeService('  ')).toBeNull()
  })
})

describe('jeton signé', () => {
  test('RS256, signé par la clé du compte, pour une heure', () => {
    const [h, c, s] = assertion(sa, 1000).split('.')
    expect(JSON.parse(Buffer.from(h, 'base64url').toString())).toEqual({ alg: 'RS256', typ: 'JWT' })
    expect(JSON.parse(Buffer.from(c, 'base64url').toString())).toEqual({
      iss: sa.client_email, scope: 'https://www.googleapis.com/auth/cloud-platform',
      aud: 'https://oauth2.googleapis.com/token', iat: 1000, exp: 4600,
    })
    expect(createVerify('RSA-SHA256').update(`${h}.${c}`).verify(publicKey, Buffer.from(s, 'base64url'))).toBe(true)
  })
})

describe('googleTtsAuth', () => {
  test('compte de service : jeton échangé une fois, puis gardé', async () => {
    const fetch = vi.fn(async () => ({ ok: true, json: async () => ({ access_token: 'jeton', expires_in: 3600 }) }))
    vi.stubGlobal('fetch', fetch)
    const env = { GOOGLE_TTS_SERVICE_ACCOUNT: json, GOOGLE_TTS_API_KEY: 'cle' }
    expect(await googleTtsAuth(env)).toEqual({ ok: true, headers: { Authorization: 'Bearer jeton' } })
    expect(await googleTtsAuth(env)).toEqual({ ok: true, headers: { Authorization: 'Bearer jeton' } })
    expect(fetch).toHaveBeenCalledTimes(1)
    const body = (fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as URLSearchParams
    expect(body.get('grant_type')).toBe('urn:ietf:params:oauth:grant-type:jwt-bearer')
  })
  test('compte refusé par Google : message clair', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, json: async () => ({ error: 'invalid_grant' }) })))
    const r = await googleTtsAuth({ GOOGLE_TTS_SERVICE_ACCOUNT: json })
    expect(r.ok).toBe(false)
    expect(!r.ok && r.code).toBe('cle')
  })
  test('JSON mal collé : message de configuration', async () => {
    const r = await googleTtsAuth({ GOOGLE_TTS_SERVICE_ACCOUNT: '{"type":' })
    expect(!r.ok && r.code).toBe('config')
  })
  test('clé API seule', async () => {
    expect(await googleTtsAuth({ GOOGLE_TTS_API_KEY: ' cle ' })).toEqual({ ok: true, headers: { 'X-Goog-Api-Key': 'cle' } })
  })
  test('rien : pas configuré', async () => {
    expect(await googleTtsAuth({})).toMatchObject({ ok: false, code: 'config' })
  })
})
