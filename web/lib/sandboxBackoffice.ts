// Back-office « bac à sable » des étudiants (atelier Gobelins,
// strategie/backoffice-bac-a-sable.md) : la partie sans dépendance Next,
// testée par __tests__/sandboxBackoffice.test.ts.
//
// Trois verrous, tous côté serveur, tous exigés :
//   1. BACKOFFICE_SANDBOX=true ;
//   2. le serveur est branché sur la base de PRÉ-PROD (hôte exact), et pas
//      sur la prod — une variable se recopie par erreur d'un environnement
//      à l'autre, l'adresse de la base ne ment pas ;
//   3. le bac à sable des e-mails est actif (toujours vrai sur la base de
//      pré-prod, lib/emailSandbox.ts — gardé comme troisième verrou au cas
//      où cette règle changerait).
// Un serveur branché sur la prod refuse, quelle que soit la variable.
import { PROD_REF, isPreprodSupabaseUrl } from './preprod'
import { sandboxActive, type SandboxEnv } from './emailSandbox'
import type { AppSettings } from './adminSimulation'

const TRUE = new Set(['true', '1', 'yes', 'oui', 'on'])

export function sandboxBackofficeEnabled(env: SandboxEnv): boolean {
  if (!TRUE.has((env('BACKOFFICE_SANDBOX') ?? '').trim().toLowerCase())) return false
  const url = env('NEXT_PUBLIC_SUPABASE_URL') ?? ''
  if (url.includes(PROD_REF)) return false
  if (!isPreprodSupabaseUrl(url)) return false
  return sandboxActive(env)
}

// ── Réglages : la copie de l'étudiant ────────────────────────────────
// Seulement ce qu'il peut régler, avec des bornes. Le reste des réglages
// (limites Supabase, alertes) vient de app_settings, en lecture seule.

type Bound = { min: number; max: number; integer: boolean }
const int = (min: number, max: number): Bound => ({ min, max, integer: true })

export const SANDBOX_SETTINGS: Record<string, Bound> = {
  free_ai_quota_monthly: int(0, 1000),
  free_objects_max: int(1, 10000),
  free_photos_per_object: int(1, 50),
  free_value_estimate_monthly: int(0, 200),
  max_collections_per_account: int(1, 1000),
  premium_ai_quota_monthly: int(0, 10000),
  premium_photo_enhance_quota_monthly: int(0, 1000),
  premium_value_estimate_monthly: int(0, 1000),
  pro_ai_quota_monthly: int(0, 10000),
  pro_photo_enhance_quota_monthly: int(0, 1000),
  pro_value_estimate_monthly: int(0, 1000),
  assistant_daily_messages: int(0, 1000),
  estimated_cost_per_ai_analysis_usd: { min: 0, max: 1, integer: false },
  estimated_cost_per_photo_enhance_usd: { min: 0, max: 1, integer: false },
}
export type SandboxSettingKey = keyof typeof SANDBOX_SETTINGS
export type SandboxSettings = Partial<Record<SandboxSettingKey, number>>

/** Valide une copie de réglages envoyée par le navigateur. */
export function sandboxSettingsPatch(raw: unknown): { ok: true; settings: SandboxSettings } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'Réglages attendus.' }
  const settings: SandboxSettings = Object.create(null)
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    // Propriété propre seulement : « __proto__ », « toString »… ne sont pas des réglages.
    const bound = Object.prototype.hasOwnProperty.call(SANDBOX_SETTINGS, key) ? SANDBOX_SETTINGS[key] : undefined
    if (!bound) return { ok: false, error: `Réglage non modifiable : ${key}.` }
    if (typeof value !== 'number' || !Number.isFinite(value)) return { ok: false, error: `${key} : un nombre.` }
    if (bound.integer && !Number.isInteger(value)) return { ok: false, error: `${key} : un nombre entier.` }
    if (value < bound.min || value > bound.max) return { ok: false, error: `${key} : entre ${bound.min} et ${bound.max}.` }
    settings[key] = value
  }
  return { ok: true, settings }
}

/** Réglages vus par l'étudiant : ceux de la pré-prod, recouverts par sa copie (relue et revalidée). */
export function mergeSandboxSettings(base: AppSettings, copy: unknown): AppSettings {
  const checked = sandboxSettingsPatch(copy)
  return checked.ok ? { ...base, ...checked.settings } : base
}

// ── E-mails ──────────────────────────────────────────────────────────

export const SANDBOX_EMAIL_LOG_MAX = 200
