// Vendre ailleurs — chiffrement des jetons eBay et signature de l'état OAuth.
// Serveur uniquement (node:crypto).
//
// Les jetons eBay donnent la main sur le compte vendeur du membre : ce sont
// des données personnelles (RGPD). Ils sont chiffrés par le site avant
// d'être écrits en base (AES-256-GCM, liés au compte : un jeton copié sur
// une autre ligne ne s'ouvre pas), et effacés à la déconnexion.
//
// CLÉS. CHANNEL_TOKENS_KEY chiffre. Pour en changer : poser la nouvelle dans
// CHANNEL_TOKENS_KEY et l'ancienne en tête de CHANNEL_TOKENS_KEY_PREVIOUS
// (virgules). Tout se lit avec n'importe laquelle, tout s'écrit avec la
// première. Sans CHANNEL_TOKENS_KEY, la clé est dérivée de la clé service
// Supabase (comme la messagerie) — à remplacer avant la production.
import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

type Purpose = 'token' | 'state'

function baseKeys(env: NodeJS.ProcessEnv = process.env): string[] {
  const explicit = [env.CHANNEL_TOKENS_KEY, ...(env.CHANNEL_TOKENS_KEY_PREVIOUS ?? '').split(',')]
    .map(k => (k ?? '').trim()).filter(Boolean)
  const service = env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  const all = service && !explicit.includes(service) ? [...explicit, service] : explicit
  if (!all.length) throw new Error('CHANNEL_TOKENS_KEY manquant')
  return all
}

const derive = (base: string, purpose: Purpose) => createHmac('sha256', base).update(`tiroir-canaux:${purpose}`).digest()
const b64 = (b: Buffer) => b.toString('base64url')

/** Chiffre un jeton pour un compte (le contexte lie le jeton à sa ligne). */
export function sealToken(context: string, token: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', derive(baseKeys()[0], 'token'), iv)
  cipher.setAAD(Buffer.from(context))
  const data = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()])
  return `v1.${b64(iv)}.${b64(cipher.getAuthTag())}.${b64(data)}`
}

/** Le jeton en clair, ou null s'il a été altéré, déplacé, ou si aucune clé ne l'ouvre. */
export function openToken(context: string, stored: string | null | undefined): string | null {
  const [version, iv, tag, data] = (stored ?? '').split('.')
  if (version !== 'v1' || !iv || !tag || data === undefined) return null
  for (const base of baseKeys()) {
    try {
      const decipher = createDecipheriv('aes-256-gcm', derive(base, 'token'), Buffer.from(iv, 'base64url'))
      decipher.setAAD(Buffer.from(context))
      decipher.setAuthTag(Buffer.from(tag, 'base64url'))
      return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8')
    } catch {
      /* clé suivante */
    }
  }
  return null
}

// ── État OAuth ────────────────────────────────────────────────────
// Le paramètre `state` envoyé à eBay, et gardé dans un cookie : il lie le
// retour d'eBay au compte qui a cliqué (anti-CSRF), et transporte la ville
// et le code postal de l'emplacement d'inventaire. Valable 15 minutes.

export type OAuthState = { userId: string; objectId: string | null; city: string; postalCode: string }
export const STATE_TTL_MS = 15 * 60_000
export const STATE_COOKIE = 'tiroir_ebay_state'

export function signState(state: OAuthState, now = Date.now()): string {
  const payload = b64(Buffer.from(JSON.stringify({ ...state, exp: now + STATE_TTL_MS, n: b64(randomBytes(8)) })))
  return `${payload}.${b64(createHmac('sha256', derive(baseKeys()[0], 'state')).update(payload).digest())}`
}

export function readState(raw: string | null | undefined, now = Date.now()): OAuthState | null {
  const [payload, signature] = (raw ?? '').split('.')
  if (!payload || !signature) return null
  const given = Buffer.from(signature)
  const valid = baseKeys().some(base => {
    const expected = Buffer.from(b64(createHmac('sha256', derive(base, 'state')).update(payload).digest()))
    return expected.length === given.length && timingSafeEqual(expected, given)
  })
  if (!valid) return null
  try {
    const s = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    if (typeof s.exp !== 'number' || s.exp < now || typeof s.userId !== 'string') return null
    return { userId: s.userId, objectId: typeof s.objectId === 'string' ? s.objectId : null, city: String(s.city ?? ''), postalCode: String(s.postalCode ?? '') }
  } catch {
    return null
  }
}
