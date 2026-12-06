// tiroir.app/merci-noel : la page de remerciement des contributeurs Ulule.
// Logique pure, sans DOM ni secret : lisible par le serveur comme par le
// navigateur (et par les tests).
import { CROWDFUNDING } from './crowdfunding'

/** Longueur maximale du prénom affiché. */
export const PRENOM_MAX = 40

// Lettres (toutes langues, accents compris), espaces, tirets, apostrophes
// droite et typographique. Rien d'autre.
const PRENOM_OK = /^[\p{L}\p{M}' ’-]+$/u

/**
 * Prénom du lien (?prenom=), en texte brut. Une valeur qui contient autre
 * chose que des lettres, espaces, tirets ou apostrophes est ignorée en
 * entier (pas de « Merci, script. » pour un lien bricolé). Coupé à 40
 * caractères. Jamais injecté en HTML : React l'échappe à l'affichage.
 */
export function cleanPrenom(raw: unknown): string | null {
  const value = Array.isArray(raw) ? raw[0] : raw
  if (typeof value !== 'string') return null
  const text = value.normalize('NFC').replace(/\s+/g, ' ').trim()
  if (!text || !PRENOM_OK.test(text)) return null
  if (!/\p{L}/u.test(text)) return null
  return Array.from(text).slice(0, PRENOM_MAX).join('').trim() || null
}

/**
 * Vrai à partir du 22 décembre 2026 (fin de la collecte, lib/crowdfunding.ts) :
 * le bloc partage laisse place à la phrase de fin. La bascule se fait à
 * chaque requête, sans nouveau déploiement.
 */
export function campaignEnded(now: number): boolean {
  return now >= Date.parse(CROWDFUNDING.endDate)
}

/**
 * Date simulée pour la relecture (?simuler=2026-12-22), jamais en
 * production : seule la pré-prod et le poste de dev l'acceptent.
 */
export function simulatedNow(raw: unknown, allowed: boolean): number | null {
  if (!allowed || typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}(T[\d:]+)?$/.test(raw)) return null
  const t = Date.parse(raw.includes('T') ? `${raw}+01:00` : `${raw}T12:00:00+01:00`)
  return Number.isFinite(t) ? t : null
}

/** Paramètres d'URL qui ne partent jamais dans la mesure d'audience. */
export const PRIVATE_PARAMS = ['prenom', 'cle', 'simuler'] as const

/** Retire du chemin mesuré le prénom, la clé du labyrinthe et la date simulée. */
export function trackedPath(asPath: string): string {
  const q = asPath.indexOf('?')
  if (q < 0) return asPath
  const hash = asPath.indexOf('#', q)
  const params = new URLSearchParams(asPath.slice(q + 1, hash < 0 ? undefined : hash))
  let changed = false
  for (const p of PRIVATE_PARAMS) {
    if (params.has(p)) { params.delete(p); changed = true }
  }
  if (!changed) return asPath
  const rest = params.toString()
  return asPath.slice(0, q) + (rest ? `?${rest}` : '')
}
