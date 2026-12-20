// DAC7 côté serveur : informations fiscales chiffrées, demande et relances,
// récapitulatifs de janvier, données de la déclaration. Calculs : dac7.ts.
//
// CHIFFREMENT. Les informations fiscales (numéro fiscal, date de naissance,
// adresse, IBAN) sont chiffrées par le site avant d'être écrites
// (AES-256-GCM, liées au compte : une fiche copiée sur une autre ligne ne
// s'ouvre pas). Clé : DAC7_KEY ; pour en changer, la nouvelle dans DAC7_KEY
// et l'ancienne en tête de DAC7_KEY_PREVIOUS (virgules). Sans DAC7_KEY, la
// clé est dérivée de la clé service Supabase, comme la messagerie.
//
// CALENDRIER (appelé par /api/cron/market, une fois par heure) :
//  - toute l'année : un vendeur près du seuil (25 ventes ou 1 500 € versés
//    dans l'année) reçoit la demande ; deux relances à 30 jours ; 30 jours
//    après la seconde, ses versements sont retenus (directive 2021/514,
//    annexe V, II.B) jusqu'à ce qu'il réponde ;
//  - à partir du 2 janvier : récapitulatif de l'année écoulée à chaque
//    vendeur payé (CGI art. 242 bis), et alerte au fondateur, qui dépose la
//    déclaration avant le 31 janvier (back-office › Market › DAC7).
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  isReportable, nextTaxStep, parseTaxIdentity, sellerYears, shouldAsk, taxStatus,
  type Dac7Line, type ReleasedOrder, type SellerYear, type TaxIdentity, type TaxProfileState, type TaxStatus,
} from './dac7'
import { alertFounder } from './alerts'

// ── Chiffrement ───────────────────────────────────────────────────────
function baseKeys(env: NodeJS.ProcessEnv = process.env): string[] {
  const explicit = [env.DAC7_KEY, ...(env.DAC7_KEY_PREVIOUS ?? '').split(',')].map(k => (k ?? '').trim()).filter(Boolean)
  const service = env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  const all = service && !explicit.includes(service) ? [...explicit, service] : explicit
  if (!all.length) throw new Error('DAC7_KEY manquant')
  return all
}
const derive = (base: string) => createHmac('sha256', base).update('tiroir-dac7:identite').digest()
const b64 = (b: Buffer) => b.toString('base64url')

export function sealIdentity(userId: string, v: TaxIdentity): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', derive(baseKeys()[0]), iv)
  cipher.setAAD(Buffer.from(`dac7:${userId}`))
  const data = Buffer.concat([cipher.update(JSON.stringify(v), 'utf8'), cipher.final()])
  return `v1.${b64(iv)}.${b64(cipher.getAuthTag())}.${b64(data)}`
}

export function openIdentity(userId: string, stored: string | null | undefined): TaxIdentity | null {
  const [version, iv, tag, data] = (stored ?? '').split('.')
  if (version !== 'v1' || !iv || !tag || data === undefined) return null
  for (const base of baseKeys()) {
    try {
      const d = createDecipheriv('aes-256-gcm', derive(base), Buffer.from(iv, 'base64url'))
      d.setAAD(Buffer.from(`dac7:${userId}`))
      d.setAuthTag(Buffer.from(tag, 'base64url'))
      return JSON.parse(Buffer.concat([d.update(Buffer.from(data, 'base64url')), d.final()]).toString('utf8')) as TaxIdentity
    } catch { /* clé suivante */ }
  }
  return null
}

// ── Lecture ───────────────────────────────────────────────────────────
type ProfileRow = TaxProfileState & { user_id: string; sealed: string | null; kind: string | null }
const PROFILE_COLS = 'user_id, sealed, kind, requested_at, reminders, last_reminder_at, held_at, completed_at'

export async function taxProfileOf(db: SupabaseClient, userId: string): Promise<ProfileRow | null> {
  const { data, error } = await db.from('market_tax_profiles').select(PROFILE_COLS).eq('user_id', userId).maybeSingle()
  if (error) throw new Error(`market_tax_profiles: ${error.message}`)
  return (data as ProfileRow | null) ?? null
}

