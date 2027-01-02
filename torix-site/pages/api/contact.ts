// Envoie une demande du formulaire à Clément, par Resend. Rien n'est stocké
// ici, et aucune donnée du visiteur n'est écrite dans les journaux.
import type { NextApiRequest, NextApiResponse } from 'next'
import { CONTACT_EMAIL } from '../../components/copy'

export const config = { api: { bodyParser: { sizeLimit: '16kb' } } }

// tiroir.app est le domaine vérifié chez Resend ; torixai.app ne l'est pas encore.
const FROM = 'Torix <contact@tiroir.app>'
const SUBJECTS: Record<string, string> = {
  attente: 'Liste d’attente',
  residence: 'Candidature à la résidence',
  lab: 'Collaboration Lab',
  devis: 'Demande de devis',
}

// Frein simple contre les rafales : 5 demandes par adresse IP en 10 minutes,
// par instance du serveur.
const WINDOW = 10 * 60 * 1000
const recent = new Map<string, number[]>()
function tooMany(ip: string): boolean {
  const now = Date.now()
  if (recent.size > 1000) recent.clear()
  const times = (recent.get(ip) ?? []).filter(t => now - t < WINDOW)
  recent.set(ip, [...times, now])
  return times.length >= 5
}

const clean = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '')
const oneLine = (value: unknown, max: number) => clean(value, max).replace(/\s+/g, ' ')

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false })
  // Le formulaire envoie du JSON depuis ce site, et rien d'autre.
  const site = req.headers['sec-fetch-site']
  if (!req.headers['content-type']?.startsWith('application/json') || (site && site !== 'same-origin')) {
    return res.status(403).json({ ok: false })
  }

  const body = req.body ?? {}
  // Champ invisible : seul un robot le remplit. On répond comme si tout allait bien.
  if (clean(body.website, 10)) return res.status(200).json({ ok: true })

  const subject = Object.prototype.hasOwnProperty.call(SUBJECTS, body.path) ? SUBJECTS[body.path] : null
  const name = oneLine(body.name, 120)
  const email = oneLine(body.email, 200)
  const about = oneLine(body.about, 80)
  const message = clean(body.message, 1200)
  if (!subject || !name || !message || !/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email)) {
    return res.status(400).json({ ok: false })
  }

  const ip = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',')[0].trim()
  if (tooMany(ip)) return res.status(429).json({ ok: false })

  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) {
    console.error('contact : RESEND_API_KEY manquante')
    return res.status(503).json({ ok: false })
  }

  try {
    const response = await fetch(`${process.env.RESEND_API_URL || 'https://api.resend.com'}/emails`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        from: FROM,
        to: [CONTACT_EMAIL],
        reply_to: email,
        subject: `Torix · ${subject} · ${name}`,
        text: [
          `Demande : ${subject}`,
          about !== '' && `À propos de : ${about}`,
          `Nom : ${name}`,
          `E-mail : ${email}`,
          `Page : ${body.lang === 'en' ? 'anglaise' : 'française'}`,
          '',
          message,
          '',
          'Répondre à cet e-mail écrit directement à cette personne.',
        ].filter(line => line !== false).join('\n'),
      }),
    })
    if (!response.ok) {
      console.error('contact : Resend a refusé l’envoi', response.status)
      return res.status(502).json({ ok: false })
    }
    return res.status(200).json({ ok: true })
  } catch {
    console.error('contact : Resend injoignable')
    return res.status(502).json({ ok: false })
  }
}
