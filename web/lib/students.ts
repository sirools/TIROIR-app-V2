// Espace étudiant : règles partagées par les pages /etudiants, le tableau de
// bord /admin/etudiants et leurs routes API. Le SQL fait foi
// (supabase/drafts/espace_etudiant.sql) : ce module ne fait que préparer les
// demandes et traduire les réponses. Sans dépendance Next, pour être testé.

/**
 * Valeurs par défaut d'une promotion : les mêmes que le SQL (testé).
 * Quotas réduits de 3/4 le 01/12/2026, faute de budget (30 et 12
 * auparavant) : 0,38 € au plus par étudiant en coût estimé.
 */
export const STUDENT_DEFAULTS = {
  analysesPerStudent: 8,
  estimatesPerStudent: 3,
  // 60 € : de quoi couvrir ~150 étudiants à 0,38 € (01/12/2026 ; 200 € auparavant).
  budgetCents: 6000,
  maxStudents: 200,
} as const

/**
 * Photos par fiche dans l'atelier. Un compte étudiant est un compte gratuit :
 * confirm_draft n'accepte que app_settings.free_photos_per_object photos
 * par objet (1 par défaut), et refuserait la fiche APRÈS l'analyse.
 */
export const MAX_PHOTOS = 1

/** Côté le plus long d'une photo envoyée : assez pour l'IA, léger sur un réseau d'amphi. */
export const PHOTO_MAX_SIDE = 1600

const CODE_RE = /^[A-Z0-9-]{4,32}$/

/** Code tel qu'il est enregistré : majuscules, sans espace. null s'il est invalide. */
export function normalizeCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const code = raw.trim().toUpperCase().replace(/\s+/g, '')
  return CODE_RE.test(code) ? code : null
}

export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const email = raw.trim().toLowerCase()
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null
}

/** Réponses de check_student_signup. */
export type SignupStatus = 'ok' | 'deja' | 'code' | 'ferme' | 'complet' | 'compte'
const SIGNUP_STATUSES: readonly SignupStatus[] = ['ok', 'deja', 'code', 'ferme', 'complet', 'compte']

export function isSignupStatus(v: unknown): v is SignupStatus {
  return typeof v === 'string' && (SIGNUP_STATUSES as readonly string[]).includes(v)
}

/** L'e-mail de connexion peut partir : nouveau compte, ou reconnexion. */
export function canSendLink(status: SignupStatus): boolean {
  return status === 'ok' || status === 'deja'
}

/** Seul un nouvel inscrit crée un compte ; une reconnexion n'en crée pas. */
export function shouldCreateUser(status: SignupStatus): boolean {
  return status === 'ok'
}

/**
 * Code d'erreur d'une Edge Function, quelle que soit sa forme : chat-turn
 * répond { ok: false, code }, estimate-value { error: { code } }.
 */
export function functionErrorCode(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null
  const b = body as { code?: unknown; error?: unknown }
  if (typeof b.code === 'string') return b.code
  if (b.error && typeof b.error === 'object' && typeof (b.error as { code?: unknown }).code === 'string') {
    return (b.error as { code: string }).code
  }
  return null
}

/** Ce qu'un refus de l'IA veut dire pour un étudiant. */
export type AiRefusal = 'quota' | 'closed' | 'error'

export function aiRefusalOf(status: number, code: string | null): AiRefusal {
  // QUOTA_EXCEEDED : fonctions pas encore redéployées après le SQL, même refus.
  if (code === 'STUDENT_QUOTA_EXCEEDED' || code === 'QUOTA_EXCEEDED' || status === 429) return 'quota'
  if (code === 'STUDENT_SPACE_CLOSED' || code === 'PREMIUM_REQUIRED') return 'closed'
  return 'error'
}

/** État renvoyé par get_my_student_status. */
export type StudentStatus = {
  cohort: string
  ends_at: string
  open: boolean
  analyses_used: number
  analyses_quota: number
  estimates_used: number
  estimates_quota: number
  budget_left: boolean
  feedback_done: boolean
  show_ulule: boolean
}

/** Ce qu'il reste à l'étudiant (jamais négatif). */
export function remaining(s: Pick<StudentStatus, 'analyses_used' | 'analyses_quota' | 'estimates_used' | 'estimates_quota' | 'budget_left'>) {
  if (!s.budget_left) return { analyses: 0, estimates: 0 }
  return {
    analyses: Math.max(0, s.analyses_quota - s.analyses_used),
    estimates: Math.max(0, s.estimates_quota - s.estimates_used),
  }
}

