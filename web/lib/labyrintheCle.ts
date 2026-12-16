// Clé d'accès au labyrinthe Torix 360° (tiroir.app/labyrinthe?cle=…).
// Serveur seulement : la clé vit dans la variable d'environnement
// LABYRINTHE_CLE (Vercel), jamais dans le dépôt ni dans le navigateur.
import { createHash, timingSafeEqual } from 'crypto'

/**
 * Vrai si `raw` est la clé du labyrinthe. Sans variable configurée (ou
 * avec une clé trop courte pour être sûre), personne n'entre.
 */
export function labyrintheKeyOk(raw: unknown, secret: string | undefined = process.env.LABYRINTHE_CLE): boolean {
  const expected = secret?.trim()
  if (!expected || expected.length < 12) return false
  const value = Array.isArray(raw) ? raw[0] : raw
  if (typeof value !== 'string' || value.length > 200) return false
  const a = Buffer.from(value)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

/** Cookie posé par tiroir.app/labyrinthe quand la clé est bonne. */
export const LABYRINTHE_COOKIE = 'tiroir_labyrinthe'

/** Valeur du cookie : une empreinte de la clé, jamais la clé elle-même. */
export function labyrintheCookieValue(secret: string | undefined = process.env.LABYRINTHE_CLE): string | null {
  const expected = secret?.trim()
  if (!expected || expected.length < 12) return null
  return createHash('sha256').update(`labyrinthe-torix-360:${expected}`).digest('base64url')
}

/** Vrai si le cookie reçu ouvre les fichiers du jeu (images, styles). */
export function labyrintheCookieOk(raw: string | undefined, secret: string | undefined = process.env.LABYRINTHE_CLE): boolean {
  const expected = labyrintheCookieValue(secret)
  if (!expected || typeof raw !== 'string') return false
  const a = Buffer.from(raw)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}
