// API assureurs, version 1 — la logique (docs/PLAN-API-ASSUREURS.md).
//
// Sans dépendance à Next ni à Supabase : les routes de
// web/pages/api/insurers/v1 passent la requête et un « store »
// (lib/insurersStore.ts, Supabase en clé service) ; les tests passent un
// store en mémoire. Chaque requête relit la clé et le consentement : pas
// de cache, la révocation agit à la requête suivante.
import { bearerKey, hashIp, keyMatches, parseApiKey } from './insurersAuth'

// ── Types ─────────────────────────────────────────────────────────

export type Insurer = { id: string; name: string; status: 'active' | 'suspended'; is_test: boolean }

export type KeyRecord = {
  id: string
  insurer_id: string
  key_hash: string
  rate_limit_per_minute: number
  revoked_at: string | null
  last_used_at: string | null
  insurer: Insurer
}

export type Consent = {
  id: string
  user_id: string
  insurer_id: string
  policy_ref: string | null
  display_name: string
  share_purchase_prices: boolean
  include_unfiled: boolean
  status: 'active' | 'revoked'
  granted_at: string
  revoked_at: string | null
}

export type SharedCollection = { id: string; name: string }

export type ObjectRow = {
  id: string
  collection_id: string | null
  title: string
  status: string
  quantity: number | null
  attributes: Record<string, unknown> | null
  market_value: number | string | null
  user_value: number | string | null
  value_currency: string | null
  value_estimated_at: string | null
  purchase_price: number | string | null
  purchase_currency: string | null
  purchase_date: string | null
  created_at: string
}

export type ImageRow = { object_id: string; storage_path: string; is_cover: boolean; position: number; mime_type: string }
export type DocumentRow = { object_id: string; storage_path: string; file_name: string; doc_type: string; position: number }

export type Cursor = { created_at: string; id: string }

/** Copie figée d'un objet dans un rapport de sinistre. */
export type ItemSnapshot = {
  name: string
  category: string | null
  condition: string | null
  status: string
  quantity: number
  estimated_value: EstimatedValue | null
  purchase: Purchase | null
  recorded_at: string
  collection: SharedCollection | null
  photos: { path: string; is_cover: boolean; mime_type: string }[]
  attachments: { path: string; name: string; type: string }[]
}

export type ClaimRecord = {
  id: string
  consent_id: string
  insurer_id: string
  user_id: string
  loss_date: string
  loss_type: LossType
  loss_note: string | null
  insurer_ref: string | null
  created_at: string
  items: { object_id: string | null; snapshot: ItemSnapshot }[]
}

export type NewClaim = Omit<ClaimRecord, 'id' | 'created_at' | 'items'> & {
  idempotency_key: string | null
  created_by_key_id: string
  items: { object_id: string; snapshot: ItemSnapshot }[]
}

export type LogAction = 'list_policyholders' | 'read_inventory' | 'create_claim' | 'read_claim' | 'read_claim_pdf'

export type LogEntry = {
  insurer_id: string
  key_id: string
  consent_id: string | null
  user_id: string | null
  action: LogAction
  resource_id: string | null
  object_count: number | null
  status_code: number
  ip_hash: string | null
}

