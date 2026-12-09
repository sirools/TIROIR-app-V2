// Accès aux données de l'API assureurs, avec la clé service (côté serveur
// seulement). Implémente InsurerStore (lib/insurersApi.ts). Le périmètre
// d'un partage est appliqué en SQL : public.insurer_shared_objects
// (migration 20261209210000_insurers_api.sql).
import type { SupabaseClient } from '@supabase/supabase-js'
import type {
  ClaimRecord, Consent, Cursor, DocumentRow, ImageRow, InsurerStore, ItemSnapshot, KeyRecord, LogEntry,
  NewClaim, ObjectRow, SharedCollection,
} from './insurersApi'

const CONSENT_COLUMNS =
  'id, user_id, insurer_id, policy_ref, display_name, share_purchase_prices, include_unfiled, status, granted_at, revoked_at'

const CLAIM_COLUMNS = 'id, consent_id, insurer_id, user_id, loss_date, loss_type, loss_note, insurer_ref, created_at'

function fail(what: string, error: { message: string } | null): never {
  throw new Error(`[insurers] ${what} : ${error?.message ?? 'erreur inconnue'}`)
}

type ClaimRow = Omit<ClaimRecord, 'items'>
type ItemRow = { claim_id: string; position: number; object_id: string | null; snapshot: ItemSnapshot }

