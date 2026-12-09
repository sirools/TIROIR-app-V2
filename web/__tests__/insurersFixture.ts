// Jeu d'essai des tests de l'API assureurs : un InsurerStore en mémoire
// qui reproduit le périmètre appliqué en SQL par public.insurer_shared_objects
// (collections partagées, objets sans collection en option, ni vendus ni
// donnés). Pas un fichier de test : importé par insurers*.test.ts.
import { generateApiKey } from '../lib/insurersAuth'
import {
  handleInsurerApi, type ApiDeps, type ApiRequest, type ClaimRecord, type Consent, type DocumentRow, type ImageRow,
  type Insurer, type InsurerStore, type KeyRecord, type LogEntry, type ObjectRow,
} from '../lib/insurersApi'

let seq = 0
export const uuid = () => {
  seq += 1
  return `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`
}

export const NOW = new Date('2026-12-09T10:00:30Z')

export function makeWorld() {
  const insurers: Record<'a' | 'b' | 'test', Insurer> = {
    a: { id: uuid(), name: 'Assureur A', status: 'active', is_test: false },
    b: { id: uuid(), name: 'Assureur B', status: 'active', is_test: false },
    test: { id: uuid(), name: 'Assureur de démonstration', status: 'active', is_test: true },
  }
  const keys: KeyRecord[] = []
  const plain: Record<string, string> = {}
  function addKey(name: keyof typeof insurers, opts: { limit?: number; mode?: 'live' | 'test' } = {}) {
    const ins = insurers[name]
    const g = generateApiKey(opts.mode ?? (ins.is_test ? 'test' : 'live'))
    const rec: KeyRecord = {
      id: uuid(), insurer_id: ins.id, key_hash: g.hash, rate_limit_per_minute: opts.limit ?? 60,
      revoked_at: null, last_used_at: null, insurer: ins,
    }
    keys.push(rec)
    plain[rec.id] = g.key
    return { key: g.key, record: rec }
  }

  const user = uuid()
  const demoUser = uuid()
  const otherUser = uuid()
  const c1 = { id: uuid(), name: 'Atelier', user_id: user }
  const c2 = { id: uuid(), name: 'Salon', user_id: user }
  const cDemo = { id: uuid(), name: 'Machines', user_id: demoUser }
  const cOther = { id: uuid(), name: 'Autre', user_id: otherUser }
  const collections = [c1, c2, cDemo, cOther]

  let t = 0
  const obj = (userId: string, collection: string | null, title: string, extra: Partial<ObjectRow> = {}): ObjectRow & { user_id: string } => {
    t += 1
    return {
      id: uuid(), user_id: userId, collection_id: collection, title, status: 'owned', quantity: 1,
      attributes: { category: 'Outillage', condition: 'Bon état' }, market_value: 100, user_value: null,
      value_currency: '€', value_estimated_at: '2026-01-01T00:00:00Z', purchase_price: null, purchase_currency: null,
      purchase_date: null, created_at: `2026-01-${String(t).padStart(2, '0')}T08:00:00Z`, ...extra,
    }
  }
  const objects = {
    scie: obj(user, c1.id, 'Scie sur table', { market_value: '1200.50', purchase_price: 2000, purchase_currency: '€', purchase_date: '2015-03-12' }),
    rabot: obj(user, c1.id, 'Raboteuse', { user_value: 900, market_value: 700, quantity: 2 }),
    vendu: obj(user, c1.id, 'Perceuse vendue', { status: 'sold' }),
    donne: obj(user, c1.id, 'Ponceuse donnée', { status: 'given' }),
    prete: obj(user, c1.id, 'Serre-joints prêtés', { status: 'loaned', value_currency: 'USD', market_value: 50 }),
    canape: obj(user, c2.id, 'Canapé'),
    sansCollection: obj(user, null, 'Lampe'),
    demo: obj(demoUser, cDemo.id, 'Toupie'),
    autre: obj(otherUser, cOther.id, 'Vélo'),
  }
  const objectList = Object.values(objects)
  const images: ImageRow[] = [
    { object_id: objects.scie.id, storage_path: `${user}/scie-2.jpg`, is_cover: false, position: 1, mime_type: 'image/jpeg' },
    { object_id: objects.scie.id, storage_path: `${user}/scie-1.jpg`, is_cover: true, position: 0, mime_type: 'image/jpeg' },
  ]
  const documents: DocumentRow[] = [
    { object_id: objects.scie.id, storage_path: `${user}/facture.pdf`, file_name: 'facture.pdf', doc_type: 'facture', position: 0 },
  ]

  const consents: Consent[] = []
  const links: { consent_id: string; collection_id: string }[] = []
  function grant(insurer: keyof typeof insurers, userId: string, cols: string[], opts: Partial<Consent> = {}) {
    const c: Consent = {
      id: uuid(), user_id: userId, insurer_id: insurers[insurer].id, policy_ref: 'POL-1', display_name: 'Camille Martin',
      share_purchase_prices: false, include_unfiled: false, status: 'active',
      granted_at: `2026-11-${String(consents.length + 1).padStart(2, '0')}T09:00:00Z`, revoked_at: null, ...opts,
    }
    consents.push(c)
    for (const id of cols) links.push({ consent_id: c.id, collection_id: id })
    return c
  }
  const revoke = (c: Consent) => { c.status = 'revoked'; c.revoked_at = NOW.toISOString() }
  const unshare = (c: Consent, collectionId: string) => {
    const i = links.findIndex(l => l.consent_id === c.id && l.collection_id === collectionId)
    if (i >= 0) links.splice(i, 1)
  }

  const claims: (ClaimRecord & { idempotency_key: string | null })[] = []
  const log: LogEntry[] = []
  const windows = new Map<string, number>()
  const demoUsers = new Set([demoUser])

  const scoped = (consent: Consent, collectionIds: string[]) => objectList.filter(o =>
    o.user_id === consent.user_id
    && !['sold', 'given'].includes(o.status)
    && ((o.collection_id && collectionIds.includes(o.collection_id)) || (o.collection_id === null && consent.include_unfiled)))
  const sortKey = (o: ObjectRow) => `${o.created_at}|${o.id}`

  const store: InsurerStore = {
    async findKey(prefix) {
      return keys.find(k => plain[k.id].split('_')[2] === prefix) ?? null
    },
    async touchKey(id) { const k = keys.find(x => x.id === id); if (k) k.last_used_at = NOW.toISOString() },
    async rateHit(id, max) {
      const n = (windows.get(id) ?? 0) + 1
      windows.set(id, n)
      return n <= max
    },
    async demoUsers(ids) { return new Set(ids.filter(id => demoUsers.has(id))) },
    async listActiveConsents(insurerId, after, limit) {
      return consents
        .filter(c => c.insurer_id === insurerId && c.status === 'active')
        .sort((a, b) => `${a.granted_at}|${a.id}`.localeCompare(`${b.granted_at}|${b.id}`))
        .filter(c => !after || `${c.granted_at}|${c.id}` > `${after.created_at}|${after.id}`)
        .slice(0, limit)
    },
    async getConsent(id) { return consents.find(c => c.id === id) ?? null },
    async consentCollections(ids) {
      const out = new Map<string, { id: string; name: string }[]>()
      for (const l of links.filter(x => ids.includes(x.consent_id))) {
        const col = collections.find(c => c.id === l.collection_id)!
        out.set(l.consent_id, [...(out.get(l.consent_id) ?? []), { id: col.id, name: col.name }])
      }
      return out
    },
    async countSharedObjects(consent, collectionIds) { return scoped(consent, collectionIds).length },
    async sharedObjects(consent, collectionIds, opts) {
      let rows = scoped(consent, collectionIds).sort((a, b) => sortKey(a).localeCompare(sortKey(b)))
      if (opts.onlyIds) rows = rows.filter(o => opts.onlyIds!.includes(o.id))
      if (opts.collectionId) rows = rows.filter(o => o.collection_id === opts.collectionId)
      if (opts.after) rows = rows.filter(o => sortKey(o) > `${opts.after!.created_at}|${opts.after!.id}`)
      return rows.slice(0, Math.min(opts.limit ?? 100, 1000)).map(({ user_id: _u, ...o }) => o)
    },
    async images(ids) { return images.filter(i => ids.includes(i.object_id)) },
    async documents(ids) { return documents.filter(d => ids.includes(d.object_id)) },
    async signUrls(bucket, paths) { return new Map(paths.map(p => [p, `https://signed.example/${bucket}/${p}?token=x`])) },
    async findClaimByIdempotency(insurerId, key) {
      return claims.find(c => c.insurer_id === insurerId && c.idempotency_key === key) ?? null
    },
    async createClaim(claim) {
      const { created_by_key_id: _k, ...rest } = claim
      const rec = { ...rest, id: uuid(), created_at: NOW.toISOString(), items: claim.items.map(i => ({ ...i, snapshot: structuredClone(i.snapshot) })) }
      claims.push(rec)
      return rec
    },
    async getClaim(id) { return claims.find(c => c.id === id) ?? null },
    async log(entries) { log.push(...entries) },
  }

  const deps: ApiDeps = {
    store,
    now: () => NOW,
    ipSalt: 'sel',
    renderPdf: async () => Buffer.from('%PDF-1.3 test'),
  }

  function call(key: string | null, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const [p, qs] = path.split('?')
    const req: ApiRequest = {
      method,
      path: p.split('/').filter(Boolean),
      headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), ...headers },
      query: Object.fromEntries(new URLSearchParams(qs ?? '')),
      body,
      ip: '203.0.113.7',
    }
    return handleInsurerApi(req, deps)
  }

  return {
    insurers, keys, addKey, user, demoUser, otherUser, c1, c2, cDemo, cOther, objects, consents, links,
    grant, revoke, unshare, claims, log, store, deps, call, windows,
  }
}

/** Corps JSON d'une réponse (les tests ne lisent pas de PDF). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const body = (r: { json?: unknown } | object): any => ('json' in r ? r.json : null)