/** Accès aux données ; implémenté par lib/insurersStore.ts (Supabase) et par les tests. */
export interface InsurerStore {
  findKey(prefix: string): Promise<KeyRecord | null>
  touchKey(keyId: string): Promise<void>
  rateHit(keyId: string, max: number): Promise<boolean>
  demoUsers(userIds: string[]): Promise<Set<string>>
  listActiveConsents(insurerId: string, after: Cursor | null, limit: number): Promise<Consent[]>
  getConsent(id: string): Promise<Consent | null>
  consentCollections(consentIds: string[]): Promise<Map<string, SharedCollection[]>>
  countSharedObjects(consent: Consent, collectionIds: string[]): Promise<number>
  /** Objets du partage, périmètre appliqué en SQL (insurer_shared_objects). */
  sharedObjects(consent: Consent, collectionIds: string[], opts: {
    after?: Cursor | null; limit?: number; onlyIds?: string[]; collectionId?: string | null
  }): Promise<ObjectRow[]>
  images(objectIds: string[]): Promise<ImageRow[]>
  documents(objectIds: string[]): Promise<DocumentRow[]>
  /** URL signées (bucket object-images ou object-documents), par chemin. */
  signUrls(bucket: 'object-images' | 'object-documents', paths: string[], seconds: number): Promise<Map<string, string>>
  findClaimByIdempotency(insurerId: string, key: string): Promise<ClaimRecord | null>
  createClaim(claim: NewClaim): Promise<ClaimRecord>
  getClaim(id: string): Promise<ClaimRecord | null>
  log(entries: LogEntry[]): Promise<void>
}

export type ApiRequest = {
  method: string
  /** Segments après /api/insurers/v1, ex. ['policyholders', '<id>', 'inventory']. */
  path: string[]
  headers: Record<string, string | string[] | undefined>
  query: Record<string, string | string[] | undefined>
  body: unknown
  ip: string | null
}

export type ApiResponse =
  | { status: number; json: unknown; headers?: Record<string, string> }
  | { status: number; pdf: Buffer; filename: string; headers?: Record<string, string> }

export type PdfContext = { insurerName: string; policyholderName: string; policyRef: string | null }

export type ApiDeps = {
  store: InsurerStore
  now?: () => Date
  ipSalt?: string
  /** Produit le PDF d'un rapport (lib/insurersPdf.ts). */
  renderPdf?: (claim: ClaimRecord, json: ClaimJson, ctx: PdfContext) => Promise<Buffer>
  /** Prévient l'assuré qu'un rapport a été créé (e-mail). Ne bloque jamais la réponse. */
  notifyClaim?: (consent: Consent, insurer: Insurer, claim: ClaimRecord) => Promise<void>
}

// ── Constantes ────────────────────────────────────────────────────

export const API_PREFIX = '/api/insurers/v1'
export const SIGNED_URL_SECONDS = 15 * 60
export const MAX_PAGE = 100
export const DEFAULT_PAGE = 50
export const MAX_CLAIM_OBJECTS = 500
export const LOSS_TYPES = ['fire', 'water', 'theft', 'other'] as const
export type LossType = (typeof LOSS_TYPES)[number]
export const DISCLAIMER = 'Les valeurs estimées sont un ordre de grandeur, pas une expertise.'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v)

// ── Réponses d'erreur ─────────────────────────────────────────────

export type ErrorCode =
  | 'invalid_request' | 'invalid_api_key' | 'consent_revoked' | 'not_found'
  | 'objects_out_of_scope' | 'rate_limited' | 'method_not_allowed'

const MESSAGES: Record<ErrorCode, string> = {
  invalid_request: 'The request is invalid.',
  invalid_api_key: 'Missing or invalid API key.',
  consent_revoked: 'The policyholder has revoked access for this insurer.',
  not_found: 'Not found.',
  objects_out_of_scope: 'Some objects are not shared with this insurer.',
  rate_limited: 'Too many requests.',
  method_not_allowed: 'Method not allowed.',
}

export function apiError(status: number, code: ErrorCode, extra: Record<string, unknown> = {}, headers?: Record<string, string>): ApiResponse {
  return { status, json: { error: { code, message: MESSAGES[code], ...extra } }, headers }
}

// ── Valeurs ───────────────────────────────────────────────────────

