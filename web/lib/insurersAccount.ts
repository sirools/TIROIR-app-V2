// Partage avec un assureur, côté assuré (/mon-compte/assureurs) : lire,
// donner, modifier et retirer un consentement. Les routes vérifient la
// session (getUser), puis écrivent ici avec la clé service : une seule
// logique, testée, plutôt que des policies d'écriture dispersées.
import type { SupabaseClient } from '@supabase/supabase-js'
import { isUuid, type Consent, type LogAction, type LossType } from './insurersApi'

/**
 * Version du texte de consentement affiché à l'assuré (assureursCompte.form
 * dans design/i18n/site). À changer quand ce texte change : elle est
 * enregistrée avec chaque consentement, comme preuve de ce qui a été accepté.
 */
export const CONSENT_TEXT_VERSION = '2026-12-09'

export type ConsentInput = {
  insurer_id: string | null
  display_name: string
  policy_ref: string | null
  collection_ids: string[]
  include_unfiled: boolean
  share_purchase_prices: boolean
  accepted: boolean
}

export type ConsentError = 'assureurRequis' | 'nomRequis' | 'collectionsRequises' | 'accordRequis'

/** Corps d'une création ou d'une modification. `creating` : l'assureur est requis. */
export function parseConsentInput(body: unknown, creating: boolean): { ok: true; input: ConsentInput } | { ok: false; error: ConsentError } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  const insurerId = isUuid(b.insurer_id) ? b.insurer_id : null
  if (creating && !insurerId) return { ok: false, error: 'assureurRequis' }
  const name = typeof b.display_name === 'string' ? b.display_name.trim().slice(0, 120) : ''
  if (!name) return { ok: false, error: 'nomRequis' }
  const ref = typeof b.policy_ref === 'string' ? b.policy_ref.trim().slice(0, 80) : ''
  const ids = Array.isArray(b.collection_ids) ? Array.from(new Set(b.collection_ids.filter(isUuid).map(s => s.toLowerCase()))) : []
  const unfiled = b.include_unfiled === true
  if (!ids.length && !unfiled) return { ok: false, error: 'collectionsRequises' }
  return {
    ok: true,
    input: {
      insurer_id: insurerId,
      display_name: name,
      policy_ref: ref || null,
      collection_ids: ids.slice(0, 500),
      include_unfiled: unfiled,
      share_purchase_prices: b.share_purchase_prices === true,
      accepted: b.accepted === true,
    },
  }
}

/**
 * Faut-il un nouvel accord ? Toujours à la création ; à la modification,
 * dès que le partage s'élargit (collection ajoutée, objets sans collection
 * ou prix d'achat ajoutés).
 */
export function widens(before: { collection_ids: string[]; include_unfiled: boolean; share_purchase_prices: boolean } | null, after: ConsentInput): boolean {
  if (!before) return true
  return after.collection_ids.some(id => !before.collection_ids.includes(id))
    || (after.include_unfiled && !before.include_unfiled)
    || (after.share_purchase_prices && !before.share_purchase_prices)
}

// ── Lecture ───────────────────────────────────────────────────────

export type AccountLog = {
  id: string; created_at: string; action: LogAction; object_count: number | null; status_code: number
}
export type AccountClaim = { id: string; loss_type: LossType; loss_date: string; created_at: string; object_count: number }
export type AccountConsent = Pick<Consent, 'id' | 'insurer_id' | 'policy_ref' | 'display_name' | 'include_unfiled' | 'share_purchase_prices' | 'granted_at'> & {
  insurer_name: string
  collection_ids: string[]
  log: AccountLog[]
  claims: AccountClaim[]
}
export type AccountView = {
  partners: { id: string; name: string }[]
  collections: { id: string; name: string }[]
  hasUnfiled: boolean
  consents: AccountConsent[]
  defaultName: string
}

export const LOG_PAGE = 20

async function isDemo(db: SupabaseClient, userId: string): Promise<boolean> {
  const { data } = await db.from('profiles').select('is_demo').eq('id', userId).maybeSingle()
  return !!data?.is_demo
}

