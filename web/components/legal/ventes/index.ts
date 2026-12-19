// Corps des conditions des ventes par langue. Le français fait foi ; les
// autres langues en sont des traductions, signalées en tête de page.
import type { ComponentType } from 'react'
import type { Locale } from '../../../lib/localeRouting'
import FrBody from './FrBody'
import EnBody from './EnBody'
import DeBody from './DeBody'
import EsBody from './EsBody'

export { SALES_TERMS_UPDATED } from './terms'

export const SALES_TERMS_BODIES: Record<Locale, ComponentType> = {
  fr: FrBody, en: EnBody, de: DeBody, es: EsBody,
  // Portugais : homepage seule (LOCALE_PATHS), cette page renvoie vers l'anglais.
  pt: EnBody,
}
