import type { NextApiRequest, NextApiResponse } from 'next'
import { DEMO_TO, parseDemoRequest, renderDemoEmail } from '../../../lib/insurers'
import { asLocale } from '../../../lib/localeRouting'
import { sendEmail } from '../../../lib/ululeServer'

// POST /api/assureurs/demo — formulaire « Demander une démo » de la page
// /assureurs. Rien n'est enregistré en base : la demande part par e-mail à
// hello@tiroir.app (Resend), avec l'adresse du demandeur en « répondre à ».
//
// Garde-fous : champ piège (« site », invisible pour un humain), champs
// limités à la liste et à leur longueur (lib/insurers.ts), et une limite
// grossière par adresse IP, en mémoire de l'instance (une fonction Vercel
// peut en avoir plusieurs : c'est un frein, pas une barrière).

const WINDOW_MS = 10 * 60 * 1000
const MAX_PER_WINDOW = 5
const hits = new Map<string, number[]>()

function tooMany(ip: string): boolean {
  const now = Date.now()
  const recent = (hits.get(ip) ?? []).filter(t => now - t < WINDOW_MS)
  recent.push(now)
  hits.set(ip, recent)
  return recent.length > MAX_PER_WINDOW
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' })
  }

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>
  // Champ piège rempli : un robot. On fait comme si tout allait bien.
  if (typeof body.site === 'string' && body.site.trim()) return res.status(200).json({ ok: true })

  const parsed = parseDemoRequest(body)
  if (!parsed.ok) return res.status(400).json({ error: 'INVALID', fields: parsed.errors })

  const ip = String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim() || req.socket.remoteAddress || 'inconnue'
  if (tooMany(ip)) return res.status(429).json({ error: 'TOO_MANY_REQUESTS' })

  const sent = await sendEmail({
    to: DEMO_TO,
    from: 'Tiroir <hello@tiroir.app>',
    replyTo: parsed.data.email,
    email: renderDemoEmail(parsed.data, asLocale(typeof body.locale === 'string' ? body.locale : 'fr')),
  })
  if (!sent.ok) {
    // L'erreur reste dans les journaux du serveur, sans les données saisies.
    console.error('[assureurs/demo] envoi impossible :', sent.error)
    return res.status(502).json({ error: 'SEND_FAILED' })
  }
  return res.status(200).json({ ok: true })
}
