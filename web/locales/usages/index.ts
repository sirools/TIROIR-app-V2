// Textes des pages d'entrée par cible (/pour/<cible>), dans les quatre
// langues du site. Section à part : seules ces pages la chargent.
import { useCopy } from '..'
import type { Locale } from '../../lib/localeRouting'
import fr, { type UsagesCopy } from './fr'
import en from './en'
import es from './es'
import de from './de'

// Portugais : homepage seule (LOCALE_PATHS), ces pages renvoient vers l'anglais.
export const USAGES_COPY: Record<Locale, UsagesCopy> = { fr, en, es, de, pt: en }

export function useUsagesCopy(): { t: UsagesCopy; locale: Locale } {
  const { locale } = useCopy()
  return { t: USAGES_COPY[locale], locale }
}

export type { UsagesCopy }
