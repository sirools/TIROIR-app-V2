// Modération : appeler le modèle, puis appliquer la décision en base.
//
// Partagé par moderate-image (photos ajoutées hors fiche IA, appelée par
// un déclencheur de la base) et chat-turn (photos d'une fiche IA, vérifiées
// en parallèle de l'analyse). Ni Deno ni Node : les dépendances (client
// Supabase avec la clé service, envoi d'e-mail, horloge) sont passées en
// paramètre, ce qui permet de tester ce fichier avec de faux clients
// (web/__tests__/moderationApply.test.ts).

import {
  decide,
  isRecidiveAlert,
  type Decision,
  type ModerationConfig,
  type Verdict,
} from './moderation.ts'
import { buildModerationRequest, MODERATION_MODEL, parseModerationResponse, type ModelResponse } from './moderationModel.ts'

const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages'
export const QUARANTINE_BUCKET = 'moderation-quarantine'
const PHOTOS_BUCKET = 'object-images'

export type ImageTable = 'object_images' | 'ai_draft_images'

export interface ImageRow {
  id: string
  user_id: string
  storage_path: string
  zoom_path?: string | null
  mime_type?: string | null
}

export interface ModerationCall {
  verdict: Verdict
  usage: { input_tokens?: number; output_tokens?: number }
  durationMs: number
}

/**
 * Un appel au modèle pour une photo. Ne lève jamais : une panne, un délai
 * dépassé ou une réponse illisible donnent le verdict « indisponible ».
 */
export async function callModerationModel(
  image: { base64: string; mimeType?: string | null },
  apiKey: string,
  opts: { timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<ModerationCall> {
  const started = Date.now()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 20_000)
  try {
    const res = await (opts.fetchImpl ?? fetch)(ANTHROPIC_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(buildModerationRequest(image)),
      signal: controller.signal,
    })
    if (!res.ok) {
      console.error(`[moderation] modèle HTTP ${res.status}`)
      return { verdict: { kind: 'unavailable' }, usage: {}, durationMs: Date.now() - started }
    }
    const body = (await res.json()) as ModelResponse
    return { verdict: parseModerationResponse(body), usage: body.usage ?? {}, durationMs: Date.now() - started }
  } catch (err) {
    console.error('[moderation] modèle injoignable', err instanceof Error ? err.message : String(err))
    return { verdict: { kind: 'unavailable' }, usage: {}, durationMs: Date.now() - started }
  } finally {
    clearTimeout(timer)
  }
}

export function toBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

// deno-lint-ignore no-explicit-any
type Admin = any

export interface ApplyDeps {
  admin: Admin
  config: ModerationConfig
  /** Envoi d'une alerte à l'admin. Jamais de photo dedans. */
  sendAlert: (subject: string, text: string) => Promise<void>
  now?: () => Date
}

export interface ApplyResult {
  decision: Decision
  quarantinePath: string | null
  caseIds: string[]
}

const BLOCKING = new Set(['blocked', 'legal_hold'])

/** Chemin d'un fichier en quarantaine : table/ligne/nom d'origine. */
export function quarantinePathFor(table: ImageTable, row: ImageRow, path: string): string {
  const name = path.split('/').pop() || 'photo'
  return `${table}/${row.id}/${name}`
}

/** Déplace un fichier du bucket des photos vers la quarantaine. */
async function moveToQuarantine(admin: Admin, from: string, to: string): Promise<boolean> {
  const { data, error } = await admin.storage.from(PHOTOS_BUCKET).download(from)
  if (error || !data) {
    console.error(`[moderation] quarantaine : lecture impossible (${error?.message ?? 'vide'})`)
    return false
  }
  const up = await admin.storage.from(QUARANTINE_BUCKET).upload(to, data, { upsert: true, contentType: data.type || 'image/jpeg' })
  if (up.error) {
    console.error(`[moderation] quarantaine : écriture impossible (${up.error.message})`)
    return false
  }
  const rm = await admin.storage.from(PHOTOS_BUCKET).remove([from])
  if (rm.error) console.error(`[moderation] quarantaine : suppression de l'original impossible (${rm.error.message})`)
  return true
}

const EVENT_DECISION: Record<string, string> = {
  ok: 'ok',
  unverified: 'unverified',
  blocked: 'blocked',
  legal_hold: 'legal_hold',
}

/**
 * Applique la décision du filtre à une photo :
 * statut, journal, quarantaine, dossier dans la file, gel, récidive, alerte.
 */
