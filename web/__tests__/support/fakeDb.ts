// Base Supabase simulée en mémoire pour les tests de la messagerie et des
// offres : mêmes contraintes d'unicité que les migrations, et ce qu'il faut
// du client (from, auth.admin, storage, rpc) pour lib/messagingServer.ts.
import { randomUUID } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'

type Row = Record<string, unknown>
const UNIQUE: Record<string, string[][]> = { threads: [['dedupe_key']], thread_participants: [['thread_id', 'user_id']] }
const DEFAULTS: Record<string, Row> = {
  threads: { reported_at: null },
  thread_participants: {
    user_id: null, guest_name: null, guest_email: null, guest_email_hash: null, guest_verified_at: null, guest_link_epoch: 0,
    locale: null, last_read_at: null, cleared_at: null,
  },
  thread_messages: { delivered_at: null, ip_hash: null },
  sale_offers: { status: 'open', delivered_at: null, notified_at: null, answered_at: null },
  market_tax_profiles: { sealed: null, kind: null, requested_at: null, reminders: 0, last_reminder_at: null, held_at: null, completed_at: null },
  market_tax_years: { recaps_at: null, declared_at: null },
  market_disputes: { decision: null, decided_at: null, decided_by: null, admin_note: null, photo_paths: [] },
}

/** Ce qu'il faut du client Supabase pour lib/messagingServer.ts, en mémoire. */
export function fakeDb(seed: Record<string, Row[]>, emails: Record<string, string>) {
  const tables: Record<string, Row[]> = { threads: [], thread_participants: [], thread_messages: [], sale_offers: [], auction_bids: [], object_images: [], ...seed }
  class Query {
    private filters: ((r: Row) => boolean)[] = []
    private op: 'select' | 'insert' | 'upsert' | 'update' | 'delete' = 'select'
    private payload: Row[] = []
    private patch: Row = {}
    private ignore = false
    private conflict: string[] = []
    private sort: { col: string; asc: boolean } | null = null
    private max = Infinity
    private head = false
    private one: 'single' | 'maybe' | null = null
    constructor(private table: string) {}
    select(_cols?: string, opts?: { head?: boolean }) { this.head = !!opts?.head; return this }
    insert(rows: Row | Row[]) { this.op = 'insert'; this.payload = ([] as Row[]).concat(rows); return this }
    upsert(rows: Row | Row[], opts: { onConflict: string; ignoreDuplicates?: boolean }) {
      this.op = 'upsert'; this.payload = ([] as Row[]).concat(rows); this.ignore = !!opts.ignoreDuplicates; this.conflict = opts.onConflict.split(','); return this
    }
    update(patch: Row) { this.op = 'update'; this.patch = patch; return this }
    delete() { this.op = 'delete'; return this }
    eq(col: string, v: unknown) { this.filters.push(r => r[col] === v); return this }
    neq(col: string, v: unknown) { this.filters.push(r => r[col] !== v); return this }
    in(col: string, vs: unknown[]) { this.filters.push(r => vs.includes(r[col])); return this }
    is(col: string, v: null) { this.filters.push(r => r[col] === v); return this }
    not(col: string, op: 'is' | 'in', v: null | string) {
      const out = op === 'in' ? String(v).replace(/[()]/g, '').split(',') : null
      this.filters.push(r => (out ? !out.includes(String(r[col])) : r[col] !== v)); return this
    }
    gt(col: string, v: string) { this.filters.push(r => String(r[col]) > v); return this }
    gte(col: string, v: string) { this.filters.push(r => r[col] != null && String(r[col]) >= v); return this }
    lt(col: string, v: string) { this.filters.push(r => r[col] != null && String(r[col]) < v); return this }
    lte(col: string, v: string) { this.filters.push(r => String(r[col]) <= v); return this }
    contains(col: string, vs: unknown[]) { this.filters.push(r => Array.isArray(r[col]) && vs.every(v => (r[col] as unknown[]).includes(v))); return this }
    overlaps(col: string, vs: unknown[]) { this.filters.push(r => Array.isArray(r[col]) && vs.some(v => (r[col] as unknown[]).includes(v))); return this }
    order(col: string, opts?: { ascending?: boolean }) { this.sort = { col, asc: opts?.ascending !== false }; return this }
    limit(n: number) { this.max = n; return this }
    single() { this.one = 'single'; return this }
    maybeSingle() { this.one = 'maybe'; return this }
    private clash(row: Row, keys: string[]) {
      return tables[this.table].find(r => keys.every(k => r[k] !== null && r[k] !== undefined && r[k] === row[k]))
    }
    private run(): { data: unknown; error: { message: string; code?: string } | null; count?: number } {
      const all = tables[this.table] ?? (tables[this.table] = [])
      let rows: Row[]
      if (this.op === 'insert' || this.op === 'upsert') {
        rows = []
        for (const input of this.payload) {
          const row: Row = { id: randomUUID(), created_at: new Date().toISOString(), last_message_at: new Date().toISOString(), ...DEFAULTS[this.table], ...input }
          const keys = this.op === 'upsert' ? [this.conflict] : UNIQUE[this.table] ?? []
          if (keys.some(k => this.clash(row, k))) {
            if (this.op === 'upsert' && this.ignore) continue
            // Upsert : la ligne existante prend les colonnes envoyées (comme PostgREST).
            const existing = this.op === 'upsert' ? this.clash(row, this.conflict) : undefined
            if (existing) { Object.assign(existing, input); rows.push(existing); continue }
            return { data: null, error: { message: 'duplicate key value violates unique constraint' } }
          }
          all.push(row)
          rows.push(row)
        }
      } else {
        rows = all.filter(r => this.filters.every(f => f(r)))
        // Index unique de la migration : profiles.pseudo_key.
        const wanted = this.table === 'profiles' && typeof this.patch.pseudo_key === 'string' ? this.patch.pseudo_key : null
        if (this.op === 'update' && wanted && all.some(r => !rows.includes(r) && r.pseudo_key === wanted)) {
          return { data: null, error: { message: 'duplicate key value violates unique constraint "profiles_pseudo_key_unique"', code: '23505' } }
        }
        if (this.op === 'update') rows.forEach(r => Object.assign(r, this.patch))
        if (this.op === 'delete') {
          tables[this.table] = all.filter(r => !rows.includes(r))
          // ON DELETE CASCADE d'un fil.
          if (this.table === 'threads') {
            const ids = new Set(rows.map(r => r.id))
            for (const child of ['thread_participants', 'thread_messages']) tables[child] = tables[child].filter(r => !ids.has(r.thread_id))
          }
        }
      }
      if (this.sort) {
        const { col, asc } = this.sort
        rows = [...rows].sort((a, b) => String(a[col]).localeCompare(String(b[col])) * (asc ? 1 : -1))
      }
      if (this.head) return { data: null, error: null, count: rows.length }
      rows = rows.slice(0, this.max).map(r => ({ ...r }))
      if (this.one) return rows.length ? { data: rows[0], error: null } : { data: null, error: this.one === 'single' ? { message: 'no rows' } : null }
      return { data: rows, error: null }
    }
    then<T>(resolve: (v: ReturnType<Query['run']>) => T) { return Promise.resolve(this.run()).then(resolve) }
  }
  const client = {
    from: (table: string) => new Query(table),
    auth: { admin: { getUserById: async (id: string) => ({ data: { user: emails[id] ? { email: emails[id], user_metadata: {} } : null } }) } },
    storage: { from: () => ({ createSignedUrls: async () => ({ data: [] }) }) },
  }
  return { admin: client as unknown as SupabaseClient, tables }
}
