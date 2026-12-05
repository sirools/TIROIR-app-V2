// Pages d'entrée par cible : tiroir.app/pour/<cible>, une par flyer de la
// série de décembre 2026, pour les campagnes Instagram (une campagne par
// cible). Une seule page modèle (pages/pour/[cible].tsx) ; textes dans
// design/i18n/site/<langue>.json (section « usages »), images dans
// public/usages/<cible>.jpg. Module sans dépendance, lu par le routage des
// langues (lib/localeRouting.ts) et testé à part.

/** Les cibles, dans l'ordre des flyers. La clé est l'adresse et le nom de l'image. */
export const USAGES = [
  'brocanteur', 'reparateur', 'costumiere', 'videaste', 'mecano', 'cuisinier',
  'famille', 'musicien', 'decoratrice', 'agriculteur', 'ecole', 'designeuse',
] as const

export type Usage = (typeof USAGES)[number]

export const isUsage = (v: unknown): v is Usage => (USAGES as readonly unknown[]).includes(v)

/** Préfixe des pages d'entrée ; « /pour » seul liste les cibles. */
export const USAGES_PATH = '/pour'

export const usagePath = (u: Usage) => `${USAGES_PATH}/${u}`

/**
 * Les pages sont-elles indexées par les moteurs de recherche ? Si non
 * (pages réservées aux campagnes), elles portent « noindex » et sortent de
 * public/sitemap.xml (le test usages.test.ts vérifie l'accord des deux).
 */
export const USAGES_INDEXED = true

/** Dimensions des images (celles des flyers), jamais agrandies à l'écran. */
export const USAGE_IMAGE = { width: 1024, height: 576 } as const

/**
 * Profil d'inscription proposé d'office pour une cible (lib/personas.ts) :
 * le tableau de bord de l'app en dépend. Sans équivalent, rien n'est choisi.
 */
export const USAGE_PERSONA: Partial<Record<Usage, string>> = {
  brocanteur: 'brocanteur',
  reparateur: 'artisan',
  costumiere: 'costumiere',
  videaste: 'videaste',
  mecano: 'mecano',
  cuisinier: 'cuisinier',
  famille: 'famille',
  musicien: 'musicien',
  decoratrice: 'decoratrice',
}

/** Campagne Instagram d'une cible (utm_campaign), lue par la page Marketing. */
export const usageCampaign = (u: Usage) => `usage-${u}`
