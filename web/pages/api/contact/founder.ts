// « Écrire au fondateur » : le message part par e-mail dans la boîte du
// fondateur (adresse côté serveur seulement), avec l'adresse de l'auteur en
// « répondre à ». Rien n'est enregistré en base.
//
// Anti-robots : champ piège invisible, envoi trop rapide refusé, et cinq
// messages par heure au plus par adresse IP (mémoire de l'instance : un
// frein, pas une garantie).
import type { NextApiRequest, NextApiResponse } from 'next'
import { sendEmail } from '../../../lib/ululeServer'
import { torixOwnerEmail } from '../../../lib/torixOwner'
import { founderEmail, parseFounderMessage } from '../../../lib/founderContact'

const WINDOW_MS = 60 * 60 * 1000
const PER_WINDOW = 5
const MIN_FILL_MS = 3000
const recent = new Map<string, number[]>()

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'method' })
  }
  const body = (req.body ?? {}) as Record<string, unknown>
  // Robot : on fait comme si tout allait bien.
  if (typeof body.website === 'string' && body.website.trim()) return res.status(200).json({ ok: true })
  if (typeof body.openedAt === 'number' && Date.now() - body.openedAt < MIN_FILL_MS) return res.status(200).json({ ok: true })

  const parsed = parseFounderMessage(body)
  if ('error' in parsed) return res.status(400).json({ error: parsed.error })

  const ip = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',')[0].trim()
  const now = Date.now()
  const hits = (recent.get(ip) ?? []).filter(t => now - t < WINDOW_MS)
  if (hits.length >= PER_WINDOW) return res.status(429).json({ error: 'rate' })
  recent.set(ip, [...hits, now])

  const to = torixOwnerEmail()
  if (!to) return res.status(500).json({ error: 'send' })
  const locale = typeof body.locale === 'string' ? body.locale.slice(0, 5) : 'fr'
  const sent = await sendEmail({
    to,
    email: founderEmail(parsed, locale),
    from: 'Tiroir <hello@tiroir.app>',
    replyTo: parsed.email,
  })
  if (!sent.ok) {
    console.error('[contact][founder]', sent.error)
    return res.status(502).json({ error: 'send' })
  }
  return res.status(200).json({ ok: true })
}
