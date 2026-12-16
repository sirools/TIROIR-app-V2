// Textes de l'espace étudiant (/etudiants) : français seulement, quelle que
// soit la langue de la requête — la première promotion est à Dijon, et le
// fondateur a décidé de ne pas traduire cet espace (01/12/2026).
import fr, { type StudentsCopy } from './fr'

export function useStudentsCopy(): { t: StudentsCopy } {
  return { t: fr }
}

export type { StudentsCopy }
