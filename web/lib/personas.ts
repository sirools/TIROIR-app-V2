// Les profils proposés à l'inscription, rangés par familles. La liste
// n'est pas exhaustive : « autre » mène au profil de base. Le profil ne
// sert qu'à choisir les cartes du tableau de bord (lib/dashboard.ts) ; il
// est gardé dans profiles.persona et se change dans « Profil ».
//
// Santé : plus proposé à l'inscription ni ailleurs (chantier RGPD, déc.
// 2026). Un inventaire lié à des patients relève des données de santé
// (hébergement certifié HDS), que Tiroir n'offre pas. La famille reste
// dans la liste pour les comptes qui l'avaient déjà choisie : ils la
// voient encore dans « Profil », avec le contact de l'offre Business.

export const PERSONA_FAMILIES = [
  { key: 'home', personas: ['particulier', 'collectionneur', 'famille'] },
  { key: 'creation', personas: ['costumiere', 'decoratrice', 'videaste', 'photographe', 'musicien'] },
  { key: 'trades', personas: ['mecano', 'artisan', 'cuisinier'] },
  { key: 'commerce', personas: ['brocanteur', 'antiquaire', 'revendeur'] },
  { key: 'health', personas: ['infirmiere_coordinatrice', 'chirurgien', 'service_hospitalier'] },
  { key: 'other', personas: ['autre'] },
] as const

export type PersonaFamily = (typeof PERSONA_FAMILIES)[number]['key']
export type Persona = (typeof PERSONA_FAMILIES)[number]['personas'][number]

export const PERSONAS: readonly Persona[] = PERSONA_FAMILIES.flatMap(f => [...f.personas])

export const isPersona = (v: unknown): v is Persona => (PERSONAS as readonly unknown[]).includes(v)

export function familyOf(persona: string | null | undefined): PersonaFamily | null {
  return PERSONA_FAMILIES.find(f => (f.personas as readonly string[]).includes(persona ?? ''))?.key ?? null
}

/** Profils de santé : un contact pour l'offre Business, pas d'inventaire lié à des patients. */
export const needsBusinessContact = (persona: string | null | undefined) => familyOf(persona) === 'health'

/** Familles hors offre publique : affichées seulement si le profil en vient déjà. */
const HIDDEN_FAMILIES: readonly PersonaFamily[] = ['health']

/** Familles proposées dans le choix du profil (inscription, accueil, « Profil »). */
export function offeredFamilies(current: string | null | undefined) {
  const own = familyOf(current)
  return PERSONA_FAMILIES.filter(f => !HIDDEN_FAMILIES.includes(f.key) || f.key === own)
}

/** Profil qu'une nouvelle inscription peut enregistrer. */
export const isOfferedPersona = (v: unknown): v is Persona =>
  isPersona(v) && !HIDDEN_FAMILIES.includes(familyOf(v) as PersonaFamily)
