// Adresses des pages légales du site dans la langue de l'app. Le site sert
// le français sans préfixe et l'anglais, l'espagnol et l'allemand sous
// /en, /es, /de ; les autres langues de l'app (portugais) lisent l'anglais.
// Module pur, testé par web/__tests__/legalLinks.test.ts.

export type LegalPage = 'cgu' | 'privacy' | 'conditions-ventes'

const SITE = 'https://www.tiroir.app'
const SITE_LANGUAGES = ['en', 'es', 'de'] as const

export function legalUrl(page: LegalPage, language: string | undefined): string {
  const lang = (language ?? '').toLowerCase().split('-')[0]
  const prefix = lang === 'fr' ? '' : `/${(SITE_LANGUAGES as readonly string[]).includes(lang) ? lang : 'en'}`
  return `${SITE}${prefix}/${page}`
}
