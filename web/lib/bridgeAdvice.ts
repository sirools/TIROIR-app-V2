// lib/bridgeAdvice.ts — où vendre cette pièce ? La plateforme conseillée,
// selon le type de l'objet d'abord, le métier du vendeur ensuite.
//
// L'objet passe avant le métier : une veste vendue par un musicien va sur
// Vinted, pas sur Reverb. Le métier départage pour les meubles et la
// décoration, et sert de repli quand le type n'est pas reconnu. Classement
// validé par le fondateur le 21/12/2026. Sans modèle d'IA ni requête.
//
// Un classement par pays (RANKINGS). Seule la France est décidée : ailleurs
// (Espagne, Grande-Bretagne, Allemagne…), aucun conseil et les deux ponts
// d'avant, Vinted et Vestiaire Collective. Pour ouvrir un pays : une entrée
// dans RANKINGS, décidée par le fondateur, et ses adresses de dépôt.
//
// Ce n'est qu'un conseil : les autres plateformes restent proposées.
// pap.fr est écarté (immobilier seulement) ; eBay a son propre bloc
// (lib/channels) et n'est pas encore ouvert à tous.
import { BRIDGES, type Bridge } from './bridges'
import { suggestCategory } from './listing'
import { familyOf, type Persona } from './personas'

/** Un pont suivi par Tiroir, ou Leboncoin (annonce préparée à part, Pro et Business). */
export type SaleTarget = Bridge | 'leboncoin'

export const SALE_TARGETS: readonly SaleTarget[] = [...BRIDGES, 'leboncoin']

export type ObjectKind = 'fashion' | 'home' | 'music' | 'device' | 'equipment' | 'leisure'

/** Les rubriques de lib/listing.ts, ramenées aux types qui changent le conseil. */
const KIND_OF: Record<string, ObjectKind> = {
  'Vêtements': 'fashion', 'Chaussures': 'fashion', 'Accessoires & Bagagerie': 'fashion', 'Montres & Bijoux': 'fashion',
  'Ameublement': 'home', 'Décoration': 'home', 'Arts de la table': 'home',
  'Instruments de musique': 'music',
  'Photo, audio & vidéo': 'device', 'Téléphones & Objets connectés': 'device', 'Ordinateurs': 'device',
  'Tablettes & Liseuses': 'device', 'Consoles': 'device',
  'Bricolage': 'equipment', 'Vélos': 'equipment', 'Électroménager': 'equipment', 'Jardin & Plantes': 'equipment',
  'Sport & Plein air': 'equipment', 'Collection': 'equipment',
  'Livres': 'leisure', 'CD - Musique': 'leisure', 'Jeux & Jouets': 'leisure', 'Équipement bébé': 'leisure',
}

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Matériel de musique que les rubriques rangeraient ailleurs (« table de mixage » est un meuble pour elles). */
const MUSIC = /\b(?:instruments? de musique|amplis? (?:de |a )?(?:guitare|basse)|pedales? d.effets?|tables? de mixage|boites? a rythmes?)\b/

/**
 * Le type de l'objet : sa catégorie si elle est connue, sinon son titre. La
 * description n'est pas lue : trop bavarde, elle citerait d'autres objets.
 */
export function objectKind(category: string | null, title: string | null): ObjectKind | null {
  for (const text of [category, title]) {
    if (!text) continue
    if (MUSIC.test(plain(text))) return 'music'
    const found = suggestCategory(text)
    if (found && KIND_OF[found]) return KIND_OF[found]
  }
  return null
}

/**
 * Les maisons et créateurs de luxe, tels qu'on les écrit sur une fiche. Une
 * pièce de mode de ces marques part d'abord sur Vestiaire Collective
 * (décision du fondateur, 22/12/2026) ; les autres, d'abord sur Vinted.
 * Mots entiers seulement, dans la marque puis dans le titre. Pas les noms qui
 * sont aussi des mots courants (« Coach », « Theory ») : ils tromperaient.
 */
const LUXURY = [
  'acne studios', 'alaia', 'alexander mcqueen', 'ami paris', 'balenciaga', 'balmain', 'bottega veneta', 'burberry', 'cartier', 'casablanca paris',
  'celine', 'chanel', 'chloe', 'christian dior', 'christian louboutin', 'comme des garcons', 'courreges', 'dior', 'dolce ?(?:&|et|and)? ?gabbana',
  'dries van noten', 'fendi', 'ferragamo', 'givenchy', 'goyard', 'gucci', 'hermes', 'isabel marant', 'issey miyake', 'jacquemus',
  'jean paul gaultier', 'jil sander', 'jimmy choo', 'kenzo', 'lanvin', 'lemaire', 'loewe', 'loro piana', 'louboutin', 'louis vuitton',
  'maison margiela', 'manolo blahnik', 'margiela', 'marine serre', 'marni', 'miu miu', 'moncler', 'moschino', 'mugler', 'off-white', 'paco rabanne',
  'prada', 'raf simons', 'rick owens', 'rolex', 'saint laurent', 'sonia rykiel', 'stella mccartney', 'the row', 'thierry mugler', 'tom ford',
  'valentino', 'versace', 'vivienne westwood', 'yohji yamamoto', 'yves saint laurent', 'ysl', 'yves salomon',
]
const LUXURY_RE = new RegExp(`(?<![a-z0-9])(?:${LUXURY.join('|')})(?![a-z0-9])`)

