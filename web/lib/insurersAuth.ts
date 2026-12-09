// Clés de l'API assureurs (docs/PLAN-API-ASSUREURS.md, § 2.2 et § 3).
//
// Format : tir_live_<prefix>_<secret>, ou tir_test_… pour un assureur de
// démonstration. <prefix> : 8 caractères [a-z0-9], publics, pour retrouver
// la clé en base sans la connaître. <secret> : 32 octets aléatoires en
// base64url (43 caractères). En base, seul le SHA-256 (hex) de la clé
// entière : un secret aléatoire de 256 bits n'a pas besoin de bcrypt.
//
// Module sans dépendance (hors node:crypto), testé à part.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

export type KeyMode = 'live' | 'test'

const KEY_RE = /^tir_(live|test)_([a-z0-9]{8})_([A-Za-z0-9_-]{43})$/
const PREFIX_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'

export const hashApiKey = (key: string) => createHash('sha256').update(key, 'utf8').digest('hex')

/** Une clé neuve. `key` ne s'affiche qu'une fois ; seuls `prefix` et `hash` sont gardés. */
export function generateApiKey(mode: KeyMode): { key: string; prefix: string; hash: string } {
  const bytes = randomBytes(8)
  const prefix = Array.from(bytes, b => PREFIX_ALPHABET[b % PREFIX_ALPHABET.length]).join('')
  const secret = randomBytes(32).toString('base64url')
  const key = `tir_${mode}_${prefix}_${secret}`
  return { key, prefix, hash: hashApiKey(key) }
}

/** Mode et préfixe d'une clé bien formée, ou null. */
export function parseApiKey(raw: string): { mode: KeyMode; prefix: string } | null {
  const m = KEY_RE.exec(raw)
  return m ? { mode: m[1] as KeyMode, prefix: m[2] } : null
}

/** La clé portée par « Authorization: Bearer … », ou null. */
export function bearerKey(header: string | string[] | undefined): string | null {
  const value = Array.isArray(header) ? header[0] : header
  if (!value) return null
  const m = /^Bearer\s+(\S+)\s*$/i.exec(value)
  return m ? m[1] : null
}

/** Comparaison en temps constant du hachage de la clé et de celui gardé en base. */
export function keyMatches(key: string, storedHash: string): boolean {
  const given = Buffer.from(hashApiKey(key), 'hex')
  const expected = Buffer.from(storedHash, 'hex')
  return given.length === expected.length && given.length > 0 && timingSafeEqual(given, expected)
}

/** Empreinte d'une adresse IP pour le journal : jamais l'IP en clair. */
export function hashIp(ip: string | null | undefined, salt: string): string | null {
  if (!ip) return null
  return createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 32)
}
