// « Écrire au fondateur » (accueil, encart investisseurs) : validation du
// message et mise en forme de l'e-mail. Pur : testable sans réseau.
export const CONTACT_MESSAGE_MAX = 3000
export const CONTACT_NAME_MAX = 120

export type FounderMessage = { name: string; email: string; company: string; message: string }
export type ContactError = 'name' | 'email' | 'message'

const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/

/** Champs nettoyés, ou le premier champ à corriger. */
export function parseFounderMessage(body: unknown): FounderMessage | { error: ContactError } {
  const b = (body ?? {}) as Record<string, unknown>
  const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
  const name = str(b.name, CONTACT_NAME_MAX)
  const email = str(b.email, 200)
  const company = str(b.company, CONTACT_NAME_MAX)
  const message = typeof b.message === 'string' ? b.message.trim() : ''
  if (!name) return { error: 'name' }
  if (!EMAIL.test(email)) return { error: 'email' }
  if (message.length < 10 || message.length > CONTACT_MESSAGE_MAX) return { error: 'message' }
  return { name, email, company, message }
}

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))

/** L'e-mail reçu par le fondateur : répondre écrit directement à l'auteur. */
export function founderEmail(m: FounderMessage, locale: string) {
  const who = m.company ? `${m.name} (${m.company})` : m.name
  const subject = `Tiroir Marketplace — message de ${who}`.slice(0, 180)
  const text = `${m.message}\n\n— ${who}\n${m.email}\nLangue du site : ${locale}\nEnvoyé depuis l'encart investisseurs de tiroir.app`
  const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.55;color:#121212">`
    + `<p style="white-space:pre-wrap;margin:0 0 18px">${esc(m.message)}</p>`
    + `<p style="margin:0;color:#5b5b5b">— ${esc(who)}<br>${esc(m.email)}<br>Langue du site : ${esc(locale)}<br>Envoyé depuis l'encart investisseurs de tiroir.app</p></div>`
  return { subject, text, html }
}
