// Bac à sable des e-mails : en pré-prod, aucun vrai e-mail ne part vers
// une adresse qui n'est pas explicitement autorisée.
//
// Une seule règle, partagée par le site (web/lib/ululeServer.ts, par où
// passent tous les envois du site) et par les Edge Functions qui écrivent à
// Resend (create-share-link, send-lifecycle-emails). Aucune dépendance à
// Deno ni à Node : l'environnement est passé en paramètre.
//
// Variables :
//   EMAIL_SANDBOX         « true » (ou 1, yes, oui, on) : le bac à sable est
//                         actif. Absente ou autre valeur : rien ne change
//                         (la prod n'a pas cette variable)…
//                         … SAUF sur la base de pré-prod : là, le bac à
//                         sable est toujours actif, variable oubliée ou à
//                         false (NEXT_PUBLIC_SUPABASE_URL côté site,
//                         SUPABASE_URL dans les Edge Functions).
//   EMAIL_SANDBOX_ALLOW   adresses autorisées, séparées par des virgules :
//                         adresse exacte (clement@exemple.fr) ou domaine
//                         entier (@tiroir.app). Vide : rien ne part.
//   EMAIL_SANDBOX_REDIRECT  facultatif : une adresse (elle-même autorisée)
//                         qui reçoit, à la place du destinataire refusé,
//                         l'e-mail avec le destinataire d'origine dans le
//                         sujet. Absente : l'e-mail refusé n'est que
//                         journalisé.
//
// Sûr par défaut une fois activé : liste vide, adresse mal formée,
// redirection non autorisée → rien ne part.

export type SandboxEnv = (name: string) => string | undefined

export type SandboxDecision =
  | { action: 'send'; to: string; subjectPrefix: string }
  | { action: 'redirect'; to: string; subjectPrefix: string; originalTo: string }
  | { action: 'drop'; originalTo: string; reason: 'not_allowed' | 'invalid' }

const TRUE = new Set(['true', '1', 'yes', 'oui', 'on'])

export const SANDBOX_PREFIX = '[pré-prod] '

// Même réf. que web/lib/preprod.ts, recopiée : ce fichier n'importe rien
// (il sert tel quel au site et aux Edge Functions).
const PREPROD_HOST = 'qjcwunmfhgkflebguoxo.supabase.co'

function onPreprodDatabase(env: SandboxEnv): boolean {
  return ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_URL'].some(name => {
    try { return new URL(env(name) ?? '').hostname === PREPROD_HOST } catch { return false }
  })
}

export function sandboxActive(env: SandboxEnv): boolean {
  return onPreprodDatabase(env) || TRUE.has((env('EMAIL_SANDBOX') ?? '').trim().toLowerCase())
}

const normalize = (address: string) => address.trim().toLowerCase()

/** Adresse simple, sans nom affiché ni chevrons : une@chose.tld. */
function plainAddress(address: string): string | null {
  const a = normalize(address)
  return /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(a) ? a : null
}

export function allowList(env: SandboxEnv): string[] {
  return (env('EMAIL_SANDBOX_ALLOW') ?? '')
    .split(',')
    .map(normalize)
    .filter(Boolean)
}

export function isAllowed(address: string, allow: string[]): boolean {
  const a = plainAddress(address)
  if (!a) return false
  const domain = a.slice(a.lastIndexOf('@'))
  return allow.some(rule => (rule.startsWith('@') ? domain === rule : a === rule))
}

/** Que faire d'un e-mail destiné à `to` ? Hors bac à sable : l'envoyer tel quel. */
export function sandboxDecision(to: string, env: SandboxEnv): SandboxDecision {
  if (!sandboxActive(env)) return { action: 'send', to, subjectPrefix: '' }
  const allow = allowList(env)
  if (!plainAddress(to)) return { action: 'drop', originalTo: to, reason: 'invalid' }
  if (isAllowed(to, allow)) return { action: 'send', to: normalize(to), subjectPrefix: SANDBOX_PREFIX }
  const redirect = env('EMAIL_SANDBOX_REDIRECT')
  if (redirect && isAllowed(redirect, allow)) {
    return {
      action: 'redirect',
      to: normalize(redirect),
      subjectPrefix: `${SANDBOX_PREFIX}(pour ${maskAddress(to)}) `,
      originalTo: to,
    }
  }
  return { action: 'drop', originalTo: to, reason: 'not_allowed' }
}

/** Pour les journaux : jamais l'adresse en clair (a***@domaine.fr). */
export function maskAddress(address: string): string {
  const a = normalize(address)
  const at = a.lastIndexOf('@')
  if (at < 1) return '***'
  return `${a[0]}***${a.slice(at)}`
}
