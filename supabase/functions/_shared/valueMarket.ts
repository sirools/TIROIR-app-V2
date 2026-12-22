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

/**
 * Sites spécialisés par type d'objet, en plus des sites grand public du pays.
 * Sans eux, une pièce de créateur ou une porcelaine signée était comparée à
 * des annonces bon marché sans rapport, donc sous-estimée (22/12/2026).
 */
export const SPECIALISTS: readonly { kind: string; sites: string[] }[] = [
  { kind: 'luxury or designer fashion, bags, shoes', sites: ['Vestiaire Collective', 'Collector Square', 'The RealReal', 'Vinted'] },
  { kind: 'watches and fine jewellery', sites: ['Chrono24', 'Collector Square', 'Catawiki'] },
  { kind: 'antiques, art, porcelain, collectibles', sites: ['Proantic', 'Drouot', 'Interencheres', 'Catawiki', '1stDibs'] },
  { kind: 'design furniture and decoration', sites: ['Selency', 'Pamono', '1stDibs', 'Catawiki'] },
  { kind: 'musical instruments and audio gear', sites: ['Reverb', 'Audiofanzine', 'Thomann'] },
  { kind: 'cameras and lenses', sites: ['MPB', 'eBay'] },
]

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

/** Clés des fiches, dans toutes leurs formes (« Marque », « matière », « tat ») → le libellé envoyé. */
const FIELDS: [label: string, keys: string[]][] = [
  ['Brand', ['brand', 'marque']],
  ['Model', ['model', 'modele', 'modle']],
  ['Collection or edition', ['collection', 'edition', 'dition']],
  ['Category', ['category', 'categorie']],
  ['Size', ['size', 'taille']],
  ['Material', ['material', 'matiere', 'matire', 'materiau']],
  ['Color', ['color', 'couleur']],
  ['Year', ['year', 'annee', 'anne']],
  ['Condition', ['condition', 'etat', 'tat']],
]

const plainKey = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, '_')

/**
 * Ce qu'on sait de l'objet, une ligne par information. Seulement les champs
 * utiles au prix : ni numéro de série, ni emplacement, ni prix d'achat.
 */
export function describeForEstimate(obj: ObjectForEstimate): string {
  const attrs = new Map<string, string>()
  for (const [k, v] of Object.entries(obj.attributes ?? {})) {
    if (typeof v !== 'string' && typeof v !== 'number') continue
    const text = String(v).trim()
    if (text && !attrs.has(plainKey(k))) attrs.set(plainKey(k), text)
  }
  const lines = [`Object: ${obj.title}`]
  for (const [label, keys] of FIELDS) {
    const found = keys.map(k => attrs.get(k)).find(Boolean)
    if (found) lines.push(`${label}: ${found}`)
  }
  if (obj.description) lines.push(`Description: ${obj.description}`)
  return lines.join('\n')
}

/** Consigne du modèle : chercher sur le marché de la région, répondre dans sa devise. */
export function estimateSystemPrompt(market: ValueMarket, language: string): string {
  return `You are an expert in the second-hand market value of objects in ${market.country}.
Search for similar items for sale on ${market.marketplaces.join(', ')} and, depending on the object, on specialist sites:
${SPECIALISTS.map(x => `- ${x.kind}: ${x.sites.join(', ')}`).join('\n')}
How to estimate:
- First identify what the object is: brand or maker, model, collection, year. If the brand is a luxury or designer brand, or the maker is collected, search the matching specialist sites FIRST.
- Compare like with like: same brand and model first; failing that, same brand, same type of item, similar condition. Never mix in unbranded, mass-market, children's, counterfeit or "inspired by" items, nor spare parts.
- Never use the price of a new item in a shop as a second-hand price.
- Ignore outliers, then take the median of the comparable listings you actually found. Take the condition into account.
- List in "sources" only the comparable listings behind the estimate, never invented ones.
- "confidence" is "high" only with at least 3 listings of the same model, "medium" with at least 2 close comparables, otherwise "low". If you found no listing of the same model, say so in the summary and widen the range.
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

Search the specialist sites that fit this object, then ${market.marketplaces.join(', ')}. Return the requested JSON.`
}
