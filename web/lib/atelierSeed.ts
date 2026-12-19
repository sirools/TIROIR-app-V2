// Atelier Gobelins : comptes de démonstration (données fictives) pour la
// PRÉ-PROD, et ce qu'il faut pour remettre la base comme avant.
// strategie/backoffice-bac-a-sable.md, § 4 et 5.
//
// Module sans accès réseau (testé par __tests__/atelierSeed.test.ts) ; le
// script qui s'en sert : scripts/preprod-atelier-remplir.ts.
//
// - Même domaine et même étiquette de lot que les comptes étudiants
//   (lib/atelierAccounts.ts), mais une autre adresse (demoNN@) et un rôle
//   (`seed_role: 'demo'`) : la remise à zéro distingue les deux.
// - Jamais de code de promotion dans les métadonnées : un compte de
//   démonstration n'est pas un étudiant (déclencheur attach_student_cohort).
// - Tout est déterministe (graine fixe) : deux remplissages donnent la même
//   base, ce qui rend l'atelier reproductible.
import { deflateSync } from 'node:zlib'
import { ACCOUNT_DOMAIN, BATCH } from './atelierAccounts'

export { BATCH, ACCOUNT_DOMAIN }
export const DEMO_MAX = 60
export const DEMO_DEFAULT = 40

export function demoEmail(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > DEMO_MAX) throw new Error(`Numéro de compte de démonstration hors limites (1 à ${DEMO_MAX}).`)
  return `demo${String(n).padStart(2, '0')}@${ACCOUNT_DOMAIN}`
}

export const DEMO_METADATA = Object.freeze({ seed_batch: BATCH, seed_role: 'demo', locale: 'fr' })

type UserLike = { email?: string | null; user_metadata?: Record<string, unknown> | null }

/** Compte de démonstration : l'étiquette, le rôle ET l'adresse, jamais l'un sans les autres. */
export function isDemoAccount(u: UserLike): boolean {
  const email = (u.email ?? '').toLowerCase()
  return u.user_metadata?.seed_batch === BATCH && u.user_metadata?.seed_role === 'demo'
    && /^demo\d{2}@/.test(email) && email.endsWith(`@${ACCOUNT_DOMAIN}`)
}

// ── Générateur déterministe (mulberry32) ──────────────────────────────

export function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const pick = <T,>(r: () => number, list: readonly T[]): T => list[Math.floor(r() * list.length)]
const between = (r: () => number, min: number, max: number) => min + Math.floor(r() * (max - min + 1))

// ── Ce qu'on invente ──────────────────────────────────────────────────

/** Prénoms et initiale inventés : aucune personne réelle. */
const FIRST_NAMES = ['Agathe', 'Basile', 'Céleste', 'Dorian', 'Elsa', 'Félix', 'Garance', 'Hugo', 'Inès', 'Jules', 'Katia', 'Léon', 'Margot', 'Noé', 'Olympe', 'Paul', 'Rose', 'Sacha', 'Tess', 'Victor', 'Yanis', 'Zoé'] as const
const INITIALS = 'ABCDFGLMPRSTV'