async function releasedOrders(db: SupabaseClient, mode: string, year: number, sellerId?: string): Promise<ReleasedOrder[]> {
  let q = db.from('market_orders')
    .select('seller_id, released_at, status, seller_net_cents, seller_fee_ht_cents, seller_fee_vat_cents')
    .eq('stripe_mode', mode).eq('status', 'fonds_verses')
    .gte('released_at', `${year}-01-01T00:00:00Z`).lt('released_at', `${year + 1}-01-01T00:00:00Z`)
  if (sellerId) q = q.eq('seller_id', sellerId)
  const { data, error } = await q
  if (error) throw new Error(`market_orders (DAC7): ${error.message}`)
  return (data ?? []) as ReleasedOrder[]
}

/** Ce que voit le vendeur dans Mes ventes : où en est sa fiche, et l'année en cours. */
export async function taxSummaryFor(db: SupabaseClient, userId: string, mode: string, now = new Date()): Promise<{ status: TaxStatus; kind: string | null; year: SellerYear | null; reportable: boolean; asked: boolean }> {
  const year = now.getUTCFullYear()
  const [profile, orders] = await Promise.all([taxProfileOf(db, userId), releasedOrders(db, mode, year, userId)])
  const y = sellerYears(orders, year)[0] ?? null
  return { status: taxStatus(profile), kind: profile?.kind ?? null, year: y, reportable: !!y && isReportable(y), asked: !!y && shouldAsk(y) }
}

/** Enregistre la fiche du vendeur (chiffrée) ; lève les versements retenus. */
export async function saveTaxProfile(db: SupabaseClient, userId: string, input: unknown, now = new Date()) {
  const parsed = parseTaxIdentity(input, now.getTime())
  if (!parsed.ok) return parsed
  const at = now.toISOString()
  const { error } = await db.from('market_tax_profiles').upsert({
    user_id: userId, sealed: sealIdentity(userId, parsed.value), kind: parsed.value.kind,
    completed_at: at, held_at: null, updated_at: at,
  }, { onConflict: 'user_id' })
  if (error) throw new Error(`market_tax_profiles: ${error.message}`)
  return { ok: true as const }
}

// ── Calendrier ────────────────────────────────────────────────────────
async function enqueue(db: SupabaseClient, key: string, userId: string, kind: string, payload: Record<string, unknown>) {
  const { error } = await db.from('market_notifications').upsert({ dedupe_key: key, user_id: userId, kind, payload }, { onConflict: 'dedupe_key', ignoreDuplicates: true })
  if (error) throw new Error(`market_notifications: ${error.message}`)
}

const euros = (c: number) => (c / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })

export type Dac7TickReport = { requested: number; reminded: number; held: number; recaps: number }

