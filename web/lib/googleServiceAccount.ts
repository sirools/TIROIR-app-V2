// Badge Google pour le serveur : une clé API (GOOGLE_TTS_API_KEY) ou un
// compte de service (GOOGLE_TTS_SERVICE_ACCOUNT, le fichier JSON téléchargé
// depuis Google Cloud, collé tel quel ou encodé en base64). Serveur
// seulement : ce module lit des secrets, il ne doit jamais être importé par
// une page.
//
// Compte de service : le serveur signe un jeton (JWT, RS256) avec la clé
// privée du compte et l'échange contre un jeton d'accès d'une heure, gardé
// en mémoire tant qu'il est valable. Sans dépendance : node:crypto suffit.
import { createSign } from 'node:crypto'

const SCOPE = 'https://www.googleapis.com/auth/cloud-platform'
const TOKEN_URI = 'https://oauth2.googleapis.com/token'

type ServiceAccount = { client_email: string; private_key: string; token_uri?: string }

export type GoogleAuth =
  | { ok: true; headers: Record<string, string> }
  | { ok: false; code: 'config' | 'cle' | 'reseau'; error: string }

/** Lit le JSON du compte de service, collé brut ou en base64. */
export function lireCompteDeService(raw: string | undefined): ServiceAccount | null {
  const v = raw?.trim()
  if (!v) return null
  for (const texte of [v, Buffer.from(v, 'base64').toString('utf8')]) {
    try {
      const sa = JSON.parse(texte) as Partial<ServiceAccount>
      if (sa.client_email && sa.private_key) {
        // Certains copier-coller laissent les \n en toutes lettres.
        return { ...sa, private_key: sa.private_key.replace(/\\n/g, '\n') } as ServiceAccount
      }
    } catch {
      // essai suivant
    }
  }
  return null
}

const b64url = (s: string | Buffer) => Buffer.from(s).toString('base64url')

/** Le JWT signé que Google échange contre un jeton d'accès. */
export function assertion(sa: ServiceAccount, now = Math.floor(Date.now() / 1000)): string {
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claims = b64url(JSON.stringify({
    iss: sa.client_email,
    scope: SCOPE,
    aud: sa.token_uri || TOKEN_URI,
    iat: now,
    exp: now + 3600,
  }))
  const signature = createSign('RSA-SHA256').update(`${head}.${claims}`).sign(sa.private_key)
  return `${head}.${claims}.${b64url(signature)}`
}

let cache: { email: string; token: string; expire: number } | null = null

/** Pour les tests. */
export function oublierJeton() {
  cache = null
}

async function jetonDAcces(sa: ServiceAccount): Promise<GoogleAuth> {
  if (cache && cache.email === sa.client_email && cache.expire > Date.now() + 60_000) {
    return { ok: true, headers: { Authorization: `Bearer ${cache.token}` } }
  }
  let jwt: string
  try {
    jwt = assertion(sa)
  } catch {
    return { ok: false, code: 'config', error: 'Le compte de service Google est illisible : recolle le fichier JSON entier dans GOOGLE_TTS_SERVICE_ACCOUNT.' }
  }
  let res: Response
  try {
    res = await fetch(sa.token_uri || TOKEN_URI, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }),
      signal: AbortSignal.timeout(10_000),
    })
  } catch {
    return { ok: false, code: 'reseau', error: 'Google ne répond pas (connexion du compte de service). Réessaie.' }
  }
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number }
  if (!res.ok || !data.access_token) {
    return { ok: false, code: 'cle', error: 'Google refuse le compte de service : vérifie qu’il existe toujours et que sa clé n’a pas été supprimée.' }
  }
  cache = { email: sa.client_email, token: data.access_token, expire: Date.now() + (data.expires_in ?? 3600) * 1000 }
  return { ok: true, headers: { Authorization: `Bearer ${data.access_token}` } }
}

/** En-têtes d'authentification pour Text-to-Speech : compte de service d'abord, sinon clé API. */
export async function googleTtsAuth(
  env: { GOOGLE_TTS_SERVICE_ACCOUNT?: string; GOOGLE_TTS_API_KEY?: string } = process.env,
): Promise<GoogleAuth> {
  const brut = env.GOOGLE_TTS_SERVICE_ACCOUNT
  if (brut?.trim()) {
    const sa = lireCompteDeService(brut)
    if (!sa) {
      return { ok: false, code: 'config', error: 'GOOGLE_TTS_SERVICE_ACCOUNT n’est pas un fichier JSON de compte de service : recolle le fichier entier.' }
    }
    return jetonDAcces(sa)
  }
  const key = env.GOOGLE_TTS_API_KEY?.trim()
  if (key) return { ok: true, headers: { 'X-Goog-Api-Key': key } }
  return {
    ok: false,
    code: 'config',
    error: 'La synthèse vocale n’est pas configurée : ajoute GOOGLE_TTS_SERVICE_ACCOUNT (ou GOOGLE_TTS_API_KEY) dans Vercel, puis redéploie.',
  }
}