type Item = { title: string; category: string; brand?: string; value: number }
/** Collections et objets de démonstration, valeurs en euros. */
export const CATALOGUE: readonly { name: string; items: readonly Item[] }[] = [
  { name: 'Salon', items: [
    { title: 'Fauteuil en rotin années 60', category: 'mobilier', value: 180 },
    { title: 'Lampe champignon orange', category: 'luminaire', value: 95 },
    { title: 'Tapis berbère', category: 'textile', value: 240 },
    { title: 'Table basse en chêne', category: 'mobilier', value: 150 },
    { title: 'Miroir soleil doré', category: 'décoration', value: 70 },
  ] },
  { name: 'Vinyles', items: [
    { title: 'Album de jazz, pressage original', category: 'musique', value: 45 },
    { title: 'Coffret de musique classique', category: 'musique', value: 30 },
    { title: 'Maxi 45 tours disco', category: 'musique', value: 18 },
    { title: 'Platine vinyle', category: 'audio', brand: 'Thorens', value: 220 },
  ] },
  { name: 'Photo', items: [
    { title: 'Appareil argentique reflex', category: 'photo', brand: 'Pentax', value: 120 },
    { title: 'Objectif 50 mm f/1.8', category: 'photo', brand: 'Pentax', value: 60 },
    { title: 'Appareil instantané', category: 'photo', brand: 'Polaroid', value: 80 },
    { title: 'Trépied en aluminium', category: 'photo', value: 25 },
  ] },
  { name: 'Garde-robe', items: [
    { title: 'Veste en jean vintage', category: 'vêtement', brand: "Levi's", value: 55 },
    { title: 'Sac en cuir camel', category: 'maroquinerie', value: 90 },
    { title: 'Baskets montantes', category: 'chaussures', value: 40 },
    { title: 'Foulard en soie imprimé', category: 'accessoire', value: 35 },
  ] },
  { name: 'Atelier', items: [
    { title: 'Perceuse sans fil', category: 'outillage', brand: 'Makita', value: 85 },
    { title: 'Établi pliant', category: 'outillage', value: 60 },
    { title: 'Machine à coudre', category: 'couture', brand: 'Singer', value: 110 },
  ] },
  { name: 'Jeux', items: [
    { title: 'Console portable', category: 'jeu vidéo', brand: 'Nintendo', value: 75 },
    { title: 'Jeu de société en bois', category: 'jeu', value: 20 },
    { title: 'Puzzle de 1 000 pièces', category: 'jeu', value: 12 },
  ] },
]

const STATUSES = ['owned', 'owned', 'owned', 'owned', 'stored', 'stored', 'loaned', 'sold'] as const

/** Couleurs des photos de démonstration (aplats, pas d'image d'un tiers). */
export const PHOTO_COLORS: readonly (readonly [number, number, number])[] = [
  [242, 105, 0], [45, 80, 22], [232, 220, 200], [120, 90, 60], [60, 90, 140], [200, 160, 60],
]

export type Plan = 'free' | 'premium' | 'pro'

/** Répartition : environ 70 % gratuit, 22 % Premium, 8 % Pro (Pro dès 10 comptes). */
export function planFor(n: number, total: number): Plan {
  const pro = Math.max(total >= 10 ? 1 : 0, Math.round(total * 0.08))
  const premium = Math.round(total * 0.22)
  if (n <= pro) return 'pro'
  if (n <= pro + premium) return 'premium'
  return 'free'
}

type AiCall = { feature: string; model: string; input_tokens: number; output_tokens: number; cost_usd: number; duration_ms: number; daysAgo: number }
export type DemoObject = { title: string; status: (typeof STATUSES)[number]; attributes: Record<string, string | number>; color: number; daysAgo: number }
export type DemoAccount = {
  n: number
  email: string
  displayName: string
  plan: Plan
  period: 'monthly' | 'yearly' | null
  collections: { name: string; objects: DemoObject[] }[]
  aiCalls: AiCall[]
}

/** Appels IA inventés, ordres de grandeur des vrais (lib/adminSimulation.ts). */
function aiCall(r: () => number, kind: 'analysis' | 'estimate' | 'photo', daysAgo: number): AiCall {
  if (kind === 'analysis') {
    const input = between(r, 1800, 3200), output = between(r, 250, 600)
    return { feature: 'detect_scene', model: 'claude-haiku-4-5', input_tokens: input, output_tokens: output, cost_usd: +(input * 1e-6 + output * 5e-6).toFixed(6), duration_ms: between(r, 2500, 6000), daysAgo }
  }
  if (kind === 'estimate') {
    const input = between(r, 4000, 9000), output = between(r, 400, 900)
    return { feature: 'estimate_value', model: 'claude-sonnet-4-6', input_tokens: input, output_tokens: output, cost_usd: +(input * 3e-6 + output * 15e-6 + 0.01).toFixed(6), duration_ms: between(r, 8000, 20000), daysAgo }
  }
  return { feature: 'photo_enhance', model: 'gemini-2.5-flash-image', input_tokens: 1300, output_tokens: 1290, cost_usd: 0.039, duration_ms: between(r, 6000, 12000), daysAgo }
}

