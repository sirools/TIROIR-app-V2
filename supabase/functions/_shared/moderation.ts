// Modération des contenus : les règles, en un seul endroit.
//
// Fichier pur (ni Deno ni Node) : lu par les Edge Functions (filtre,
// contestation) et par le site (partages, ventes, file admin), et testé par
// web/__tests__/moderation.test.ts. Le dossier de l'avocat
// (docs/moderation-conformite.md) renvoie ici pour chaque règle.
//
// Ce qui peut changer sans toucher au code passe par les variables
// d'environnement (loadModerationConfig). Les seuils de détection du filtre
// n'y sont pas : le dépôt est public, ils restent dans les secrets de la
// fonction de modération.

export const MODERATION_STATUSES = ['unverified', 'ok', 'blocked', 'in_review', 'legal_hold'] as const
export type ModerationStatus = (typeof MODERATION_STATUSES)[number]

export const MODERATION_CATEGORIES = ['nudity', 'weapons', 'drugs', 'violent_extremism', 'child_safety'] as const
export type ModerationCategory = (typeof MODERATION_CATEGORIES)[number]

export interface CategoryRule {
  /** Message d'alerte à l'admin dès la détection. */
  alertAdmin: boolean
  /** Compte gelé immédiatement. */
  freezeAccount: boolean
  /** L'utilisateur peut demander une vérification. */
  contestable: boolean
  /** L'admin peut voir une miniature de la photo dans la file. */
  adminThumbnail: boolean
}

// Toute catégorie détectée bloque la photo, y compris en privé.
export const CATEGORY_RULES: Record<ModerationCategory, CategoryRule> = {
  nudity:            { alertAdmin: false, freezeAccount: false, contestable: true,  adminThumbnail: true },
  weapons:           { alertAdmin: false, freezeAccount: false, contestable: true,  adminThumbnail: true },
  drugs:             { alertAdmin: false, freezeAccount: false, contestable: true,  adminThumbnail: true },
  violent_extremism: { alertAdmin: true,  freezeAccount: false, contestable: true,  adminThumbnail: true },
  child_safety:      { alertAdmin: true,  freezeAccount: true,  contestable: false, adminThumbnail: false },
}

export function isModerationCategory(v: unknown): v is ModerationCategory {
  return typeof v === 'string' && (MODERATION_CATEGORIES as readonly string[]).includes(v)
}

/** Ce que renvoie le service de modération pour une photo. */
export type Verdict =
  | { kind: 'clear' }
  | { kind: 'flagged'; categories: ModerationCategory[] }
  /** Le modèle a refusé de regarder la photo : traité comme un soupçon. */
  | { kind: 'refused' }
  /** Service indisponible (panne, délai dépassé). */
  | { kind: 'unavailable' }

export interface Decision {
  status: ModerationStatus
  categories: ModerationCategory[]
  alertAdmin: boolean
  freezeAccount: boolean
  contestable: boolean
  /** Dossier ouvert d'office dans la file admin, ou null. */
  openCase: null | 'alerte' | 'child_safety'
}

/**
 * Verdict du service → décision. La règle « contenus pédocriminels » passe
 * avant toutes les autres : si elle est détectée, les autres catégories
 * n'y changent rien.
 *
 * Tant que l'avocat n'a pas validé la procédure (childSafetyEnabled faux),
 * un soupçon de contenu pédocriminel est bloqué, sans contestation possible,
 * avec une alerte et un dossier dans la file — mais le compte n'est pas
 * gelé et la photo n'entre pas dans l'état « en attente de décision
 * légale ». Le blocage, lui, ne dépend d'aucun réglage.
 */
export function decide(verdict: Verdict, opts: { childSafetyEnabled?: boolean } = {}): Decision {
  switch (verdict.kind) {
    case 'clear':
      return { status: 'ok', categories: [], alertAdmin: false, freezeAccount: false, contestable: false, openCase: null }
    case 'unavailable':
      // Acceptée en privé, ni partageable ni vendable tant qu'elle n'est pas vérifiée.
      return { status: 'unverified', categories: [], alertAdmin: false, freezeAccount: false, contestable: false, openCase: null }
    case 'refused':
      return { status: 'blocked', categories: [], alertAdmin: true, freezeAccount: false, contestable: true, openCase: 'alerte' }
    case 'flagged': {
      const categories = MODERATION_CATEGORIES.filter((c) => verdict.categories.includes(c))
      if (categories.length === 0) return decide({ kind: 'clear' })
      if (categories.includes('child_safety')) {
        return opts.childSafetyEnabled
          ? { status: 'legal_hold', categories: ['child_safety'], alertAdmin: true, freezeAccount: true, contestable: false, openCase: 'child_safety' }
          : { status: 'blocked', categories: ['child_safety'], alertAdmin: true, freezeAccount: false, contestable: false, openCase: 'child_safety' }
      }
      const alertAdmin = categories.some((c) => CATEGORY_RULES[c].alertAdmin)
      return {
        status: 'blocked',
        categories,
        alertAdmin,
        freezeAccount: false,
        contestable: categories.every((c) => CATEGORY_RULES[c].contestable),
        openCase: alertAdmin ? 'alerte' : null,
      }
    }
  }
}

