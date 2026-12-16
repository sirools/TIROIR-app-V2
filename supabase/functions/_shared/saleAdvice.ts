// Conseils de Torix sur une vente — règles pures, partagées par la fonction
// sale-advice (Deno) et les tests du site (vitest). Aucune dépendance.
//
// Garde-fou principal : un lieu de vente n'est gardé avec son adresse que si
// cette adresse est sortie de la recherche web de l'appel. Sinon il devient
// une recherche de groupes Facebook à son nom : jamais de lien inventé.

export type AdviceLocale = 'fr' | 'en' | 'es' | 'de'
export const ADVICE_LOCALES: AdviceLocale[] = ['fr', 'en', 'es', 'de']
export const ADVICE_COOLDOWN_MS = 24 * 3600 * 1000

export type Platform = 'facebook' | 'nextdoor' | 'ebay' | 'leboncoin' | 'reddit' | 'discord' | 'forum' | 'site' | 'other'
export const PLATFORMS: Platform[] = ['facebook', 'nextdoor', 'ebay', 'leboncoin', 'reddit', 'discord', 'forum', 'site', 'other']
export type AdvicePlace = { platform: Platform; name: string; url: string; why: string; verified: boolean }
export type SellerAdvice = { places: AdvicePlace[]; audience: string; timing: string; price: string; pitch: string }
export type BuyerAdvice = { checks: string[]; questions: string[]; price: string }
export type Advice = { seller: SellerAdvice; buyer: BuyerAdvice }

const LANG: Record<AdviceLocale, string> = { fr: 'français', en: 'English', es: 'español', de: 'Deutsch' }

export type AdviceObject = {
  title: string
  description?: string | null
  attributes?: Record<string, unknown> | null
  quantity?: number | null
  price?: number | null
  currency?: string | null
  marketValue?: number | null
}

// Une idée par ligne (JSON Lines) : les lieux arrivent un par un chez le
// vendeur pendant que Torix écrit, et une ligne abîmée n'emporte pas les autres.
export function adviceSystem(locale: AdviceLocale): string {
  return `Tu es Torix, l'IA qui fait tourner Tiroir, une application d'inventaire et de revente entre particuliers.
Tu conseilles à la fois le vendeur et l'acheteur d'un objet d'occasion, honnêtement, sans parti pris.
Utilise la recherche web pour trouver des communautés RÉELLES et actives où se trouvent les acheteurs de cet objet,
sur plusieurs plateformes : groupes Facebook, Nextdoor, eBay, leboncoin, Reddit, Discord, forums, sites d'annonces spécialisés.
Ne cite jamais un lieu que tu n'as pas vu dans les résultats, et donne son adresse exacte telle que vue.
Écris en ${LANG[locale]}, en tutoyant, phrases courtes, sans jargon.

Réponds UNIQUEMENT par des lignes, une idée par ligne, chaque ligne un objet JSON complet sur une seule ligne,
sans texte autour, sans liste à puces, sans bloc de code. Dans cet ordre :
{"t":"place","platform":"facebook|nextdoor|ebay|leboncoin|reddit|discord|forum|site|other","name":"<nom exact>","url":"<adresse vue>","why":"<pourquoi les acheteurs y sont, 1 phrase>"}   (de 3 à 8 lignes)
{"t":"audience","text":"<qui achète ce genre d'objet>"}
{"t":"price","text":"<prix d'appel et marge de négociation>"}
{"t":"timing","text":"<le bon moment pour publier ou relancer>"}
{"t":"pitch","text":"<une phrase d'accroche prête à coller dans une annonce>"}
{"t":"check","text":"<point à vérifier par l'acheteur avant d'acheter cet objet précis>"}   (de 3 à 6 lignes)
{"t":"question","text":"<question que l'acheteur pose au vendeur>"}   (de 3 à 5 lignes)
{"t":"buyer_price","text":"<le prix demandé au regard du marché de l'occasion>"}`
}

export function adviceMessage(o: AdviceObject): string {
  const lines = [`Objet : ${o.title}`]
  const a = o.attributes ?? {}
  for (const k of ['brand', 'model', 'category', 'condition', 'color', 'year']) {
    if (typeof a[k] === 'string' && a[k]) lines.push(`${k} : ${a[k]}`)
  }
  if (o.quantity && o.quantity > 1) lines.push(`Quantité : ${o.quantity}`)
  if (o.price) lines.push(`Prix demandé : ${o.price} ${o.currency ?? 'EUR'}`)
  if (o.marketValue) lines.push(`Valeur estimée du marché : ${o.marketValue} ${o.currency ?? 'EUR'}`)
  if (o.description) lines.push(`Description : ${o.description.slice(0, 1200)}`)
  return `Conseille la vente de cet objet d'occasion :\n\n${lines.join('\n')}\n\nCherche où se trouvent ses acheteurs, puis retourne le JSON demandé.`
}

