// Clé d'accès au labyrinthe Torix 360° (tiroir.app/labyrinthe?cle=…).
// Serveur seulement : la clé vit dans la variable d'environnement
// LABYRINTHE_CLE (Vercel), jamais dans le dépôt ni dans le navigateur.
import { timingSafeEqual } from 'crypto'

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