export const isLuxury = (brand: string | null | undefined, title: string | null | undefined): boolean =>
  [brand, title].some(text => !!text && LUXURY_RE.test(plain(text)))

type Ranking = {
  /** Toutes les plateformes proposées dans ce pays. */
  offered: readonly SaleTarget[]
  /** Les métiers de la décoration, pour qui `homeTrade` remplace `byKind.home`. */
  decorTrades: readonly Persona[]
  homeTrade: SaleTarget[]
  byKind: Record<ObjectKind, SaleTarget[]>
  /** Mode d'une marque de luxe : remplace `byKind.fashion`. */
  luxuryFashion: SaleTarget[]
  /** Type d'objet inconnu : le métier décide ; à défaut, `fallback`. */
  byPersona: Partial<Record<Persona, SaleTarget[]>>
  fallback: SaleTarget[]
}

const FRANCE: Ranking = {
  offered: SALE_TARGETS,
  decorTrades: ['brocanteur', 'antiquaire', 'decoratrice'],
  homeTrade: ['selency', 'leboncoin'],
  byKind: {
    fashion: ['vinted', 'vestiaire_collective'],
    home: ['leboncoin', 'selency'],
    music: ['reverb', 'leboncoin'],
    device: ['leboncoin', 'vinted'],
    equipment: ['leboncoin'],
    leisure: ['vinted', 'leboncoin'],
  },
  luxuryFashion: ['vestiaire_collective', 'vinted'],
  byPersona: {
    costumiere: ['vinted', 'vestiaire_collective'],
    brocanteur: ['selency', 'leboncoin'],
    antiquaire: ['selency', 'leboncoin'],
    decoratrice: ['selency', 'leboncoin'],
    musicien: ['reverb', 'leboncoin'],
    photographe: ['leboncoin'],
    videaste: ['leboncoin'],
    artisan: ['leboncoin'],
    mecano: ['leboncoin'],
    cuisinier: ['leboncoin'],
    famille: ['vinted', 'leboncoin'],
  },
  fallback: ['leboncoin', 'vinted'],
}

/** Les pays dont le classement est décidé (code ISO à deux lettres). */
export const RANKINGS: Partial<Record<string, Ranking>> = { FR: FRANCE }

/** Pays sans classement : les ponts d'avant le conseil, dans le même ordre. */
export const DEFAULT_TARGETS: readonly SaleTarget[] = ['vinted', 'vestiaire_collective']

/** Les départements d'outre-mer ont leur propre code dans les adresses de connexion : c'est la France. */
const OVERSEAS_FRANCE = ['GP', 'MQ', 'GF', 'RE', 'YT']

const countryCode = (raw: unknown): string | null => {
  const c = typeof raw === 'string' ? raw.trim().toUpperCase() : ''
  if (!/^[A-Z]{2}$/.test(c)) return null
  return OVERSEAS_FRANCE.includes(c) ? 'FR' : c
}

/**
 * Le pays du vendeur : celui qu'il a déclaré pour facturer, sinon celui
 * d'où il se connecte. Jamais la langue de la page (un vendeur en France
 * peut lire Tiroir en anglais). Inconnu : null, donc aucun conseil.
 */
export const sellerCountry = (declared: unknown, visit: unknown): string | null => countryCode(declared) ?? countryCode(visit)

/** Le pays de connexion, posé par Vercel sur chaque requête ; lu pour cette page, jamais enregistré. */
export function visitCountry(req: { headers: Record<string, string | string[] | undefined> }): string | null {
  const raw = req.headers['x-vercel-ip-country']
  return countryCode(Array.isArray(raw) ? raw[0] : raw)
}

/**
 * Les plateformes conseillées, la meilleure d'abord. Vide si Tiroir n'a pas
 * d'avis : pays sans classement, ou profil de santé et objet inconnu.
 */
export function adviseTargets(input: { category: string | null; title: string | null; persona: string | null; country: string | null; brand?: string | null }): SaleTarget[] {
  const ranking = RANKINGS[input.country ?? '']
  if (!ranking) return []
  const kind = objectKind(input.category, input.title)
  if (kind === 'home' && (ranking.decorTrades as readonly string[]).includes(input.persona ?? '')) return ranking.homeTrade
  // Une marque de luxe sans type reconnu, chez un styliste, est une pièce de mode.
  const luxury = isLuxury(input.brand, input.title)
  if (luxury && (kind === 'fashion' || (!kind && input.persona === 'costumiere'))) return ranking.luxuryFashion
  if (kind) return ranking.byKind[kind]
  if (familyOf(input.persona) === 'health') return []
  return ranking.byPersona[input.persona as Persona] ?? ranking.fallback
}

/** Les plateformes proposées dans ce pays, les conseillées en tête. */
export function offeredTargets(country: string | null, advised: readonly SaleTarget[]): SaleTarget[] {
  const offered = RANKINGS[country ?? '']?.offered ?? DEFAULT_TARGETS
  return [...advised, ...offered.filter(t => !advised.includes(t))]
}

/**
 * Le bouton Leboncoin, mis en avant à part (Pro et Business) : seulement si
 * Tiroir n'a pas de meilleur conseil. Sinon Leboncoin reste proposé avec les
 * autres plateformes, à sa place. `bridge` null : pièce partie, ou sans avis.
 */
export const highlightLeboncoin = (bridge: { advised: readonly SaleTarget[] } | null): boolean =>
  !bridge || bridge.advised.length === 0 || bridge.advised.includes('leboncoin')