export async function applyDecision(
  deps: ApplyDeps,
  table: ImageTable,
  row: ImageRow,
  verdict: Verdict,
  source: 'auto' | 'retroactif' = 'auto',
): Promise<ApplyResult> {
  const { admin, config } = deps
  const now = (deps.now ?? (() => new Date()))().toISOString()
  const decision = decide(verdict, { childSafetyEnabled: config.childSafetyEnabled })
  const blocking = BLOCKING.has(decision.status)
  const target = table === 'object_images' ? 'object_image' : 'draft_image'

  // 1. Le fichier quitte le tiroir avant tout le reste.
  let quarantinePath: string | null = null
  if (blocking) {
    const dest = quarantinePathFor(table, row, row.storage_path)
    if (await moveToQuarantine(admin, row.storage_path, dest)) quarantinePath = dest
    if (row.zoom_path) await moveToQuarantine(admin, row.zoom_path, quarantinePathFor(table, row, row.zoom_path))
  }

  // 2. Le statut. Une photo « indisponible » reste sans date de vérification,
  // pour être revue plus tard.
  const update: Record<string, unknown> = {
    moderation_status: decision.status,
    moderation_categories: decision.categories,
    moderation_checked_at: decision.status === 'unverified' ? null : now,
  }
  if (blocking) update.moderation_quarantine_path = quarantinePath
  const { error: updError } = await admin.from(table).update(update).eq('id', row.id)
  if (updError) console.error(`[moderation] statut non écrit (${updError.message})`)

  // 3. Le journal.
  const category = decision.categories[0] ?? null
  await admin.from('moderation_events').insert({
    user_id: row.user_id,
    source,
    target_type: target,
    target_id: row.id,
    category,
    decision: EVENT_DECISION[decision.status],
    note: verdict.kind === 'refused' ? 'refus du modèle' : null,
  })

  const caseIds: string[] = []
  const alerts: string[] = []

  // 4. Dossier ouvert d'office (violence extrême, refus du modèle, soupçon
  // de contenu pédocriminel).
  if (decision.openCase) {
    const { data } = await admin.from('moderation_cases').insert({
      kind: decision.openCase,
      status: decision.status === 'legal_hold' ? 'legal_pending' : 'open',
      user_id: row.user_id,
      [table === 'object_images' ? 'object_image_id' : 'draft_image_id']: row.id,
      category,
      quarantine_path: quarantinePath,
    }).select('id').single()
    if (data?.id) caseIds.push(data.id)
    alerts.push(decision.openCase === 'child_safety' ? 'Soupçon de contenu pédocriminel' : 'Alerte de modération')
  }

  // 5. Gel du compte.
  if (decision.freezeAccount) {
    await admin.from('profiles').update({ moderation_frozen_at: now }).eq('id', row.user_id)
    await admin.from('moderation_events').insert({
      user_id: row.user_id, source, target_type: 'account', target_id: row.user_id,
      category, decision: 'account_frozen', case_id: caseIds[0] ?? null,
    })
  }

  // 6. Récidive : au seuil de blocages, une alerte, une seule fois.
  if (blocking) {
    const { count } = await admin
      .from('moderation_events')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', row.user_id)
      .in('decision', ['blocked', 'legal_hold'])
    if (typeof count === 'number' && isRecidiveAlert(count, config.recidiveThreshold)) {
      const { data } = await admin.from('moderation_cases').insert({
        kind: 'recidive', status: 'open', user_id: row.user_id,
      }).select('id').single()
      if (data?.id) caseIds.push(data.id)
      await admin.from('moderation_events').insert({
        user_id: row.user_id, source, target_type: 'account', target_id: row.user_id,
        decision: 'alert', case_id: data?.id ?? null, note: `${count} blocages`,
      })
      alerts.push(`Récidive : ${count} blocages sur un même compte`)
    }
  }

  // 7. Alerte par e-mail : jamais de photo, jamais de lien vers le fichier.
  if (decision.alertAdmin || alerts.length > 0) {
    const lines = [
      ...alerts,
      `Catégorie : ${category ?? 'inconnue (refus du modèle)'}`,
      `Compte : ${row.user_id}`,
      caseIds.length ? `Dossier(s) : ${caseIds.join(', ')}` : '',
      '',
      'File de modération : https://backoffice.tiroir.app/admin/moderation',
    ].filter((l) => l !== '')
    try {
      await deps.sendAlert(`[Tiroir] ${alerts[0] ?? 'Alerte de modération'}`, lines.join('\n'))
    } catch (err) {
      console.error('[moderation] alerte non envoyée', err instanceof Error ? err.message : String(err))
    }
  }

  return { decision, quarantinePath, caseIds }
}

/** Envoi d'une alerte par Resend (même service que le reste de Tiroir). */
export function resendAlerter(apiKey: string | undefined, to: string, fetchImpl: typeof fetch = fetch) {
  return async (subject: string, text: string) => {
    if (!apiKey) {
      console.error('[moderation] RESEND_API_KEY absente : alerte non envoyée')
      return
    }
    const res = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: 'Tiroir <hello@tiroir.app>', to: [to], subject, text }),
    })
    if (!res.ok) console.error(`[moderation] Resend HTTP ${res.status}`)
  }
}

export { MODERATION_MODEL }
