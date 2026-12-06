// Page de remerciement de Noël (/merci-noel) : règles sans dépendance,
// lisibles par le navigateur comme par le serveur, testées à part
// (__tests__/merciNoel.test.ts). Adresse et date de fin de la cagnotte :
// lib/crowdfunding.ts, seule source.

import { CROWDFUNDING } from './crowdfunding'

export const MERCI_NOEL_PATH = '/merci-noel'

/** Fichier Lottie déposé par Clément (export Bodymovin), servi tel quel. */
export const MERCI_NOEL_LOTTIE = '/lottie/merci-noel.json'
/** Poids maximal de l'export (cadre After Effects du brief). */
export const MERCI_NOEL_LOTTIE_MAX_BYTES = 300 * 1024

export const PRENOM_MAX = 40

// Lettres (toutes langues, accents compris), espaces, tirets, apostrophes.
const PRENOM_OK = /^[\p{L}\p{M}\s'’-]+$/u

/**
 * Prénom du lien (?prenom=), traité comme du texte brut : jamais injecté en
 * HTML (React l'affiche comme texte), limité à 40 caractères, lettres,
 * espaces, tirets et apostrophes seulement. Tout autre caractère fait
 * ignorer le paramètre : on n'affiche pas un morceau de prénom (« script »
 * tiré de « <script> »). Rend null si rien d'affichable.
 */
export function cleanPrenom(raw: unknown): string | null {
  const value = Array.isArray(raw) ? raw[0] : raw
  if (typeof value !== 'string') return null
  const text = value.normalize('NFC').replace(/\s+/g, ' ').trim()
  if (!text || !PRENOM_OK.test(text)) return null
  const cut = Array.from(text).slice(0, PRENOM_MAX).join('').trim()
  if (!/\p{L}/u.test(cut)) return null
  // Une majuscule au début (« raphaël » → « Raphaël ») ; le reste tel qu'écrit.
  return cut.replace(/^\p{Ll}/u, c => c.toLocaleUpperCase('fr'))
}

/**
 * La cagnotte est-elle terminée ? À partir de sa date de fin
 * (21 décembre 2026, 23 h 59, heure de Paris), ou si l'interrupteur de
 * lib/crowdfunding.ts est coupé. Lu dans le navigateur : la bascule se
 * fait sans nouveau déploiement.
 */
export function campaignEnded(now: number = Date.now()): boolean {
  return !CROWDFUNDING.active || now >= Date.parse(CROWDFUNDING.endDate)
}

/**
 * Date simulée pour relire la page (?date=2026-12-22), à midi heure de
 * Paris. Ne change que l'affichage. Rend null si le paramètre est absent
 * ou mal formé.
 */
export function simulatedNow(raw: unknown): number | null {
  const value = Array.isArray(raw) ? raw[0] : raw
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const t = Date.parse(`${value}T12:00:00+01:00`)
  return Number.isNaN(t) ? null : t
}
