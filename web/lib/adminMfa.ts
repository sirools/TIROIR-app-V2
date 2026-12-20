// Second facteur (TOTP, Supabase Auth MFA) exigé pour le back-office.
//
// Un mot de passe ou un compte Google volé ne doit pas suffire pour entrer
// dans l'admin : après la connexion, l'admin saisit aussi le code à six
// chiffres de son application d'authentification (/admin/2fa). Supabase
// note alors la session « aal2 » dans le jeton d'accès.
//
// Le jeton lu ici est celui que getUser() vient de faire valider par
// Supabase (même session, même cookie) : sa signature est donc vérifiée,
// et on contrôle en plus qu'il appartient bien à ce compte (sub).
//
// Interrupteur de secours : ADMIN_MFA=off dans Vercel coupe l'exigence
// (téléphone perdu, panne). À remettre aussitôt ; la voie normale pour un
// téléphone perdu est de supprimer le facteur dans le tableau de bord
// Supabase (Authentication → Users → le compte → MFA), puis d'en refaire un.

export const ADMIN_MFA_PATH = '/admin/2fa'

/** Exigé sauf si ADMIN_MFA vaut « off ». */
export function adminMfaRequired(flag: string | undefined = process.env.ADMIN_MFA): boolean {
  return (flag ?? '').trim().toLowerCase() !== 'off'
}

/** Niveau d'assurance du jeton d'accès (aal1, aal2), s'il appartient bien à ce compte. */
export function aalFromToken(token: string | null | undefined, userId: string): string | null {
  if (!token) return null
  const part = token.split('.')[1]
  if (!part) return null
  try {
    const payload = JSON.parse(Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'))
    if (!payload || payload.sub !== userId) return null
    return typeof payload.aal === 'string' ? payload.aal : null
  } catch {
    return null
  }
}

type SessionReader = { auth: { getSession: () => Promise<{ data: { session: { access_token: string } | null } }> } }

/**
 * Vrai si la session a passé le second facteur (ou si l'exigence est
 * coupée). À appeler APRÈS getUser() sur le même client.
 */
export async function hasSecondFactor(supabase: SessionReader, userId: string): Promise<boolean> {
  if (!adminMfaRequired()) return true
  const { data: { session } } = await supabase.auth.getSession()
  return aalFromToken(session?.access_token, userId) === 'aal2'
}

/** Adresse de retour sûre : un chemin du site, jamais un autre domaine. */
export function safeAdminNext(raw: unknown): string {
  const s = typeof raw === 'string' ? raw : ''
  if (!s.startsWith('/') || s.startsWith('//') || s.startsWith('/\\') || s.startsWith(ADMIN_MFA_PATH)) return '/admin'
  return s
}

/** Redirection vers la saisie du code, en gardant la page demandée. */
export function mfaRedirect(resolvedUrl: string) {
  return { redirect: { destination: `${ADMIN_MFA_PATH}?next=${encodeURIComponent(safeAdminNext(resolvedUrl))}`, permanent: false } } as const
}

/** Réponse d'API : admin connecté, mais sans second facteur. */
export const MFA_REQUIRED = 'MFA_REQUIRED'