/** Assureurs proposés : les partenaires actifs ; ceux de test seulement pour un compte de démo. */
async function partnersFor(db: SupabaseClient, userId: string) {
  const demo = await isDemo(db, userId)
  let q = db.from('insurers').select('id, name').eq('status', 'active').order('name')
  if (!demo) q = q.eq('is_test', false)
  const { data, error } = await q
  if (error) throw error
  return (data ?? []) as { id: string; name: string }[]
}

export async function logPage(db: SupabaseClient, userId: string, consentId: string, before: string | null): Promise<AccountLog[]> {
  let q = db.from('insurer_access_log').select('id, created_at, action, object_count, status_code')
    .eq('user_id', userId).eq('consent_id', consentId).order('created_at', { ascending: false }).limit(LOG_PAGE)
  if (before) q = q.lt('created_at', before)
  const { data, error } = await q
  if (error) throw error
  return (data ?? []) as AccountLog[]
}

export async function accountView(db: SupabaseClient, userId: string): Promise<AccountView> {
  const [partners, collectionsRes, unfiledRes, consentsRes, profileRes] = await Promise.all([
    partnersFor(db, userId),
    db.from('collections').select('id, name').eq('user_id', userId).order('name'),
    db.from('objects').select('id', { count: 'exact', head: true }).eq('user_id', userId).is('collection_id', null),
    db.from('insurer_consents').select('id, insurer_id, policy_ref, display_name, include_unfiled, share_purchase_prices, granted_at, insurer:insurers(name)')
      .eq('user_id', userId).eq('status', 'active').order('granted_at'),
    db.from('profiles').select('display_name').eq('id', userId).maybeSingle(),
  ])
  if (collectionsRes.error) throw collectionsRes.error
  if (consentsRes.error) throw consentsRes.error
  const rows = (consentsRes.data ?? []) as unknown as (Omit<AccountConsent, 'insurer_name' | 'collection_ids' | 'log' | 'claims'> & { insurer: { name: string } | null })[]
  const ids = rows.map(r => r.id)

  const [links, claims] = await Promise.all([
    ids.length ? db.from('insurer_consent_collections').select('consent_id, collection_id').in('consent_id', ids) : Promise.resolve({ data: [], error: null }),
    ids.length
      ? db.from('insurer_claims').select('id, consent_id, loss_type, loss_date, created_at, items:insurer_claim_items(count)')
        .eq('user_id', userId).in('consent_id', ids).order('created_at', { ascending: false })
      : Promise.resolve({ data: [], error: null }),
  ])
  if (links.error) throw links.error
  if (claims.error) throw claims.error

  const consents: AccountConsent[] = await Promise.all(rows.map(async ({ insurer, ...r }) => ({
    ...r,
    insurer_name: insurer?.name ?? '',
    collection_ids: ((links.data ?? []) as { consent_id: string; collection_id: string }[])
      .filter(l => l.consent_id === r.id).map(l => l.collection_id),
    log: await logPage(db, userId, r.id, null),
    claims: ((claims.data ?? []) as unknown as { id: string; consent_id: string; loss_type: LossType; loss_date: string; created_at: string; items: { count: number }[] }[])
      .filter(c => c.consent_id === r.id)
      .map(c => ({ id: c.id, loss_type: c.loss_type, loss_date: c.loss_date, created_at: c.created_at, object_count: c.items?.[0]?.count ?? 0 })),
  })))

  return {
    partners,
    collections: (collectionsRes.data ?? []) as { id: string; name: string }[],
    hasUnfiled: (unfiledRes.count ?? 0) > 0,
    consents,
    defaultName: (profileRes.data?.display_name as string | undefined)?.trim() || '',
  }
}

// ── Écritures ─────────────────────────────────────────────────────

export type WriteResult = { ok: true; id: string } | { ok: false; status: number; error: ConsentError | 'dejaPartage' | 'introuvable' | 'generique' }

async function ownedCollections(db: SupabaseClient, userId: string, ids: string[]): Promise<boolean> {
  if (!ids.length) return true
  const { data, error } = await db.from('collections').select('id').eq('user_id', userId).in('id', ids)
  if (error) throw error
  return (data ?? []).length === ids.length
}

