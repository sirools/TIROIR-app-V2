// Adresses des pages légales du site dans la langue de l'app. Le site sert
// le français sans préfixe et l'anglais, l'espagnol et l'allemand sous
// /en, /es, /de ; les autres langues de l'app (portugais) lisent l'anglais.
// Module pur, testé par web/__tests__/legalLinks.test.ts.

export type LegalPage = 'cgu' | 'privacy' | 'conditions-ventes'

const SITE = 'https://www.tiroir.app'
const SITE_LANGUAGES = ['en', 'es', 'de'] as const

function sitePrefix(language: string | undefined): string {
  const lang = (language ?? '').toLowerCase().split('-')[0]
  return lang === 'fr' ? '' : `/${(SITE_LANGUAGES as readonly string[]).includes(lang) ? lang : 'en'}`
}

export function legalUrl(page: LegalPage, language: string | undefined): string {
  return `${SITE}${sitePrefix(language)}/${page}`
}

/**
 * « Mon abonnement » sur le site, en passant par la connexion : déjà
 * connecté, on y arrive directement ; sinon après s'être identifié. Ouvrir
 * /abonnement sans session renverrait vers la page des prix.
 * Domaine sans www : celui où la session du site est ouverte.
 */
export function siteSubscriptionUrl(language: string | undefined): string {
  return `https://tiroir.app${sitePrefix(language)}/login?next=%2Fabonnement`
}
