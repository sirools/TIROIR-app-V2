import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

vi.mock('../lib/adminAuth', () => ({
  requireTorixOwnerApi: vi.fn(async () => ({ id: 'proprio' })),
}))
import { requireTorixOwnerApi } from '../lib/adminAuth'
import handler from '../pages/api/torix/voix'

type Res = { statusCode: number; headers: Record<string, string>; body: unknown }
function appel(body: unknown, method = 'POST') {
  const out: Res = { statusCode: 200, headers: {}, body: undefined }
  const res = {
    setHeader: (k: string, v: string) => { out.headers[k] = v },
    status: (c: number) => { out.statusCode = c; return res },
    json: (b: unknown) => { out.body = b; return res },
    send: (b: unknown) => { out.body = b; return res },
    end: () => res,
  }
  return handler({ method, body } as never, res as never).then(() => out)
}
const ok = { langue: 'fr', voix: 'fr-FR-Standard-A', vitesse: 'lente', hauteur: -2 }
const mp3 = (n: number) => ({ ok: true, status: 200, json: async () => ({ audioContent: Buffer.from([0xff, 0xf3, n]).toString('base64') }) })

beforeEach(() => { process.env.GOOGLE_TTS_API_KEY = 'cle-de-test' })
afterEach(() => { vi.unstubAllGlobals(); delete process.env.GOOGLE_TTS_API_KEY; delete process.env.GOOGLE_TTS_SERVICE_ACCOUNT })

describe('/api/torix/voix', () => {
  test('un couplet → MP3, avec les réglages et la clé en en-tête', async () => {
    const fetch = vi.fn(async () => mp3(1))
    vi.stubGlobal('fetch', fetch)
    const r = await appel({ ...ok, texte: 'Bonjour Torix.' })
    expect(r.statusCode).toBe(200)
    expect(r.headers['Content-Type']).toBe('audio/mpeg')
    expect(r.headers['X-Torix-Caracteres']).toBe('14')
    expect([...(r.body as Buffer)]).toEqual([0xff, 0xf3, 1])
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).not.toContain('key=')
    expect((init.headers as Record<string, string>)['X-Goog-Api-Key']).toBe('cle-de-test')
    expect(JSON.parse(init.body as string)).toEqual({
      input: { text: 'Bonjour Torix.' },
      voice: { languageCode: 'fr-FR', name: 'fr-FR-Standard-A' },
      audioConfig: { audioEncoding: 'MP3', speakingRate: 0.85, pitch: -2 },
    })
  })

  test('un long couplet accentué part en plusieurs appels, rendus en un seul MP3', async () => {
    let n = 0
    vi.stubGlobal('fetch', vi.fn(async () => mp3(++n)))
    const texte = 'Là-bas, l’été brûlé chante à côté des étoiles. '.repeat(100).trim()
    const r = await appel({ ...ok, texte })
    expect(r.statusCode).toBe(200)
    expect(n).toBeGreaterThan(1)
    expect((r.body as Buffer).length).toBe(3 * n)
  })

  test('le silence passe en SSML', async () => {
    const fetch = vi.fn(async () => mp3(0))
    vi.stubGlobal('fetch', fetch)
    const r = await appel({ ...ok, silence: true })
    expect(r.statusCode).toBe(200)
    expect(JSON.parse((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as string).input).toEqual({ ssml: '<speak><break time="1s"/></speak>' })
  })

  test('quota dépassé → 429 et message clair', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 429, text: async () => 'RESOURCE_EXHAUSTED' })))
    const r = await appel({ ...ok, texte: 'x' })
    expect(r.statusCode).toBe(429)
    expect((r.body as { error: string }).error).toMatch(/Quota/)
  })

  test('Google injoignable → 504', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('fetch failed') }))
    const r = await appel({ ...ok, texte: 'x' })
    expect(r.statusCode).toBe(504)
  })

  test('clé refusée → message sur la clé', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 403, text: async () => 'PERMISSION_DENIED' })))
    expect(((await appel({ ...ok, texte: 'x' })).body as { error: string }).error).toMatch(/clé/)
  })

  test('sans clé : 503, sans appeler Google', async () => {
    delete process.env.GOOGLE_TTS_API_KEY
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    expect((await appel({ ...ok, texte: 'x' })).statusCode).toBe(503)
    expect(fetch).not.toHaveBeenCalled()
  })

  test('texte vide ou trop long : 400, sans appeler Google', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    expect((await appel({ ...ok, texte: ' ' })).statusCode).toBe(400)
    expect((await appel({ ...ok, texte: 'a'.repeat(5001) })).statusCode).toBe(400)
    expect(fetch).not.toHaveBeenCalled()
  })

  test('hors propriétaire : rien ne part', async () => {
    vi.mocked(requireTorixOwnerApi).mockResolvedValueOnce(null)
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    await appel({ ...ok, texte: 'x' })
    expect(fetch).not.toHaveBeenCalled()
  })
})