/** Le propriétaire voit la photo dans son tiroir (même règle que la RLS). */
export function isVisibleToOwner(status: ModerationStatus): boolean {
  return status === 'ok' || status === 'unverified'
}

/** La photo peut apparaître dans un lien de partage, protégé ou non. */
export function isShareable(status: ModerationStatus): boolean {
  return status === 'ok'
}

/** La photo peut figurer dans une annonce ou une vente. */
export function isSellable(status: ModerationStatus): boolean {
  return status === 'ok'
}

/** Bouton « Demander une vérification » : une seule fois par photo bloquée. */
export function canRequestReview(img: {
  status: ModerationStatus
  categories: readonly string[]
  contestedAt: string | null
}): boolean {
  if (img.status !== 'blocked') return false
  if (img.contestedAt) return false
  return img.categories.every((c) => !isModerationCategory(c) || CATEGORY_RULES[c].contestable)
}

/**
 * L'admin peut voir une miniature dans la file. Jamais pour un soupçon de
 * contenu pédocriminel, ni quand la catégorie est inconnue (refus du modèle).
 */
export function adminMaySeeThumbnail(category: string | null): boolean {
  return isModerationCategory(category) && CATEGORY_RULES[category].adminThumbnail
}

/** Alerte de récidive : une fois, quand le compte atteint le seuil de blocages. */
export function isRecidiveAlert(blockCount: number, threshold: number): boolean {
  return threshold > 0 && blockCount === threshold
}

// ---------------------------------------------------------------
// Réglages (variables d'environnement)
// ---------------------------------------------------------------

export interface ModerationConfig {
  /** Jours de conservation d'une photo bloquée (le temps d'une contestation). */
  blockedRetentionDays: number
  /** Jours de conservation du journal des décisions. */
  eventsRetentionDays: number
  /** Jours de conservation d'un signalement clos. */
  reportsRetentionDays: number
  /** Nombre de blocages qui déclenche l'alerte de récidive. */
  recidiveThreshold: number
  /** Durée par défaut d'un lien de partage, en jours. */
  shareDefaultDays: number
  /** Brique « contenus pédocriminels » : fermée tant que l'avocat n'a pas validé. */
  childSafetyEnabled: boolean
  /** Adresse qui reçoit alertes et signalements. */
  alertEmail: string
  /** Signalements acceptés par heure, par adresse IP. */
  reportsPerIpPerHour: number
  /** Signalements acceptés par heure, par lien. */
  reportsPerLinkPerHour: number
}

export const MODERATION_DEFAULTS: ModerationConfig = {
  blockedRetentionDays: 30,
  eventsRetentionDays: 365,
  reportsRetentionDays: 365,
  recidiveThreshold: 3,
  shareDefaultDays: 30,
  childSafetyEnabled: false,
  alertEmail: 'hello@tiroir.app',
  reportsPerIpPerHour: 5,
  reportsPerLinkPerHour: 20,
}

function intFrom(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (raw === undefined || raw.trim() === '') return fallback
  if (!/^\d+$/.test(raw.trim())) return fallback
  const n = Number(raw.trim())
  return n >= min && n <= max ? n : fallback
}

function boolFrom(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined) return fallback
  const v = raw.trim().toLowerCase()
  if (['1', 'true', 'on', 'oui'].includes(v)) return true
  if (['0', 'false', 'off', 'non'].includes(v)) return false
  return fallback
}

function emailFrom(raw: string | undefined, fallback: string): string {
  const v = raw?.trim()
  return v && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v : fallback
}

/** Lit les réglages ; une valeur absente ou invalide reprend la valeur par défaut. */
export function loadModerationConfig(env: Record<string, string | undefined>): ModerationConfig {
  const d = MODERATION_DEFAULTS
  return {
    blockedRetentionDays: intFrom(env.MODERATION_BLOCKED_RETENTION_DAYS, d.blockedRetentionDays, 1, 3650),
    eventsRetentionDays: intFrom(env.MODERATION_EVENTS_RETENTION_DAYS, d.eventsRetentionDays, 30, 3650),
    reportsRetentionDays: intFrom(env.MODERATION_REPORTS_RETENTION_DAYS, d.reportsRetentionDays, 30, 3650),
    recidiveThreshold: intFrom(env.MODERATION_RECIDIVE_THRESHOLD, d.recidiveThreshold, 1, 100),
    shareDefaultDays: intFrom(env.SHARE_DEFAULT_DAYS, d.shareDefaultDays, 1, 365),
    childSafetyEnabled: boolFrom(env.MODERATION_CHILD_SAFETY_ENABLED, d.childSafetyEnabled),
    alertEmail: emailFrom(env.MODERATION_ALERT_EMAIL, d.alertEmail),
    reportsPerIpPerHour: intFrom(env.MODERATION_REPORTS_PER_IP_PER_HOUR, d.reportsPerIpPerHour, 1, 1000),
    reportsPerLinkPerHour: intFrom(env.MODERATION_REPORTS_PER_LINK_PER_HOUR, d.reportsPerLinkPerHour, 1, 1000),
  }
}
