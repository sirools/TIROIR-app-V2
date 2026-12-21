// lib/bridgeAdvice.ts — où vendre cette pièce ? La plateforme conseillée,
// selon le type de l'objet d'abord, le métier du vendeur ensuite.
//
// L'objet passe avant le métier : une veste vendue par un musicien va sur
// Vinted, pas sur Reverb. Le métier départage pour les meubles et la
// décoration, et sert de repli quand le type n'est pas reconnu. Classement
// validé par le fondateur le 21/12/2026. Sans modèle d'IA ni requête.
//
// Ce n'est qu'un conseil : toutes les plateformes restent proposées.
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

const DECOR_TRADES: readonly string[] = ['brocanteur', 'antiquaire', 'decoratrice'] satisfies Persona[]

const BY_KIND: Record<Exclude<ObjectKind, 'home'>, SaleTarget[]> = {
  fashion: ['vinted', 'vestiaire_collective'],
  music: ['reverb', 'leboncoin'],
  device: ['leboncoin', 'vinted'],
  equipment: ['leboncoin'],
  leisure: ['vinted', 'leboncoin'],
}

const BY_PERSONA: Partial<Record<Persona, SaleTarget[]>> = {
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
}

/** Les plateformes conseillées, la meilleure d'abord ; vide si Tiroir n'a pas d'avis (profils de santé). */
export function adviseTargets(input: { category: string | null; title: string | null; persona: string | null }): SaleTarget[] {
  const kind = objectKind(input.category, input.title)
  if (kind === 'home') return DECOR_TRADES.includes(input.persona ?? '') ? ['selency', 'leboncoin'] : ['leboncoin', 'selency']
  if (kind) return BY_KIND[kind]
  if (familyOf(input.persona) === 'health') return []
  return BY_PERSONA[input.persona as Persona] ?? ['leboncoin', 'vinted']
}

/** Toutes les plateformes, les conseillées en tête. */
export const orderTargets = (advised: readonly SaleTarget[]): SaleTarget[] =>
  [...advised, ...SALE_TARGETS.filter(t => !advised.includes(t))]
