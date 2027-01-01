// Premium à vie offert depuis le back-office (brief du 17/12/2026).
//
// La logique est ici, séparée de la route /api/admin/premium-gifts, pour
// être testée sans réseau ni base (__tests__/premiumGifts.test.ts). La
// route vérifie d'abord que l'appelant est admin (requireAdminApi), puis
// passe un client à clé de service : la clé ne quitte jamais le serveur.
//
// Les règles elles-mêmes (refus d'un compte qui paie, palier rendu au
// retrait, journal premium_gifts) vivent dans la base :
// supabase/migrations/20261217120000_premium_a_vie.sql.

// Client Supabase à clé de service (faux client dans les tests).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

export type GiftResult = { status: number; body: Record<string, unknown> }

export type LifetimeAccess = {
  user_id: string
  email: string
  display_name: string | null
  note: string | null
  granted_at: string
  granted_by_email: string | null
  previous_plan: string
}

const NOTE_MAX = 500

/** Réponse de admin_grant_lifetime_premium → message pour le back-office. */
export function grantMessage(code: string, email: string): GiftResult {
  switch (code) {
    case 'OK':           return { status: 200, body: { ok: true, message: `${email} a maintenant le Premium à vie.` } }
    case 'ALREADY':      return { status: 409, body: { error: `${email} a déjà le Premium à vie.` } }
    case 'PAYING_WEB':   return { status: 409, body: { code, error: `${email} a un abonnement en cours sur le site (Stripe). Rien n'a été changé : son abonnement continue. Pour lui offrir le Premium à vie, il faut d'abord que cet abonnement s'arrête.` } }
    case 'PAYING_STORE': return { status: 409, body: { code, error: `${email} a un abonnement en cours dans l'app (App Store ou Google Play). Rien n'a été changé : son abonnement continue. Pour lui offrir le Premium à vie, il faut d'abord qu'il le résilie dans les réglages de son téléphone et que la période payée se termine.` } }
    case 'PRO':          return { status: 409, body: { code, error: `${email} est en Pro (sur facture ou par une équipe). Rien n'a été changé.` } }
    case 'UNKNOWN':      return { status: 404, body: { error: `Aucun compte Tiroir pour ${email}. Aucun compte n'a été créé.` } }
    default:             return { status: 500, body: { error: `Réponse inattendue : ${code}` } }
  }
}

const PLAN_LABEL: Record<string, string> = { free: 'Gratuit', premium: 'Premium', pro: 'Pro' }

/** Réponse de admin_revoke_lifetime_premium → message pour le back-office. */
export function revokeMessage(code: string, email: string): GiftResult {
  if (code === 'NOT_GIFT') return { status: 409, body: { error: `${email} n'a pas de Premium à vie offert.` } }
  if (code === 'UNKNOWN') return { status: 404, body: { error: `Aucun compte Tiroir pour ${email}.` } }
  const label = PLAN_LABEL[code]
  if (!label) return { status: 500, body: { error: `Réponse inattendue : ${code}` } }
  return { status: 200, body: { ok: true, plan: code, message: `Premium à vie retiré : ${email} est de nouveau en ${label}. Ses objets n'ont pas bougé.` } }
}

/** Compte par adresse e-mail exacte (casse ignorée). Jamais de création. */
export async function findAccountByEmail(db: Db, email: string): Promise<{ id: string; email: string } | null> {
  const wanted = email.trim().toLowerCase()
  if (!wanted.includes('@')) return null
  const { data, error } = await db.rpc('admin_list_accounts', { p_plan: null, p_query: wanted, p_limit: 100, p_offset: 0 })
  if (error) throw new Error(error.message)
  const row = ((data ?? []) as { id: string; email: string | null }[]).find(r => (r.email ?? '').toLowerCase() === wanted)
  return row ? { id: row.id, email: row.email as string } : null
}

async function emailOf(db: Db, userId: string): Promise<string | null> {
  const { data } = await db.auth.admin.getUserById(userId)
  return data?.user?.email ?? null
}

/** Liste des accès à vie en cours, avec leur nombre. */
export async function listLifetime(db: Db): Promise<GiftResult> {
  const { data, error } = await db.rpc('admin_list_lifetime_premium')
  if (error) return { status: 500, body: { error: error.message } }
  const gifts = (data ?? []) as LifetimeAccess[]
  return { status: 200, body: { gifts, count: gifts.length } }
}

/**
 * POST du back-office.
 *   { action: 'grant',  email | user_id, note? }
 *   { action: 'revoke', email | user_id }
 * `adminId` : l'admin vérifié par requireAdminApi (gardé dans le journal).
 */
export async function handleGiftAction(db: Db, adminId: string, body: Record<string, unknown>): Promise<GiftResult> {
  const action = body.action
  if (action !== 'grant' && action !== 'revoke') return { status: 400, body: { error: 'Action inconnue' } }

  const note = typeof body.note === 'string' ? body.note.trim() : ''
  if (note.length > NOTE_MAX) return { status: 400, body: { error: `Note trop longue (${NOTE_MAX} caractères au plus).` } }

  // Le compte : par identifiant (fiche du compte) ou par e-mail (recherche).
  let account: { id: string; email: string } | null = null
  if (typeof body.user_id === 'string' && body.user_id) {
    const email = await emailOf(db, body.user_id)
    account = email ? { id: body.user_id, email } : null
    if (!account) return { status: 404, body: { error: 'Compte introuvable. Aucun compte n\'a été créé.' } }
  } else if (typeof body.email === 'string' && body.email.trim()) {
    account = await findAccountByEmail(db, body.email)
    if (!account) return grantMessage('UNKNOWN', body.email.trim())
  } else {
    return { status: 400, body: { error: 'Adresse e-mail manquante' } }
  }

  if (action === 'grant') {
    const { data, error } = await db.rpc('admin_grant_lifetime_premium', { p_user_id: account.id, p_admin_id: adminId, p_note: note || null })
    if (error) return { status: 500, body: { error: error.message } }
    const result = grantMessage(String(data), account.email)
    if (data === 'OK') await log(db, account.id, 'admin.premium_gift', { by: adminId, note: note || null })
    return result
  }

  const { data, error } = await db.rpc('admin_revoke_lifetime_premium', { p_user_id: account.id, p_admin_id: adminId })
  if (error) return { status: 500, body: { error: error.message } }
  const result = revokeMessage(String(data), account.email)
  if (result.status === 200) await log(db, account.id, 'admin.premium_gift_revoked', { by: adminId, plan: data })
  return result
}

// Journal d'activité : une erreur ici ne fait jamais échouer l'action, la
// trace principale est dans premium_gifts.
async function log(db: Db, userId: string, action: string, payload: Record<string, unknown>) {
  const { error } = await db.from('activity_log').insert({ user_id: userId, action, payload })
  if (error) console.warn('[premium-gifts] activity_log', error.message)
}
