// Don à une association au moment d'acheter (idée du 20/12/2026).
//
// En réserve : rien n'est encaissé tant que `liveForBuyers` est faux. Les
// paliers ne sont alors montrés qu'au vendeur, sur sa propre fiche, en
// aperçu, et le serveur ramène tout don demandé à 0 (startSalePayment).
// Avant de passer `liveForBuyers` à vrai : l'accord écrit de l'association
// (on collecterait des dons en son nom), la migration dons_association, et
// une mention dans les conditions des ventes.
//
// Circuit prévu : le don est une ligne à part du paiement Stripe ; il reste
// sur le solde de Tiroir (le transfert au vendeur ne prend que sa part) et
// se reverse à l'association (relevé dans le back-office, /admin/market).
// Un remboursement intégral rend aussi le don.

export const CHARITY = {
  /** Identifiant enregistré sur la commande (donation_charity). */
  id: 'la-cravate-solidaire',
  name: 'La Cravate Solidaire',
  url: 'https://lacravatesolidaire.org',
  /** Paliers proposés à l'acheteur, en pourcentage du prix. 0 = pas de don. */
  tiers: [0, 2, 5, 10] as const,
  /** Palier choisi par défaut : aucun don (jamais imposé). */
  defaultTier: 0,
  /** Tant que c'est faux, seul le vendeur voit les paliers, en aperçu, et aucun don n'est encaissé. */
  liveForBuyers: false as boolean,
} as const

/**
 * Association citée en exemple sur la page /marketplace, selon la langue :
 * une association du pays (décision du 20/12/2026). Seule La Cravate
 * Solidaire a été contactée ; les autres sont des pistes, et la page le
 * dit. Le don, lui, ne vise que CHARITY tant qu'il n'est pas ouvert ailleurs.
 */
export const CHARITY_EXAMPLE_URLS: Record<string, string> = {
  fr: CHARITY.url,
  en: 'https://smartworks.org.uk',
  es: 'https://www.modare.org',
  de: 'https://www.sdw.de',
}

export const charityExampleUrl = (locale: string): string => CHARITY_EXAMPLE_URLS[locale] ?? CHARITY.url

/** Montant du don pour un palier, arrondi au centime (en euros). */
export function donationFor(price: number, percent: number): number {
  if (!(price > 0) || !(percent > 0)) return 0
  return Math.round(price * percent) / 100
}

/** Montant du don en centimes, arrondi au centime. */
export function donationCentsFor(priceCents: number, percent: number): number {
  if (!Number.isInteger(priceCents) || priceCents <= 0 || !(percent > 0)) return 0
  return Math.round(priceCents * percent / 100)
}

/** Palier demandé par l'acheteur : un palier connu, sinon 0. Toujours 0 tant que le don n'est pas ouvert. */
export function donationPercentOf(raw: unknown, live: boolean = CHARITY.liveForBuyers): number {
  if (!live) return 0
  const n = typeof raw === 'string' ? Number(raw) : raw
  return typeof n === 'number' && (CHARITY.tiers as readonly number[]).includes(n) ? n : 0
}

/** Colonnes de la commande pour un don (ou leur remise à zéro). */
export function donationColumns(priceCents: number, percent: number): { donation_cents: number; donation_percent: number | null; donation_charity: string | null } {
  const cents = donationCentsFor(priceCents, percent)
  return cents > 0
    ? { donation_cents: cents, donation_percent: percent, donation_charity: CHARITY.id }
    : { donation_cents: 0, donation_percent: null, donation_charity: null }
}

/** Statuts où le don a été payé et n'a pas été rendu : il est à reverser à l'association. */
export const DONATION_DUE_STATUSES = ['paye', 'expedie', 'recu', 'fonds_verses', 'litige'] as const

/** Relevé des dons à reverser, par association et par mois (AAAA-MM, date de paiement). */
export function donationLedger(rows: { donation_cents: number | null; donation_charity: string | null; status: string; paid_at: string | null }[]) {
  const out = new Map<string, { charity: string; month: string; count: number; cents: number }>()
  for (const r of rows) {
    if (!r.donation_cents || !r.donation_charity || !r.paid_at) continue
    if (!(DONATION_DUE_STATUSES as readonly string[]).includes(r.status)) continue
    const month = r.paid_at.slice(0, 7)
    const key = `${r.donation_charity}|${month}`
    const cur = out.get(key) ?? { charity: r.donation_charity, month, count: 0, cents: 0 }
    cur.count += 1
    cur.cents += r.donation_cents
    out.set(key, cur)
  }
  return [...out.values()].sort((a, b) => b.month.localeCompare(a.month) || a.charity.localeCompare(b.charity))
}