const num = (v: number | string | null | undefined): number | null => {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

/** Code ISO d'une devise (les objets gardent souvent le symbole « € »). */
export function currencyCode(raw: string | null | undefined): string {
  const c = (raw ?? '').trim()
  if (!c || c === '€' || c.toUpperCase() === 'EUR') return 'EUR'
  if (c === '$' || c.toUpperCase() === 'USD') return 'USD'
  if (c === '£' || c.toUpperCase() === 'GBP') return 'GBP'
  if (c === 'CHF' || c === 'Fr.') return 'CHF'
  return /^[A-Za-z]{3}$/.test(c) ? c.toUpperCase() : c
}

export type EstimatedValue = {
  /** Valeur unitaire retenue : celle du propriétaire, sinon l'estimation de Tiroir. */
  amount: number
  /** amount × quantité. */
  total: number
  currency: string
  source: 'owner' | 'tiroir'
  owner_value: number | null
  tiroir_estimate: number | null
  estimated_at: string | null
}

export type Purchase = { price: number | null; currency: string; date: string | null }

export function estimatedValue(o: ObjectRow): EstimatedValue | null {
  const owner = num(o.user_value)
  const tiroir = num(o.market_value)
  const amount = owner ?? tiroir
  if (amount === null) return null
  const quantity = Math.max(1, o.quantity ?? 1)
  return {
    amount,
    total: Math.round(amount * quantity * 100) / 100,
    currency: currencyCode(o.value_currency),
    source: owner !== null ? 'owner' : 'tiroir',
    owner_value: owner,
    tiroir_estimate: tiroir,
    estimated_at: o.value_estimated_at,
  }
}

const attr = (o: ObjectRow, key: string): string | null => {
  const v = o.attributes?.[key]
  return typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : null
}

/** Copie figée d'un objet (sans URL : les chemins seront signés à la lecture). */
export function snapshotOf(
  o: ObjectRow, consent: Consent, collections: SharedCollection[], images: ImageRow[], docs: DocumentRow[],
): ItemSnapshot {
  const purchasePrice = num(o.purchase_price)
  return {
    name: o.title,
    category: attr(o, 'category'),
    condition: attr(o, 'condition'),
    status: o.status,
    quantity: Math.max(1, o.quantity ?? 1),
    estimated_value: estimatedValue(o),
    purchase: consent.share_purchase_prices && (purchasePrice !== null || o.purchase_date)
      ? { price: purchasePrice, currency: currencyCode(o.purchase_currency), date: o.purchase_date }
      : null,
    recorded_at: o.created_at,
    collection: collections.find(c => c.id === o.collection_id) ?? null,
    photos: images
      .filter(i => i.object_id === o.id)
      .sort((a, b) => Number(b.is_cover) - Number(a.is_cover) || a.position - b.position)
      .map(i => ({ path: i.storage_path, is_cover: i.is_cover, mime_type: i.mime_type })),
    attachments: docs
      .filter(d => d.object_id === o.id)
      .sort((a, b) => a.position - b.position)
      .map(d => ({ path: d.storage_path, name: d.file_name, type: d.doc_type })),
  }
}

/** Total par devise, jamais converti. */
export function totalsByCurrency(items: { snapshot: ItemSnapshot }[]): { amount: number; currency: string }[] {
  const sums = new Map<string, number>()
  for (const { snapshot } of items) {
    const v = snapshot.estimated_value
    if (!v) continue
    sums.set(v.currency, (sums.get(v.currency) ?? 0) + v.total)
  }
  return Array.from(sums, ([currency, amount]) => ({ amount: Math.round(amount * 100) / 100, currency }))
}

// ── Curseurs ──────────────────────────────────────────────────────

export const encodeCursor = (c: Cursor) => Buffer.from(JSON.stringify([c.created_at, c.id])).toString('base64url')

export function decodeCursor(raw: unknown): Cursor | null | 'invalid' {
  if (raw === undefined || raw === null || raw === '') return null
  if (typeof raw !== 'string') return 'invalid'
  try {
    const v = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'))
    if (Array.isArray(v) && typeof v[0] === 'string' && !Number.isNaN(Date.parse(v[0])) && isUuid(v[1])) {
      return { created_at: v[0], id: v[1] }
    }
  } catch { /* curseur illisible */ }
  return 'invalid'
}

function pageLimit(raw: unknown): number | 'invalid' {
  if (raw === undefined || raw === '') return DEFAULT_PAGE
  const n = Number(raw)
  return Number.isInteger(n) && n >= 1 && n <= MAX_PAGE ? n : 'invalid'
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

// ── Authentification ──────────────────────────────────────────────

type Caller = { key: KeyRecord; insurer: Insurer; ipHash: string | null }

async function authenticate(req: ApiRequest, deps: ApiDeps): Promise<Caller | ApiResponse> {
  const raw = bearerKey(req.headers.authorization)
  const parsed = raw ? parseApiKey(raw) : null
  const key = parsed ? await deps.store.findKey(parsed.prefix) : null
  // Une seule réponse pour toutes les erreurs de clé : rien n'indique
  // laquelle (absente, mal formée, inconnue, fausse, révoquée, suspendue).
  if (!raw || !parsed || !key || key.revoked_at || key.insurer.status !== 'active' || !keyMatches(raw, key.key_hash)
    || (parsed.mode === 'test') !== key.insurer.is_test) {
    if (raw) console.warn('[insurers] clé refusée', parsed ? `préfixe ${parsed.prefix}` : 'format invalide')
    return apiError(401, 'invalid_api_key', {}, { 'WWW-Authenticate': 'Bearer' })
  }
  if (!(await deps.store.rateHit(key.id, key.rate_limit_per_minute))) {
    const now = (deps.now ?? (() => new Date()))()
    return apiError(429, 'rate_limited', {}, { 'Retry-After': String(60 - now.getUTCSeconds()) })
  }
  // last_used_at : une écriture par minute au plus.
  const now = (deps.now ?? (() => new Date()))().getTime()
  if (!key.last_used_at || now - Date.parse(key.last_used_at) > 60_000) {
    deps.store.touchKey(key.id).catch(() => undefined)
  }
  return { key, insurer: key.insurer, ipHash: hashIp(req.ip, deps.ipSalt ?? '') }
}

// Une réponse porte `json` ou `pdf` (un consentement a aussi un champ `status`).
const isResponse = (v: unknown): v is ApiResponse => !!v && typeof v === 'object' && ('json' in v || 'pdf' in v)

/**
 * Le consentement visé par une requête, s'il appartient à cet assureur.
 * Hors périmètre → 404 ; révoqué → 403 ; une clé de test ne voit que les
 * comptes de démonstration.
 */
async function resolveConsent(id: string, caller: Caller, deps: ApiDeps): Promise<Consent | ApiResponse> {
  if (!isUuid(id)) return apiError(404, 'not_found')
  const consent = await deps.store.getConsent(id)
  if (!consent || consent.insurer_id !== caller.insurer.id) return apiError(404, 'not_found')
  if (caller.insurer.is_test && !(await deps.store.demoUsers([consent.user_id])).has(consent.user_id)) {
    return apiError(404, 'not_found')
  }
  if (consent.status !== 'active') return apiError(403, 'consent_revoked')
  return consent
}

function logEntry(caller: Caller, action: LogAction, status: number, extra: Partial<LogEntry> = {}): LogEntry {
  return {
    insurer_id: caller.insurer.id,
    key_id: caller.key.id,
    consent_id: null,
    user_id: null,
    action,
    resource_id: null,
    object_count: null,
    status_code: status,
    ip_hash: caller.ipHash,
    ...extra,
  }
}

// ── Routage ───────────────────────────────────────────────────────

export async function handleInsurerApi(req: ApiRequest, deps: ApiDeps): Promise<ApiResponse> {
  const auth = await authenticate(req, deps)
  if (isResponse(auth)) return auth
  const caller = auth
  const p = req.path

  if (p.length === 1 && p[0] === 'policyholders') {
    return req.method === 'GET' ? listPolicyholders(req, caller, deps) : notAllowed('GET')
  }
  if (p.length === 3 && p[0] === 'policyholders' && p[2] === 'inventory') {
    return req.method === 'GET' ? readInventory(req, p[1], caller, deps) : notAllowed('GET')
  }
  if (p.length === 3 && p[0] === 'policyholders' && p[2] === 'claims') {
    return req.method === 'POST' ? createClaim(req, p[1], caller, deps) : notAllowed('POST')
  }
  if (p.length === 2 && p[0] === 'claims') {
    if (req.method !== 'GET') return notAllowed('GET')
    const pdf = p[1].endsWith('.pdf')
    return readClaim(pdf ? p[1].slice(0, -4) : p[1], pdf, caller, deps)
  }
  return apiError(404, 'not_found')
}

const notAllowed = (allow: string) => apiError(405, 'method_not_allowed', {}, { Allow: allow })

// GET /policyholders
async function listPolicyholders(req: ApiRequest, caller: Caller, deps: ApiDeps): Promise<ApiResponse> {
  const limit = pageLimit(one(req.query.limit))
  const after = decodeCursor(one(req.query.cursor))
  if (limit === 'invalid' || after === 'invalid') return apiError(400, 'invalid_request')

  let consents = await deps.store.listActiveConsents(caller.insurer.id, after, limit + 1)
  const hasMore = consents.length > limit
  consents = consents.slice(0, limit)
  const last = consents[consents.length - 1]
  if (caller.insurer.is_test) {
    const demo = await deps.store.demoUsers(consents.map(c => c.user_id))
    consents = consents.filter(c => demo.has(c.user_id))
  }
  const collections = await deps.store.consentCollections(consents.map(c => c.id))
  const data = await Promise.all(consents.map(async c => {
    const shared = collections.get(c.id) ?? []
    return {
      id: c.id,
      display_name: c.display_name,
      policy_ref: c.policy_ref,
      consent_granted_at: c.granted_at,
      shared_collections: shared,
      includes_unfiled_objects: c.include_unfiled,
      shares_purchase_prices: c.share_purchase_prices,
      object_count: await deps.store.countSharedObjects(c, shared.map(s => s.id)),
    }
  }))

  // Une ligne par assuré listé : chacun voit qu'il l'a été.
  await deps.store.log(consents.length
    ? consents.map(c => logEntry(caller, 'list_policyholders', 200, { consent_id: c.id, user_id: c.user_id }))
    : [logEntry(caller, 'list_policyholders', 200, { object_count: 0 })])

  return {
    status: 200,
    json: { data, next_cursor: hasMore && last ? encodeCursor({ created_at: last.granted_at, id: last.id }) : null },
  }
}

/** Objets prêts à servir (URL signées de 15 minutes). */
async function presentObjects(rows: ObjectRow[], consent: Consent, collections: SharedCollection[], deps: ApiDeps) {
  const ids = rows.map(r => r.id)
  const [images, docs] = await Promise.all([deps.store.images(ids), deps.store.documents(ids)])
  const snapshots = rows.map(r => ({ id: r.id, snapshot: snapshotOf(r, consent, collections, images, docs) }))
  const signed = await signSnapshots(snapshots.map(s => s.snapshot), deps)
  return snapshots.map(({ id, snapshot }) => ({ id, ...presentSnapshot(snapshot, signed) }))
}

type Signed = { images: Map<string, string>; docs: Map<string, string>; expiresAt: string }

async function signSnapshots(snapshots: ItemSnapshot[], deps: ApiDeps): Promise<Signed> {
  const imagePaths = Array.from(new Set(snapshots.flatMap(s => s.photos.map(p => p.path))))
  const docPaths = Array.from(new Set(snapshots.flatMap(s => s.attachments.map(a => a.path))))
  const [images, docs] = await Promise.all([
    imagePaths.length ? deps.store.signUrls('object-images', imagePaths, SIGNED_URL_SECONDS) : new Map<string, string>(),
    docPaths.length ? deps.store.signUrls('object-documents', docPaths, SIGNED_URL_SECONDS) : new Map<string, string>(),
  ])
  const now = (deps.now ?? (() => new Date()))()
  return { images, docs, expiresAt: new Date(now.getTime() + SIGNED_URL_SECONDS * 1000).toISOString() }
}

function presentSnapshot(s: ItemSnapshot, signed: Signed) {
  return {
    name: s.name,
    category: s.category,
    condition: s.condition,
    status: s.status,
    quantity: s.quantity,
    estimated_value: s.estimated_value,
    purchase: s.purchase,
    photos: s.photos
      .filter(p => signed.images.has(p.path))
      .map(p => ({ url: signed.images.get(p.path)!, is_cover: p.is_cover, expires_at: signed.expiresAt })),
    attachments: s.attachments
      .filter(a => signed.docs.has(a.path))
      .map(a => ({ name: a.name, type: a.type, url: signed.docs.get(a.path)!, expires_at: signed.expiresAt })),
    collection: s.collection,
    recorded_at: s.recorded_at,
  }
}

// GET /policyholders/{id}/inventory
async function readInventory(req: ApiRequest, id: string, caller: Caller, deps: ApiDeps): Promise<ApiResponse> {
  const consent = await resolveConsent(id, caller, deps)
  if (isResponse(consent)) {
    await logRefusal(id, consent, caller, 'read_inventory', deps)
    return consent
  }
  const limit = pageLimit(one(req.query.limit))
  const after = decodeCursor(one(req.query.cursor))
  const collectionId = one(req.query.collection_id) ?? null
  if (limit === 'invalid' || after === 'invalid' || (collectionId !== null && !isUuid(collectionId))) {
    return apiError(400, 'invalid_request')
  }
  const collections = (await deps.store.consentCollections([consent.id])).get(consent.id) ?? []
  if (collectionId && !collections.some(c => c.id === collectionId)) return apiError(404, 'not_found')

  const rows = await deps.store.sharedObjects(consent, collections.map(c => c.id), { after, limit: limit + 1, collectionId })
  const page = rows.slice(0, limit)
  const data = await presentObjects(page, consent, collections, deps)
  await deps.store.log([logEntry(caller, 'read_inventory', 200, {
    consent_id: consent.id, user_id: consent.user_id, object_count: page.length,
  })])
  const last = page[page.length - 1]
  return {
    status: 200,
    json: {
      data,
      next_cursor: rows.length > limit && last ? encodeCursor({ created_at: last.created_at, id: last.id }) : null,
      disclaimer: DISCLAIMER,
    },
  }
}

/** Un refus (403) sur un consentement de cet assureur reste visible par l'assuré. */
async function logRefusal(id: string, res: ApiResponse, caller: Caller, action: LogAction, deps: ApiDeps) {
  if (res.status !== 403 || !isUuid(id)) return
  const consent = await deps.store.getConsent(id)
  if (consent && consent.insurer_id === caller.insurer.id) {
    await deps.store.log([logEntry(caller, action, 403, { consent_id: consent.id, user_id: consent.user_id })])
  }
}

// POST /policyholders/{id}/claims

export type ClaimInput = {
  loss_date: string
  loss_type: LossType
  object_ids: string[] | null
  collection_id: string | null
  insurer_ref: string | null
  loss_note: string | null
}

/** Vérifie le corps d'un POST /claims. `today` : date du jour (AAAA-MM-JJ). */
export function parseClaimInput(body: unknown, today: string): { ok: true; input: ClaimInput } | { ok: false; details: string[] } {
  const b = (body && typeof body === 'object' && !Array.isArray(body) ? body : {}) as Record<string, unknown>
  const details: string[] = []
  const date = typeof b.loss_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.loss_date)
    && !Number.isNaN(Date.parse(`${b.loss_date}T00:00:00Z`))
    && new Date(`${b.loss_date}T00:00:00Z`).toISOString().slice(0, 10) === b.loss_date
    ? b.loss_date : null
  if (!date) details.push('loss_date must be a date (YYYY-MM-DD)')
  else if (date > today) details.push('loss_date cannot be in the future')
  const type = (LOSS_TYPES as readonly unknown[]).includes(b.loss_type) ? (b.loss_type as LossType) : null
  if (!type) details.push(`loss_type must be one of ${LOSS_TYPES.join(', ')}`)

  const hasIds = b.object_ids !== undefined && b.object_ids !== null
  const hasCollection = b.collection_id !== undefined && b.collection_id !== null
  let objectIds: string[] | null = null
  if (hasIds === hasCollection) details.push('give either object_ids or collection_id')
  if (hasIds) {
    if (!Array.isArray(b.object_ids) || !b.object_ids.every(isUuid)) details.push('object_ids must be a list of ids')
    else {
      objectIds = Array.from(new Set(b.object_ids.map(id => id.toLowerCase())))
      if (objectIds.length < 1 || objectIds.length > MAX_CLAIM_OBJECTS) details.push(`object_ids must hold 1 to ${MAX_CLAIM_OBJECTS} ids`)
    }
  }
  if (hasCollection && !isUuid(b.collection_id)) details.push('collection_id must be an id')

  const text = (k: string, max: number): string | null => {
    const v = b[k]
    if (v === undefined || v === null || v === '') return null
    if (typeof v !== 'string' || v.length > max) { details.push(`${k} must be a string of at most ${max} characters`); return null }
    return v.trim() || null
  }
  const insurerRef = text('insurer_ref', 80)
  const lossNote = text('loss_note', 2000)

  if (details.length || !date || !type) return { ok: false, details }
  return {
    ok: true,
    input: {
      loss_date: date,
      loss_type: type,
      object_ids: objectIds,
      collection_id: hasCollection ? (b.collection_id as string).toLowerCase() : null,
      insurer_ref: insurerRef,
      loss_note: lossNote,
    },
  }
}

async function createClaim(req: ApiRequest, id: string, caller: Caller, deps: ApiDeps): Promise<ApiResponse> {
  const consent = await resolveConsent(id, caller, deps)
  if (isResponse(consent)) {
    await logRefusal(id, consent, caller, 'create_claim', deps)
    return consent
  }
  const now = (deps.now ?? (() => new Date()))()
  const parsed = parseClaimInput(req.body, now.toISOString().slice(0, 10))
  if (!parsed.ok) return apiError(400, 'invalid_request', { details: parsed.details })
  const input = parsed.input

  const idem = one(req.headers['idempotency-key'])?.trim() || null
  if (idem && idem.length > 120) return apiError(400, 'invalid_request', { details: ['Idempotency-Key is too long'] })
  if (idem) {
    const existing = await deps.store.findClaimByIdempotency(caller.insurer.id, idem)
    if (existing) {
      if (existing.consent_id !== consent.id) return apiError(400, 'invalid_request', { details: ['Idempotency-Key already used'] })
      return { status: 200, json: await claimJson(existing, deps) }
    }
  }

  const collections = (await deps.store.consentCollections([consent.id])).get(consent.id) ?? []
  const collectionIds = collections.map(c => c.id)
  let rows: ObjectRow[]
  if (input.collection_id) {
    if (!collectionIds.includes(input.collection_id)) {
      return apiError(422, 'objects_out_of_scope', { collection_id: input.collection_id })
    }
    rows = await deps.store.sharedObjects(consent, collectionIds, { collectionId: input.collection_id, limit: MAX_CLAIM_OBJECTS + 1 })
    if (rows.length === 0) return apiError(400, 'invalid_request', { details: ['the collection holds no shared object'] })
    if (rows.length > MAX_CLAIM_OBJECTS) return apiError(400, 'invalid_request', { details: [`more than ${MAX_CLAIM_OBJECTS} objects`] })
  } else {
    const ids = input.object_ids!
    rows = await deps.store.sharedObjects(consent, collectionIds, { onlyIds: ids, limit: ids.length })
    const found = new Set(rows.map(r => r.id))
    const refused = ids.filter(i => !found.has(i))
    if (refused.length) return apiError(422, 'objects_out_of_scope', { object_ids: refused })
    // Ordre de la demande.
    rows = ids.map(i => rows.find(r => r.id === i)!)
  }

  const objIds = rows.map(r => r.id)
  const [images, docs] = await Promise.all([deps.store.images(objIds), deps.store.documents(objIds)])
  const claim = await deps.store.createClaim({
    consent_id: consent.id,
    insurer_id: caller.insurer.id,
    user_id: consent.user_id,
    loss_date: input.loss_date,
    loss_type: input.loss_type,
    loss_note: input.loss_note,
    insurer_ref: input.insurer_ref,
    idempotency_key: idem,
    created_by_key_id: caller.key.id,
    items: rows.map(r => ({ object_id: r.id, snapshot: snapshotOf(r, consent, collections, images, docs) })),
  })
  await deps.store.log([logEntry(caller, 'create_claim', 201, {
    consent_id: consent.id, user_id: consent.user_id, resource_id: claim.id, object_count: claim.items.length,
  })])
  if (deps.notifyClaim) {
    deps.notifyClaim(consent, caller.insurer, claim).catch(e => console.error('[insurers] e-mail de rapport', e))
  }
  return { status: 201, json: await claimJson(claim, deps), headers: { Location: `${API_PREFIX}/claims/${claim.id}` } }
}

export type ClaimJson = Awaited<ReturnType<typeof claimJson>>

export async function claimJson(claim: ClaimRecord, deps: Pick<ApiDeps, 'store' | 'now'>) {
  const signed = await signSnapshots(claim.items.map(i => i.snapshot), deps as ApiDeps)
  return {
    id: claim.id,
    policyholder_id: claim.consent_id,
    insurer_ref: claim.insurer_ref,
    loss_date: claim.loss_date,
    loss_type: claim.loss_type,
    loss_note: claim.loss_note,
    created_at: claim.created_at,
    items: claim.items.map(i => ({ object_id: i.object_id, ...presentSnapshot(i.snapshot, signed) })),
    total_estimated_value: totalsByCurrency(claim.items),
    disclaimer: DISCLAIMER,
  }
}

// GET /claims/{id} et /claims/{id}.pdf
async function readClaim(id: string, pdf: boolean, caller: Caller, deps: ApiDeps): Promise<ApiResponse> {
  const action: LogAction = pdf ? 'read_claim_pdf' : 'read_claim'
  if (!isUuid(id)) return apiError(404, 'not_found')
  const claim = await deps.store.getClaim(id)
  if (!claim || claim.insurer_id !== caller.insurer.id) return apiError(404, 'not_found')
  // Lisible seulement tant que le consentement qui l'a créé est actif.
  const consent = await resolveConsent(claim.consent_id, caller, deps)
  if (isResponse(consent)) {
    if (consent.status === 403) {
      await deps.store.log([logEntry(caller, action, 403, { consent_id: claim.consent_id, user_id: claim.user_id, resource_id: claim.id })])
    }
    return consent
  }
  const json = await claimJson(claim, deps)
  await deps.store.log([logEntry(caller, action, 200, {
    consent_id: consent.id, user_id: consent.user_id, resource_id: claim.id, object_count: claim.items.length,
  })])
  if (!pdf) return { status: 200, json }
  if (!deps.renderPdf) return apiError(404, 'not_found')
  return {
    status: 200,
    pdf: await deps.renderPdf(claim, json, {
      insurerName: caller.insurer.name, policyholderName: consent.display_name, policyRef: consent.policy_ref,
    }),
    filename: `tiroir-rapport-de-sinistre-${claim.id.slice(0, 8)}.pdf`,
  }
}