export async function dac7Tick(db: SupabaseClient, mode: 'test' | 'live', now = new Date()): Promise<Dac7TickReport> {
  const report: Dac7TickReport = { requested: 0, reminded: 0, held: 0, recaps: 0 }
  const year = now.getUTCFullYear()
  const at = now.toISOString()

  // 1. Demandes et relances, pour l'année en cours.
  for (const s of sellerYears(await releasedOrders(db, mode, year), year).filter(shouldAsk)) {
    const p = await taxProfileOf(db, s.sellerId)
    const step = nextTaxStep(p, now.getTime())
    if (step === 'request') {
      await db.from('market_tax_profiles').upsert({ user_id: s.sellerId, requested_at: at, reminders: 0, last_reminder_at: null, updated_at: at }, { onConflict: 'user_id' })
      await enqueue(db, `tax_request:${s.sellerId}:${at.slice(0, 10)}`, s.sellerId, 'tax_request', { path: '/ventes#fiscal' })
      report.requested++
    } else if (step === 'remind') {
      const n = (p?.reminders ?? 0) + 1
      await db.from('market_tax_profiles').update({ reminders: n, last_reminder_at: at, updated_at: at }).eq('user_id', s.sellerId)
      await enqueue(db, `tax_reminder:${s.sellerId}:${p?.requested_at?.slice(0, 10)}:${n}`, s.sellerId, 'tax_reminder', { path: '/ventes#fiscal' })
      report.reminded++
    } else if (step === 'hold') {
      await db.from('market_tax_profiles').update({ held_at: at, updated_at: at }).eq('user_id', s.sellerId)
      await enqueue(db, `tax_held:${s.sellerId}:${at.slice(0, 10)}`, s.sellerId, 'tax_held', { path: '/ventes#fiscal' })
      report.held++
    }
  }

  // 2. Janvier : récapitulatifs de l'année écoulée, une seule fois.
  if (now.getUTCMonth() === 0 && now.getUTCDate() >= 2) {
    const prev = year - 1
    const { data: done } = await db.from('market_tax_years').select('recaps_at').eq('year', prev).eq('stripe_mode', mode).maybeSingle()
    if (!done?.recaps_at && prev >= 2026) {
      const sellers = sellerYears(await releasedOrders(db, mode, prev), prev)
      for (const s of sellers) {
        await enqueue(db, `tax_recap:${s.sellerId}:${prev}:${mode}`, s.sellerId, 'tax_recap', {
          path: '/ventes#fiscal', year: String(prev), sales: String(s.sales), amount: euros(s.netCents), fees: euros(s.feeCents),
          quarters: s.quarters.map((q, i) => `T${i + 1} : ${q.sales} · ${euros(q.netCents)}`).join(' ; '),
        })
        report.recaps++
      }
      await db.from('market_tax_years').upsert({ year: prev, stripe_mode: mode, recaps_at: at }, { onConflict: 'year,stripe_mode' })
      const reportable = sellers.filter(isReportable)
      const missing: string[] = []
      for (const s of reportable) if (taxStatus(await taxProfileOf(db, s.sellerId)) !== 'complete') missing.push(s.sellerId.slice(0, 8))
      await alertFounder(`DAC7 ${prev}${mode === 'test' ? ' (test)' : ''} : déclaration à déposer avant le 31 janvier`, [
        `${sellers.length} vendeur(s) payé(s) en ${prev} ; récapitulatif envoyé à chacun.`,
        `${reportable.length} à déclarer (30 ventes ou plus de 2 000 €).`,
        missing.length ? `Fiche fiscale manquante : ${missing.join(', ')}.` : 'Toutes les fiches fiscales sont complètes.',
        reportable.length ? 'Export CSV : back-office › Market › Déclaration DAC7, puis formulaire en ligne DPI-DAC7 de impots.gouv.fr.' : 'Rien à déclarer : aucune déclaration à déposer.',
      ])
    }
  }
  return report
}

// ── Back-office ───────────────────────────────────────────────────────
export type Dac7AdminRow = { sellerId: string; sales: number; netCents: number; feeCents: number; reportable: boolean; status: TaxStatus }

export async function dac7Year(db: SupabaseClient, mode: string, year: number): Promise<{ rows: Dac7AdminRow[]; declaredAt: string | null }> {
  const sellers = sellerYears(await releasedOrders(db, mode, year), year)
  const rows: Dac7AdminRow[] = []
  for (const s of sellers) {
    rows.push({ sellerId: s.sellerId, sales: s.sales, netCents: s.netCents, feeCents: s.feeCents, reportable: isReportable(s), status: taxStatus(await taxProfileOf(db, s.sellerId)) })
  }
  const { data } = await db.from('market_tax_years').select('declared_at').eq('year', year).eq('stripe_mode', mode).maybeSingle()
  return { rows, declaredAt: (data?.declared_at as string | null) ?? null }
}

/** Lignes de l'export : vendeurs à déclarer, avec leur fiche déchiffrée. */
export async function dac7Lines(db: SupabaseClient, mode: string, year: number): Promise<Dac7Line[]> {
  const out: Dac7Line[] = []
  for (const s of sellerYears(await releasedOrders(db, mode, year), year).filter(isReportable)) {
    const p = await taxProfileOf(db, s.sellerId)
    const { data: u } = await db.auth.admin.getUserById(s.sellerId)
    out.push({ seller: s, identity: p?.completed_at ? openIdentity(s.sellerId, p.sealed) : null, email: u?.user?.email ?? null })
  }
  return out
}

export async function markDeclared(db: SupabaseClient, mode: string, year: number, now = new Date()) {
  const { error } = await db.from('market_tax_years').upsert({ year, stripe_mode: mode, declared_at: now.toISOString() }, { onConflict: 'year,stripe_mode' })
  if (error) throw new Error(`market_tax_years: ${error.message}`)
}