export function supabaseInsurerStore(db: SupabaseClient): InsurerStore {
  async function itemsOf(claimIds: string[]): Promise<Map<string, ItemRow[]>> {
    const out = new Map<string, ItemRow[]>()
    if (!claimIds.length) return out
    const { data, error } = await db.from('insurer_claim_items')
      .select('claim_id, position, object_id, snapshot').in('claim_id', claimIds).order('position')
    if (error) fail('lignes du rapport', error)
    for (const row of (data ?? []) as ItemRow[]) out.set(row.claim_id, [...(out.get(row.claim_id) ?? []), row])
    return out
  }
  const withItems = (claim: ClaimRow, items: ItemRow[]): ClaimRecord => ({
    ...claim,
    items: items.map(i => ({ object_id: i.object_id, snapshot: i.snapshot })),
  })

  return {
    async findKey(prefix) {
      const { data, error } = await db.from('insurer_api_keys')
        .select('id, insurer_id, key_hash, rate_limit_per_minute, revoked_at, last_used_at, insurer:insurers(id, name, status, is_test)')
        .eq('prefix', prefix).maybeSingle()
      if (error) fail('clé', error)
      return (data as unknown as KeyRecord | null) ?? null
    },

    async touchKey(keyId) {
      await db.from('insurer_api_keys').update({ last_used_at: new Date().toISOString() }).eq('id', keyId)
    },

    async rateHit(keyId, max) {
      const { data, error } = await db.rpc('insurer_rate_hit', { p_key_id: keyId, p_max: max })
      if (error) fail('limite de requêtes', error)
      return data === true
    },

    async demoUsers(userIds) {
      if (!userIds.length) return new Set()
      const { data, error } = await db.from('profiles').select('id').in('id', userIds).eq('is_demo', true)
      if (error) fail('comptes de démonstration', error)
      return new Set((data ?? []).map(r => r.id as string))
    },

    async listActiveConsents(insurerId, after, limit) {
      let q = db.from('insurer_consents').select(CONSENT_COLUMNS)
        .eq('insurer_id', insurerId).eq('status', 'active')
        .order('granted_at').order('id').limit(limit)
      if (after) q = q.or(`granted_at.gt.${after.created_at},and(granted_at.eq.${after.created_at},id.gt.${after.id})`)
      const { data, error } = await q
      if (error) fail('consentements', error)
      return (data ?? []) as Consent[]
    },

    async getConsent(id) {
      const { data, error } = await db.from('insurer_consents').select(CONSENT_COLUMNS).eq('id', id).maybeSingle()
      if (error) fail('consentement', error)
      return (data as Consent | null) ?? null
    },

    async consentCollections(consentIds) {
      const out = new Map<string, SharedCollection[]>()
      if (!consentIds.length) return out
      const { data, error } = await db.from('insurer_consent_collections')
        .select('consent_id, collection:collections(id, name)').in('consent_id', consentIds)
      if (error) fail('collections partagées', error)
      for (const row of (data ?? []) as unknown as { consent_id: string; collection: SharedCollection | null }[]) {
        if (!row.collection) continue
        out.set(row.consent_id, [...(out.get(row.consent_id) ?? []), { id: row.collection.id, name: row.collection.name }])
      }
      for (const list of Array.from(out.values())) list.sort((a, b) => a.name.localeCompare(b.name, 'fr'))
      return out
    },

    async countSharedObjects(consent, collectionIds) {
      const { data, error } = await db.rpc('insurer_shared_object_count', {
        p_user: consent.user_id, p_collections: collectionIds, p_unfiled: consent.include_unfiled,
      })
      if (error) fail('nombre d’objets', error)
      return Number(data ?? 0)
    },

    async sharedObjects(consent, collectionIds, opts) {
      const after: Cursor | null = opts.after ?? null
      const { data, error } = await db.rpc('insurer_shared_objects', {
        p_user: consent.user_id,
        p_collections: collectionIds,
        p_unfiled: consent.include_unfiled,
        p_after_created: after?.created_at ?? null,
        p_after_id: after?.id ?? null,
        p_limit: opts.limit ?? 100,
        p_only_ids: opts.onlyIds ?? null,
        p_collection: opts.collectionId ?? null,
      })
      if (error) fail('objets partagés', error)
      return (data ?? []) as ObjectRow[]
    },

    async images(objectIds) {
      if (!objectIds.length) return []
      const { data, error } = await db.from('object_images')
        .select('object_id, storage_path, is_cover, position, mime_type').in('object_id', objectIds)
      if (error) fail('photos', error)
      return (data ?? []) as ImageRow[]
    },

    async documents(objectIds) {
      if (!objectIds.length) return []
      const { data, error } = await db.from('object_documents')
        .select('object_id, storage_path, file_name, doc_type, position').in('object_id', objectIds)
      if (error) fail('pièces jointes', error)
      return (data ?? []) as DocumentRow[]
    },

    async signUrls(bucket, paths, seconds) {
      const out = new Map<string, string>()
      for (let i = 0; i < paths.length; i += 500) {
        const { data, error } = await db.storage.from(bucket).createSignedUrls(paths.slice(i, i + 500), seconds)
        if (error) fail(`URL signées ${bucket}`, error)
        for (const s of data ?? []) if (s.path && s.signedUrl) out.set(s.path, s.signedUrl)
      }
      return out
    },

    async findClaimByIdempotency(insurerId, key) {
      const { data, error } = await db.from('insurer_claims').select(CLAIM_COLUMNS)
        .eq('insurer_id', insurerId).eq('idempotency_key', key).maybeSingle()
      if (error) fail('idempotence', error)
      if (!data) return null
      return withItems(data as ClaimRow, (await itemsOf([data.id])).get(data.id) ?? [])
    },

    async createClaim(claim: NewClaim) {
      const { items, ...row } = claim
      const { data, error } = await db.from('insurer_claims').insert(row).select(CLAIM_COLUMNS).single()
      if (error || !data) fail('création du rapport', error)
      const rows = items.map((it, position) => ({
        claim_id: data.id, position, object_id: it.object_id, user_id: claim.user_id, snapshot: it.snapshot,
      }))
      const { error: itemsError } = await db.from('insurer_claim_items').insert(rows)
      if (itemsError) {
        // Pas de rapport à moitié écrit.
        await db.from('insurer_claims').delete().eq('id', data.id)
        fail('lignes du rapport', itemsError)
      }
      return withItems(data as ClaimRow, rows)
    },

    async getClaim(id) {
      const { data, error } = await db.from('insurer_claims').select(CLAIM_COLUMNS).eq('id', id).maybeSingle()
      if (error) fail('rapport', error)
      if (!data) return null
      return withItems(data as ClaimRow, (await itemsOf([id])).get(id) ?? [])
    },

    async log(entries: LogEntry[]) {
      if (!entries.length) return
      const { error } = await db.from('insurer_access_log').insert(entries)
      // Le journal est une promesse faite à l'assuré : une écriture
      // impossible fait échouer la requête plutôt que de servir sans trace.
      if (error) fail('journal', error)
    },
  }
}

/**
 * URL d'une photo réduite pour le PDF (transformation d'image Supabase,
 * format d'origine : pdfkit ne lit que JPEG et PNG), ou null.
 */
export async function pdfPhotoUrl(db: SupabaseClient, path: string): Promise<string | null> {
  const { data } = await db.storage.from('object-images')
    .createSignedUrl(path, 300, { transform: { width: 360, height: 360, resize: 'contain', quality: 70, format: 'origin' } })
  return data?.signedUrl ?? null
}