// ── Retour de fin de parcours ────────────────────────────────────

export type WouldUse = 'oui' | 'peut-etre' | 'non'
export type Feedback = { ease: number; accuracy: number; wouldUse: WouldUse; comment: string }

export const FEEDBACK_COMMENT_MAX = 2000

/** Retour prêt à envoyer, ou null s'il manque une réponse. */
export function validateFeedback(f: Partial<Feedback>): Feedback | null {
  const note = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 5
  if (!note(f.ease) || !note(f.accuracy)) return null
  if (f.wouldUse !== 'oui' && f.wouldUse !== 'peut-etre' && f.wouldUse !== 'non') return null
  return {
    ease: f.ease as number,
    accuracy: f.accuracy as number,
    wouldUse: f.wouldUse,
    comment: (f.comment ?? '').trim().slice(0, FEEDBACK_COMMENT_MAX),
  }
}

// ── Promotions (tableau de bord) ─────────────────────────────────

export type CohortInput = {
  name: string
  code: string
  endsAt: string
  analysesPerStudent: number
  estimatesPerStudent: number
  budgetCents: number
  maxStudents: number
  showUlule: boolean
}

const intIn = (v: unknown, min: number, max: number): number | null => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v
  return typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max ? n : null
}

/**
 * Promotion saisie dans le tableau de bord : valeurs vérifiées, ou la
 * liste des champs à corriger. Le budget se saisit en euros.
 */
export function parseCohortInput(raw: Record<string, unknown>, now = new Date()):
  | { ok: true; value: CohortInput }
  | { ok: false; errors: string[] } {
  const errors: string[] = []
  const name = typeof raw.name === 'string' ? raw.name.trim() : ''
  if (name.length < 1 || name.length > 80) errors.push('name')
  const code = normalizeCode(raw.code)
  if (!code) errors.push('code')
  const ends = typeof raw.endsAt === 'string' ? new Date(raw.endsAt) : null
  if (!ends || Number.isNaN(ends.getTime()) || ends.getTime() <= now.getTime()) errors.push('endsAt')
  const analyses = intIn(raw.analysesPerStudent, 1, 500)
  if (analyses === null) errors.push('analysesPerStudent')
  const estimates = intIn(raw.estimatesPerStudent, 0, 200)
  if (estimates === null) errors.push('estimatesPerStudent')
  const euros = typeof raw.budgetEuros === 'string' ? Number(raw.budgetEuros.replace(',', '.')) : raw.budgetEuros
  const budgetCents = typeof euros === 'number' && Number.isFinite(euros) ? Math.round(euros * 100) : NaN
  if (!(budgetCents >= 1 && budgetCents <= 1_000_000)) errors.push('budgetEuros')
  const maxStudents = intIn(raw.maxStudents, 1, 2000)
  if (maxStudents === null) errors.push('maxStudents')
  if (errors.length) return { ok: false, errors }
  return {
    ok: true,
    value: {
      name, code: code!, endsAt: ends!.toISOString(),
      analysesPerStudent: analyses!, estimatesPerStudent: estimates!,
      budgetCents, maxStudents: maxStudents!, showUlule: raw.showUlule === true || raw.showUlule === 'on',
    },
  }
}

/** Colonnes de student_cohorts pour une promotion saisie. */
export function cohortRow(v: CohortInput) {
  return {
    name: v.name, code: v.code, ends_at: v.endsAt,
    analyses_per_student: v.analysesPerStudent, estimates_per_student: v.estimatesPerStudent,
    budget_cents: v.budgetCents, max_students: v.maxStudents, show_ulule: v.showUlule,
  }
}

/** Code proposé à la création : lisible, sans 0/O ni 1/I. */
export function suggestCode(prefix: string, random: () => number = Math.random): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const base = (normalizeCode(prefix.slice(0, 12)) ?? 'PROMO').replace(/-+$/, '')
  let tail = ''
  for (let i = 0; i < 4; i++) tail += alphabet[Math.floor(random() * alphabet.length)]
  return `${base}-${tail}`
}

/** Coût estimé, pour l'affichage : « 12,34 € ». */
export function formatEurosFromCents(cents: number): string {
  return (cents / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
}
