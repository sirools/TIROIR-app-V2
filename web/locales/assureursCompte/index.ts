// Textes du partage avec un assureur, côté assuré (/mon-compte/assureurs et
// ses e-mails), dans les quatre langues du site. Section à part : seules
// cette page, le lien de « Mon compte » et les e-mails la chargent.
import { useCopy } from '..'
import type { Locale } from '../../lib/localeRouting'
import fr, { type AssureursCompteCopy } from './fr'
import en from './en'
import es from './es'
import de from './de'

export const ASSUREURS_COMPTE_COPY: Record<Locale, AssureursCompteCopy> = { fr, en, es, de }

export function useAssureursCompteCopy(): { t: AssureursCompteCopy; locale: Locale } {
  const { locale } = useCopy()
  return { t: ASSUREURS_COMPTE_COPY[locale], locale }
}

export type { AssureursCompteCopy }
