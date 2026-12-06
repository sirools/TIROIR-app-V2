// Qui gère quoi dans l'espace étudiant (/admin/etudiants).
//
//   - admin du back-office : tout (interrupteur, promotions, quotas,
//     plafond, purge, responsables) ;
//   - responsable de promotion (enseignant, ex. Antoine Pernet) : ses
//     promotions seulement. Il crée ses groupes, active ou désactive leurs
//     codes et celui de la promotion, avance la date de fin. Il ne touche
//     ni aux quotas, ni au plafond (l'argent), ni à l'interrupteur, ni à la
//     purge. Il ne voit aucun nom ni aucune adresse d'étudiant.
//
// Un responsable est une adresse de student_cohort_managers, comparée à
// l'adresse CONFIRMÉE du compte (comme MARKETING_EMAILS) : un admin peut
// l'ajouter avant même que le compte existe. Module sans dépendance Next.

export type StudentsAccess = {
  isAdmin: boolean
  /** Promotions gérées ; null = toutes (admin). */
  cohortIds: string[] | null
}

export type StudentsAction =
  | 'enable' | 'create' | 'update' | 'purge' | 'addManager' | 'removeManager'
  | 'activate' | 'createGroup' | 'activateGroup' | 'shortenEnd'

/** Réservé aux admins : l'argent, l'interrupteur, la suppression, les droits. */
const ADMIN_ONLY: readonly StudentsAction[] = ['enable', 'create', 'update', 'purge', 'addManager', 'removeManager']

export function hasStudentsAccess(a: StudentsAccess | null): a is StudentsAccess {
  return !!a && (a.isAdmin || (a.cohortIds?.length ?? 0) > 0)
}

/** L'action est-elle permise, sur cette promotion ? */
export function canDo(a: StudentsAccess | null, action: StudentsAction, cohortId?: string | null): boolean {
  if (!hasStudentsAccess(a)) return false
  if (a.isAdmin) return true
  if (ADMIN_ONLY.includes(action)) return false
  return !!cohortId && (a.cohortIds ?? []).includes(cohortId)
}

/** Adresse de responsable telle qu'elle est enregistrée, ou null. */
export function normalizeManagerEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const email = raw.trim().toLowerCase()
  return email.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? email : null
}

/** Adresse confirmée du compte, seule à valoir pour un responsable. */
export function confirmedEmail(user: { email?: string | null; email_confirmed_at?: string | null } | null): string | null {
  if (!user?.email || !user.email_confirmed_at) return null
  return normalizeManagerEmail(user.email)
}

/**
 * Nouvelle date de fin demandée par un responsable : il peut l'avancer
 * (fermer plus tôt), jamais la repousser — la durée d'ouverture engage le
 * budget et la conservation des données, elle reste à l'admin.
 */
export function canShortenEnd(current: string, requested: string, now = new Date()): boolean {
  const cur = new Date(current).getTime()
  const req = new Date(requested).getTime()
  return Number.isFinite(cur) && Number.isFinite(req) && req <= cur && req >= now.getTime()
}

/** Nom de groupe : 1 à 60 caractères. */
export function normalizeGroupName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const name = raw.trim().replace(/\s+/g, ' ')
  return name.length >= 1 && name.length <= 60 ? name : null
}