/** Le plan complet d'un compte de démonstration (pur, déterministe). */
export function demoAccount(n: number, total: number): DemoAccount {
  const r = rng(0x7110 + n)
  const plan = planFor(n, total)
  const nCollections = plan === 'free' ? between(r, 1, 2) : between(r, 2, 4)
  const offset = between(r, 0, CATALOGUE.length - 1)
  const collections = Array.from({ length: nCollections }, (_, i) => {
    const c = CATALOGUE[(offset + i) % CATALOGUE.length]
    const count = plan === 'free' ? between(r, 2, 4) : between(r, 3, c.items.length)
    const objects = c.items.slice(0, count).map(it => ({
      title: it.title,
      status: pick(r, STATUSES),
      attributes: { category: it.category, ...(it.brand ? { brand: it.brand } : {}), estimated_value: Math.round(it.value * (0.8 + r() * 0.4)), currency: 'EUR' },
      color: between(r, 0, PHOTO_COLORS.length - 1),
      daysAgo: between(r, 1, 75),
    }))
    return { name: c.name, objects }
  })
  const objectsCount = collections.reduce((s, c) => s + c.objects.length, 0)
  const aiCalls: AiCall[] = []
  for (let i = 0; i < objectsCount; i++) aiCalls.push(aiCall(r, 'analysis', between(r, 0, 60)))
  const estimates = plan === 'free' ? between(r, 0, 2) : between(r, 2, 6)
  for (let i = 0; i < estimates; i++) aiCalls.push(aiCall(r, 'estimate', between(r, 0, 45)))
  if (plan !== 'free') for (let i = 0, k = between(r, 0, 4); i < k; i++) aiCalls.push(aiCall(r, 'photo', between(r, 0, 30)))
  return {
    n,
    email: demoEmail(n),
    displayName: `${pick(r, FIRST_NAMES)} ${INITIALS[between(r, 0, INITIALS.length - 1)]}.`,
    plan,
    period: plan === 'free' ? null : r() < 0.7 ? 'monthly' : 'yearly',
    collections,
    aiCalls,
  }
}

export function demoAccounts(total: number): DemoAccount[] {
  if (!Number.isInteger(total) || total < 1 || total > DEMO_MAX) throw new Error(`COMPTES : 1 à ${DEMO_MAX}.`)
  return Array.from({ length: total }, (_, i) => demoAccount(i + 1, total))
}

/** Identifiant d'abonnement inventé, reconnaissable : jamais un vrai sub_… Stripe. */
export const demoSubscriptionId = (n: number) => `sub_demo_${BATCH}_${String(n).padStart(2, '0')}`

export const daysAgoIso = (days: number, now = Date.now()) => new Date(now - days * 86_400_000).toISOString()

// ── Photo de démonstration : un PNG en aplat, fabriqué ici ────────────

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(buf: Buffer): number {
  let c = 0xffffffff
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}

/** PNG carré d'une couleur, avec un léger dégradé vertical (assez pour voir que c'est une photo factice). */
export function placeholderPng([r, g, b]: readonly [number, number, number], size = 480): Buffer {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0); header.writeUInt32BE(size, 4)
  header[8] = 8; header[9] = 2; header[10] = 0; header[11] = 0; header[12] = 0
  const row = size * 3 + 1
  const raw = Buffer.alloc(row * size)
  for (let y = 0; y < size; y++) {
    const k = 1 - (y / size) * 0.25
    raw[y * row] = 0
    for (let x = 0; x < size; x++) {
      const o = y * row + 1 + x * 3
      raw[o] = Math.round(r * k); raw[o + 1] = Math.round(g * k); raw[o + 2] = Math.round(b * k)
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ])
}

// ── Sauvegarde des réglages de la pré-prod ────────────────────────────

/** Colonnes qu'on ne remet jamais à la main lors de la restauration. */
const NOT_RESTORED = new Set(['id', 'updated_at', 'created_at'])

/** Ce qu'il faut réécrire dans app_settings (id = 1) depuis une sauvegarde. */
export function settingsToRestore(saved: unknown): Record<string, unknown> {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error('Sauvegarde illisible : un objet JSON attendu.')
  const row = saved as Record<string, unknown>
  if (row.id !== 1) throw new Error('Sauvegarde illisible : ce n’est pas la ligne app_settings (id = 1).')
  return Object.fromEntries(Object.entries(row).filter(([k]) => !NOT_RESTORED.has(k)))
}
