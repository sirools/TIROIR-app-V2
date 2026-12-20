// « Écrire au fondateur » : validation, e-mail échappé, API protégée.
import { describe, expect, test, vi, beforeEach } from 'vitest'
import { founderEmail, parseFounderMessage } from '../lib/founderContact'

const send = vi.fn()
vi.mock('../lib/ululeServer', () => ({ sendEmail: (...a: unknown[]) => send(...a) }))
import handler from '../pages/api/contact/founder'

function call(body: Record<string, unknown>, ip = '1.2.3.4') {
  const res = { statusCode: 0, json: vi.fn(), setHeader: vi.fn(), status(c: number) { this.statusCode = c; return this } }
  return handler({ method: 'POST', body, headers: { 'x-forwarded-for': ip }, socket: {} } as never, res as never).then(() => res)
}
const ok = { name: 'Ada', email: 'ada@fonds.example', company: 'Fonds A', message: 'Bonjour, parlons de Tiroir.' }

describe('écrire au fondateur', () => {
  beforeEach(() => { send.mockReset(); send.mockResolvedValue({ ok: true, id: 'x' }) })

  test('validation : nom, e-mail, message', () => {
    expect(parseFounderMessage({ ...ok, name: ' ' })).toEqual({ error: 'name' })
    expect(parseFounderMessage({ ...ok, email: 'pas-une-adresse' })).toEqual({ error: 'email' })
    expect(parseFounderMessage({ ...ok, message: 'court' })).toEqual({ error: 'message' })
    expect(parseFounderMessage(ok)).toEqual(ok)
  })

  test('e-mail : HTML échappé, auteur et adresse en clair', () => {
    const m = founderEmail({ ...ok, message: '<script>x</script>' }, 'fr')
    expect(m.html).not.toContain('<script>')
    expect(m.text).toContain('ada@fonds.example')
    expect(m.subject).toContain('Ada (Fonds A)')
  })

  test('envoi : chez le fondateur, réponse à l’auteur', async () => {
    const res = await call({ ...ok, openedAt: Date.now() - 10_000 }, '9.9.9.1')
    expect(res.statusCode).toBe(200)
    expect(send).toHaveBeenCalledOnce()
    expect(send.mock.calls[0][0].replyTo).toBe('ada@fonds.example')
  })

  test('robots : champ piège ou envoi instantané, rien ne part', async () => {
    expect((await call({ ...ok, website: 'spam' }, '9.9.9.2')).statusCode).toBe(200)
    expect((await call({ ...ok, openedAt: Date.now() }, '9.9.9.3')).statusCode).toBe(200)
    expect(send).not.toHaveBeenCalled()
  })

  test('cinq messages par heure au plus par connexion', async () => {
    for (let i = 0; i < 5; i++) expect((await call(ok, '9.9.9.4')).statusCode).toBe(200)
    expect((await call(ok, '9.9.9.4')).statusCode).toBe(429)
  })
})
