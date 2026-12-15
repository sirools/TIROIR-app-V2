// Textes de la page « Tiroir pour les assureurs » (/assureurs), dans les
// quatre langues du site. Section à part : seule cette page la charge.
import { useCopy } from '..'
import type { Locale } from '../../lib/localeRouting'
import fr, { type AssureursCopy } from './fr'
import en from './en'
import es from './es'
import de from './de'

export const ASSUREURS_COPY: Record<Locale, AssureursCopy> = { fr, en, es, de }

export function useAssureursCopy(): { t: AssureursCopy; locale: Locale } {
  const { locale } = useCopy()
  return { t: ASSUREURS_COPY[locale], locale }
}

export type { AssureursCopy }