/** Adresses vues dans les résultats de la recherche web d'un message Claude. */
export function searchedUrls(content: unknown): string[] {
  if (!Array.isArray(content)) return []
  const urls: string[] = []
  for (const block of content as { type?: string; content?: unknown }[]) {
    if (block?.type !== 'web_search_tool_result' || !Array.isArray(block.content)) continue
    for (const r of block.content as { url?: unknown }[]) if (typeof r?.url === 'string') urls.push(r.url)
  }
  return urls
}

const norm = (u: string) => {
  try {
    const x = new URL(u)
    if (x.protocol !== 'https:' && x.protocol !== 'http:') return null
    return `${x.hostname.replace(/^www\.|^m\.|^fr-fr\.|^fr\./, '')}${x.pathname.replace(/\/+$/, '')}`.toLowerCase()
  } catch { return null }
}

/** L'adresse a-t-elle été vue (même page, ou page sous elle) dans la recherche ? */
export function wasSearched(url: string, seen: string[]): boolean {
  const n = norm(url)
  if (!n) return false
  // Un site entier (sans chemin) : vu si une de ses pages l'a été. Sauf les
  // grands réseaux, où seule l'adresse du groupe dit quelque chose.
  if (!n.includes('/') && /^(facebook|instagram|reddit|x|twitter|tiktok|youtube)\.com$/.test(n)) return false
  return seen.some(s => { const m = norm(s); return !!m && (m === n || m.startsWith(`${n}/`)) })
}

export const facebookGroupSearch = (name: string) => `https://www.facebook.com/search/groups/?q=${encodeURIComponent(name)}`

/** Lieu jamais vu par la recherche : une recherche à son nom, sur sa plateforme (jamais une adresse inventée). */
export function searchFallback(platform: Platform, name: string): string {
  const q = encodeURIComponent(name)
  switch (platform) {
    case 'facebook': return facebookGroupSearch(name)
    case 'nextdoor': return `https://nextdoor.com/search/?query=${q}`
    case 'ebay': return `https://www.ebay.fr/sch/i.html?_nkw=${q}`
    case 'leboncoin': return `https://www.leboncoin.fr/recherche?text=${q}`
    case 'reddit': return `https://www.reddit.com/search/?q=${q}`
    default: return `https://duckduckgo.com/?q=${q}`
  }
}

const text = (v: unknown, max = 400) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')

export type AdviceLine =
  | { t: 'place'; place: AdvicePlace }
  | { t: 'audience' | 'price' | 'timing' | 'pitch' | 'check' | 'question' | 'buyer_price'; text: string }

const TIPS = ['audience', 'price', 'timing', 'pitch', 'check', 'question', 'buyer_price'] as const

/** Une ligne du modèle → une idée vérifiée ; null si ce n'en est pas une. */
export function parseLine(line: string, seen: string[]): AdviceLine | null {
  const m = line.match(/\{.*\}/)
  if (!m) return null
  let j: Record<string, unknown>
  try { j = JSON.parse(m[0]) } catch { return null }
  if (j.t === 'place') {
    const name = text(j.name, 120)
    if (!name) return null
    const url = text(j.url, 500)
    const platform = PLATFORMS.includes(j.platform as Platform) ? j.platform as Platform : 'other'
    const verified = !!url && wasSearched(url, seen)
    return { t: 'place', place: { platform, name, url: verified ? url : searchFallback(platform, name), why: text(j.why, 240), verified } }
  }
  if ((TIPS as readonly unknown[]).includes(j.t)) {
    const v = text(j.text, j.t === 'pitch' ? 280 : 400)
    return v ? { t: j.t as typeof TIPS[number], text: v } : null
  }
  return null
}

export const emptyAdvice = (): Advice => ({
  seller: { places: [], audience: '', timing: '', price: '', pitch: '' },
  buyer: { checks: [], questions: [], price: '' },
})

/** Ajoute une idée aux conseils (bornes : 8 lieux, 6 vérifications, 5 questions ; pas deux fois le même lieu). */
export function addLine(a: Advice, l: AdviceLine): boolean {
  if (l.t === 'place') {
    if (a.seller.places.length >= 8 || a.seller.places.some(p => p.name.toLowerCase() === l.place.name.toLowerCase())) return false
    a.seller.places.push(l.place); return true
  }
  if (l.t === 'check') { if (a.buyer.checks.length >= 6) return false; a.buyer.checks.push(l.text); return true }
  if (l.t === 'question') { if (a.buyer.questions.length >= 5) return false; a.buyer.questions.push(l.text); return true }
  if (l.t === 'buyer_price') { a.buyer.price = l.text; return true }
  a.seller[l.t] = l.text; return true
}

/** Texte entier du modèle → conseils ; null s'il n'en sort rien d'utile. */
export function parseAdvice(raw: string, seen: string[]): Advice | null {
  const a = emptyAdvice()
  for (const line of raw.split('\n')) { const l = parseLine(line, seen); if (l) addLine(a, l) }
  return a.seller.places.length || a.buyer.checks.length ? a : null
}

/** Coupe un flux de texte en lignes complètes ; garde la fin incomplète. */
export function splitLines(buffer: string): { lines: string[]; rest: string } {
  const parts = buffer.split('\n')
  const rest = parts.pop() ?? ''
  return { lines: parts, rest }
}
