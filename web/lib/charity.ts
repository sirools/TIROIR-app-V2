// Don à une association au moment d'acheter (idée du 20/12/2026).
//
// PROTOTYPE : rien n'est encaissé. Les paliers ne sont montrés qu'au vendeur,
// sur sa propre fiche de vente, en aperçu. Avant de les montrer aux acheteurs
// et d'encaisser quoi que ce soit, il faut l'accord écrit de l'association
// (on collecterait des dons en son nom) et le branchement du paiement.

export const CHARITY = {
  name: 'La Cravate Solidaire',
  url: 'https://lacravatesolidaire.org',
  /** Paliers proposés à l'acheteur, en pourcentage du prix. 0 = pas de don. */
  tiers: [0, 2, 5, 10] as const,
  /** Palier choisi par défaut : aucun don (jamais imposé). */
  defaultTier: 0,
  /** Tant que c'est faux, seul le vendeur voit les paliers, en aperçu. */
  liveForBuyers: false,
} as const

/** Montant du don pour un palier, arrondi au centime. */
export function donationFor(price: number, percent: number): number {
  if (!(price > 0) || !(percent > 0)) return 0
  return Math.round(price * percent) / 100
}
