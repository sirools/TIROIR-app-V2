// Marché d'estimation de la valeur d'un objet : pays, devise et sites
// d'annonces où chercher des prix. Module pur (sans Deno ni Supabase),
// lu par estimate-value et testé par web/__tests__/valueMarket.test.ts.
//
// La région vient de l'app (réglage « Région d'estimation », par défaut
// celle du téléphone : mobile/src/i18n/region.ts). Sans région reconnue,
// on garde la France : c'est ce que font les versions de l'app qui
// n'envoient pas encore ce champ.

export type ValueMarket = {
  region: string
  /** Nom du pays en anglais, pour la consigne du modèle. */
  country: string
  /** Code ISO 4217. */
  currencyCode: string
  /** Ce qu'on range dans objects.value_currency : le symbole pour €, $ et £, le code sinon. */
  stored: string
  /** Sites d'annonces d'occasion à chercher en priorité. */
  marketplaces: string[]
}

const MARKETS: Record<string, Omit<ValueMarket, 'region'>> = {
  FR: { country: 'France', currencyCode: 'EUR', stored: '€', marketplaces: ['leboncoin', 'Vinted', 'Facebook Marketplace', 'eBay France'] },
  BE: { country: 'Belgium', currencyCode: 'EUR', stored: '€', marketplaces: ['2ememain', 'Vinted', 'Facebook Marketplace', 'eBay Belgium'] },
  LU: { country: 'Luxembourg', currencyCode: 'EUR', stored: '€', marketplaces: ['Luxbazar', 'Vinted', 'Facebook Marketplace', 'leboncoin'] },
  CH: { country: 'Switzerland', currencyCode: 'CHF', stored: 'CHF', marketplaces: ['Ricardo', 'Tutti', 'Anibis', 'Facebook Marketplace'] },
  DE: { country: 'Germany', currencyCode: 'EUR', stored: '€', marketplaces: ['Kleinanzeigen', 'Vinted', 'eBay Germany', 'Facebook Marketplace'] },
  AT: { country: 'Austria', currencyCode: 'EUR', stored: '€', marketplaces: ['willhaben', 'Vinted', 'eBay Austria', 'Facebook Marketplace'] },
  ES: { country: 'Spain', currencyCode: 'EUR', stored: '€', marketplaces: ['Wallapop', 'Vinted', 'Milanuncios', 'eBay Spain'] },
  PT: { country: 'Portugal', currencyCode: 'EUR', stored: '€', marketplaces: ['OLX Portugal', 'Vinted', 'CustoJusto', 'Facebook Marketplace'] },
  BR: { country: 'Brazil', currencyCode: 'BRL', stored: 'BRL', marketplaces: ['Mercado Livre', 'OLX Brasil', 'Enjoei', 'Facebook Marketplace'] },
  GB: { country: 'the United Kingdom', currencyCode: 'GBP', stored: '£', marketplaces: ['eBay UK', 'Vinted', 'Facebook Marketplace', 'Gumtree'] },
  US: { country: 'the United States', currencyCode: 'USD', stored: '$', marketplaces: ['eBay', 'Facebook Marketplace', 'Poshmark', 'Mercari'] },
  CA: { country: 'Canada', currencyCode: 'CAD', stored: 'CAD', marketplaces: ['Kijiji', 'Facebook Marketplace', 'eBay Canada', 'Poshmark Canada'] },
}

export const DEFAULT_REGION = 'FR'
export const VALUE_REGIONS = Object.keys(MARKETS)

/** Le marché d'une région (code ISO 3166, casse indifférente) ; la France sinon. */
export function marketFor(region: unknown): ValueMarket {
  const code = typeof region === 'string' ? region.trim().toUpperCase() : ''
  const key = code in MARKETS ? code : DEFAULT_REGION
  return { region: key, ...MARKETS[key] }
}

/** Langue de rédaction du résumé, en anglais pour la consigne du modèle. */
const LANGUAGE_NAMES: Record<string, string> = {
  fr: 'French',
  en: 'English',
  es: 'Spanish',
  de: 'German',
  'pt-BR': 'Brazilian Portuguese',
  'pt-PT': 'European Portuguese',
}

/** Langue du résumé : celle de l'app ; le français sans langue reconnue (anciennes versions). */
export function summaryLanguage(locale: unknown): string {
  const raw = typeof locale === 'string' ? locale.trim() : ''
  return LANGUAGE_NAMES[raw] ?? LANGUAGE_NAMES[raw.slice(0, 2).toLowerCase()] ?? LANGUAGE_NAMES.fr
}

export type ObjectForEstimate = {
  title: string
  description?: string | null
  attributes?: Record<string, unknown> | null
}

/** Ce qu'on sait de l'objet, une ligne par information. */
export function describeForEstimate(obj: ObjectForEstimate): string {
  const attrs = obj.attributes ?? {}
  const lines = [`Object: ${obj.title}`]
  const fields: [string, string][] = [
    ['brand', 'Brand'], ['model', 'Model'], ['category', 'Category'],
    ['color', 'Color'], ['condition', 'Condition'],
  ]
  for (const [key, label] of fields) {
    const v = attrs[key]
    if (typeof v === 'string' && v.trim()) lines.push(`${label}: ${v.trim()}`)
  }
  if (obj.description) lines.push(`Description: ${obj.description}`)
  return lines.join('\n')
}

/** Consigne du modèle : chercher sur le marché de la région, répondre dans sa devise. */
export function estimateSystemPrompt(market: ValueMarket, language: string): string {
  return `You are an expert in the second-hand market value of objects in ${market.country}.
Search for similar items for sale on ${market.marketplaces.join(', ')} and specialist sites in ${market.country}.
All prices are in ${market.currencyCode}. If a listing is in another currency, convert it to ${market.currencyCode}.
Return ONLY a valid JSON object with this structure:
{
  "market_value": <number, estimated median value in ${market.currencyCode}, NO symbol>,
  "value_min": <number, low value>,
  "value_max": <number, high value>,
  "currency": "${market.currencyCode}",
  "confidence": "low" | "medium" | "high",
  "sources": [
    { "site": "<site name>", "price": <number in ${market.currencyCode}>, "url": "<url or null>", "title": "<listing title>" }
  ],
  "summary": "<1-2 sentences in ${language} explaining the estimate>"
}
Return nothing but this JSON.`
}

export function estimateUserMessage(market: ValueMarket, objectDescription: string): string {
  return `Estimate the current second-hand market value of this object in ${market.country}, by searching for similar listings for sale:

${objectDescription}

Search ${market.marketplaces.join(', ')}. Return the requested JSON.`
}