export async function createConsent(db: SupabaseClient, userId: string, input: ConsentInput): Promise<WriteResult> {
  if (!input.accepted) return { ok: false, status: 400, error: 'accordRequis' }
  const partners = await partnersFor(db, userId)
  if (!partners.some(p => p.id === input.insurer_id)) return { ok: false, status: 400, error: 'assureurRequis' }
  if (!(await ownedCollections(db, userId, input.collection_ids))) return { ok: false, status: 400, error: 'collectionsRequises' }

  const { data, error } = await db.from('insurer_consents').insert({
    user_id: userId,
    insurer_id: input.insurer_id,
    display_name: input.display_name,
    policy_ref: input.policy_ref,
    include_unfiled: input.include_unfiled,
    share_purchase_prices: input.share_purchase_prices,
    consent_text_version: CONSENT_TEXT_VERSION,
  }).select('id').single()
  if (error?.code === '23505') return { ok: false, status: 409, error: 'dejaPartage' }
  if (error || !data) throw error
  if (input.collection_ids.length) {
    const { error: linkError } = await db.from('insurer_consent_collections')
      .insert(input.collection_ids.map(collection_id => ({ consent_id: data.id, collection_id, user_id: userId })))
    if (linkError) {
      // Pas de consentement à moitié écrit.
      await db.from('insurer_consents').delete().eq('id', data.id)
      throw linkError
    }
  }
  return { ok: true, id: data.id }
}

async function activeConsent(db: SupabaseClient, userId: string, consentId: string) {
  if (!isUuid(consentId)) return null
  const { data } = await db.from('insurer_consents')
    .select('id, insurer_id, include_unfiled, share_purchase_prices, insurer:insurers(name)')
    .eq('id', consentId).eq('user_id', userId).eq('status', 'active').maybeSingle()
  return data as unknown as { id: string; insurer_id: string; include_unfiled: boolean; share_purchase_prices: boolean; insurer: { name: string } | null } | null
}

export async function updateConsent(db: SupabaseClient, userId: string, consentId: string, input: ConsentInput): Promise<WriteResult> {
  const current = await activeConsent(db, userId, consentId)
  if (!current) return { ok: false, status: 404, error: 'introuvable' }
  const { data: links, error: linksError } = await db.from('insurer_consent_collections').select('collection_id').eq('consent_id', consentId)
  if (linksError) throw linksError
  const before = {
    collection_ids: (links ?? []).map(l => l.collection_id as string),
    include_unfiled: current.include_unfiled,
    share_purchase_prices: current.share_purchase_prices,
  }
  if (widens(before, input) && !input.accepted) return { ok: false, status: 400, error: 'accordRequis' }
  if (!(await ownedCollections(db, userId, input.collection_ids))) return { ok: false, status: 400, error: 'collectionsRequises' }

  const { error } = await db.from('insurer_consents').update({
    display_name: input.display_name,
    policy_ref: input.policy_ref,
    include_unfiled: input.include_unfiled,
    share_purchase_prices: input.share_purchase_prices,
  }).eq('id', consentId).eq('user_id', userId).eq('status', 'active')
  if (error) throw error

  // Retraits d'abord : un retrait prend effet tout de suite, même si l'ajout échoue.
  const removed = before.collection_ids.filter(id => !input.collection_ids.includes(id))
  const added = input.collection_ids.filter(id => !before.collection_ids.includes(id))
  if (removed.length) {
    const { error: delError } = await db.from('insurer_consent_collections').delete().eq('consent_id', consentId).in('collection_id', removed)
    if (delError) throw delError
  }
  if (added.length) {
    const { error: addError } = await db.from('insurer_consent_collections')
      .insert(added.map(collection_id => ({ consent_id: consentId, collection_id, user_id: userId })))
    if (addError) throw addError
  }
  return { ok: true, id: consentId }
}

/** Coupe l'accès, avec effet immédiat. Renvoie le nom de l'assureur, ou null. */
export async function revokeConsent(db: SupabaseClient, userId: string, consentId: string): Promise<string | null> {
  const current = await activeConsent(db, userId, consentId)
  if (!current) return null
  const { error } = await db.from('insurer_consents')
    .update({ status: 'revoked', revoked_at: new Date().toISOString() })
    .eq('id', consentId).eq('user_id', userId).eq('status', 'active')
  if (error) throw error
  return current.insurer?.name ?? ''
}
