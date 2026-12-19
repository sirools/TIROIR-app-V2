// lib/shareWelcome.ts — le mot d'accueil d'un partage protégé
// (share_links.options.welcome_message) : écrit par le propriétaire dans
// « Mes partages », montré à tous sur la page du lien, avant le mot de passe.
// Sans dépendance serveur : lu aussi par le navigateur (longueur maximale).

/** Longueur maximale du mot d'accueil. */
export const WELCOME_MAX = 400

/**
 * Le mot d'accueil tel qu'il sera enregistré : espaces de bord retirés,
 * une seule ligne vide d'affilée au plus, coupé à WELCOME_MAX.
 * Vide → null (pas de mot d'accueil).
 */
export function cleanWelcome(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const out = v.replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, WELCOME_MAX).trim()
  return out || null
}
