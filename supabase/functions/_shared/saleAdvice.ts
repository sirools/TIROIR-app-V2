// Conseils de Torix sur une vente — règles pures, partagées par la fonction
// sale-advice (Deno) et les tests du site (vitest). Aucune dépendance.
//
// Garde-fou principal : un lieu de vente n'est gardé avec son adresse que si
// cette adresse est sortie de la recherche web de l'appel. Sinon il devient
// une recherche de groupes Facebook à son nom : jamais de lien inventé.

export type AdviceLocale = 'fr' | 'en' | 'es' | 'de'
export const ADVICE_LOCALES: AdviceLocale[] = ['fr', 'en', 'es', 'de']
export const ADVICE_COOLDOWN_MS = 24 * 3600 * 1000

export type AdvicePlace = { name: string; url: string; why: string; verified: boolean }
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

export function adviceSystem(locale: AdviceLocale): string {
  return `Tu es Torix, la voix de Tiroir, une application d'inventaire et de revente entre particuliers.
Tu conseilles à la fois le vendeur et l'acheteur d'un objet d'occasion, honnêtement, sans parti pris.
Utilise la recherche web pour trouver des communautés RÉELLES et actives où se trouvent les acheteurs de cet objet :
groupes Facebook, forums, sites d'annonces spécialisés, subreddits. Ne cite jamais un lieu que tu n'as pas vu dans les résultats.
Écris en ${LANG[locale]}, en tutoyant, phrases courtes, sans jargon.
Retourne UNIQUEMENT un JSON valide :
{
  "seller": {
    "places": [ { "name": "<nom exact du groupe ou du site>", "url": "<adresse vue dans les résultats>", "why": "<pourquoi les acheteurs y sont, 1 phrase>" } ],
    "audience": "<qui achète ce genre d'objet, 1-2 phrases>",
    "timing": "<le bon moment pour publier ou relancer, 1 phrase>",
    "price": "<conseil de prix : prix d'appel, marge de négociation, 1-2 phrases>",
    "pitch": "<une phrase d'accroche prête à coller dans une annonce>"
  },
  "buyer": {
    "checks": ["<point à vérifier avant d'acheter cet objet précis>"],
    "questions": ["<question à poser au vendeur>"],
    "price": "<le prix demandé au regard du marché de l'occasion, 1-2 phrases>"
  }
}
De 3 à 6 lieux, de 3 à 6 vérifications, de 3 à 5 questions. Rien d'autre que ce JSON.`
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

const text = (v: unknown, max = 400) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const list = (v: unknown, n: number) => (Array.isArray(v) ? v.map(x => text(x, 240)).filter(Boolean).slice(0, n) : [])

/** Réponse du modèle → conseils propres ; null si inutilisable. */
export function parseAdvice(raw: string, seen: string[]): Advice | null {
  const m = raw.match(/\{[\s\S]*\}/)
  if (!m) return null
  let j: { seller?: Record<string, unknown>; buyer?: Record<string, unknown> }
  try { j = JSON.parse(m[0]) } catch { return null }
  const s = j.seller ?? {}, b = j.buyer ?? {}
  const places: AdvicePlace[] = []
  for (const p of (Array.isArray(s.places) ? s.places : []) as Record<string, unknown>[]) {
    const name = text(p?.name, 120)
    if (!name) continue
    const url = text(p?.url, 500)
    const verified = !!url && wasSearched(url, seen)
    places.push({ name, url: verified ? url : facebookGroupSearch(name), why: text(p?.why, 240), verified })
    if (places.length === 6) break
  }
  const advice: Advice = {
    seller: { places, audience: text(s.audience), timing: text(s.timing), price: text(s.price), pitch: text(s.pitch, 280) },
    buyer: { checks: list(b.checks, 6), questions: list(b.questions, 5), price: text(b.price) },
  }
  return places.length || advice.buyer.checks.length ? advice : null
}
