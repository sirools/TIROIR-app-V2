// Simulateur de financement immobilier du fondateur : des abonnés Tiroir et
// des licences Torix jusqu'à la capacité d'emprunt (règles HCSF : 35 %
// d'endettement assurance comprise, 25 ans au plus).
//
// Module pur, sans dépendance Next : la page /admin/financement le calcule
// dans le navigateur, le test __tests__/financement.test.ts le vérifie.
//
// Ce dépôt est public : aucune donnée personnelle ici (salaires, apport,
// biens, noms). Les valeurs par défaut sont neutres ; ce que le fondateur
// saisit reste dans son navigateur (localStorage), jamais en base.

export type FinancementInputs = {
  // Tiroir (pré-rempli depuis le back-office)
  nPrem: number; pPrem: number
  nPro: number; pPro: number
  nBiz: number; pBiz: number
  volMkt: number; comMkt: number
  stripe: number; iaPrem: number; iaPro: number
  // Torix
  nEnt: number; pEnt: number; nApp: number; pApp: number
  // Charges de l'activité
  fixes: number; charges: number
  /** Part des revenus d'entreprise retenue par la banque (0, 0,7 ou 1). */
  poids: number
  // Foyer
  /** Salaire brut annuel en CDI de l'emprunteur. */
  salBrut: number
  /** Taux brut → net (≈ 0,77 pour un cadre). */
  tauxNet: number
  /** Revenus nets mensuels du co-emprunteur. */
  salCo: number
  autres: number
  creditsEnCours: number
  /** Loyer mensuel d'un véhicule électrique en leasing (LOA/LLD) : la banque le compte comme une charge. */
  leasing: number
  // Crédit et bien
  prix: number; notaire: number; taux: number; duree: number; assur: number; effort: number
  // Apport
  apportBiens: number
  epargne: number; epMois: number; horizon: number
  perco: number; percoOk: boolean
}

export const DEFAULT_FINANCEMENT: FinancementInputs = {
  nPrem: 0, pPrem: 15, nPro: 0, pPro: 50, nBiz: 0, pBiz: 39,
  volMkt: 0, comMkt: 5, stripe: 3, iaPrem: 0.5, iaPro: 1.3,
  nEnt: 0, pEnt: 200, nApp: 10, pApp: 10,
  fixes: 100, charges: 35, poids: 1,
  salBrut: 0, tauxNet: 0.77, salCo: 0, autres: 0, creditsEnCours: 0, leasing: 0,
  prix: 300000, notaire: 7.5, taux: 3.6, duree: 25, assur: 0.3, effort: 35,
  apportBiens: 0, epargne: 0, epMois: 0, horizon: 36, perco: 0, percoOk: false,
}

export type FinancementResult = {
  margeTiroir: number
  margeTorix: number
  netEntreprise: number
  revenusRetenus: number
  mensualiteMax: number
  capacite: number
  cout: number
  apport: number
  apportMin: number
  budget: number
  prixMax: number
  emprunt: number
  tauxEffort: number
  verdict: 'ok' | 'apport' | 'manque'
  manque: number
  revenuManquant: number
  /** null : la banque ne retient pas encore les revenus d'entreprise. */
  clientsPro: number | null
  entreprisesTorix: number | null
}

const n = (x: number) => (Number.isFinite(x) ? x : 0)

/** Mensualité (assurance comprise) par euro emprunté. */
export function mensualiteParEuro(taux: number, duree: number, assur: number): number {
  const months = Math.max(1, Math.round(duree * 12))
  const r = taux / 100 / 12
  const facteur = r > 0 ? (1 - Math.pow(1 + r, -months)) / r : months
  return 1 / facteur + assur / 100 / 12
}

export function computeFinancement(i: FinancementInputs): FinancementResult {
  const stripe = n(i.stripe) / 100
  const caTiroir = i.nPrem * i.pPrem + i.nPro * i.pPro + i.nBiz * i.pBiz
  const mkt = (i.volMkt * i.comMkt) / 100
  const coutTiroir = (caTiroir + mkt) * stripe + i.nPrem * i.iaPrem + (i.nPro + i.nBiz) * i.iaPro
  const margeTiroir = caTiroir + mkt - coutTiroir

  const parEnt = i.pEnt + i.nApp * i.pApp
  const margeTorix = i.nEnt * parEnt * (1 - stripe)

  const resteApresCharges = 1 - i.charges / 100
  const netEntreprise = Math.max(0, (margeTiroir + margeTorix - i.fixes) * resteApresCharges)

  const salNet = (i.salBrut * i.tauxNet) / 12
  const revenusRetenus = netEntreprise * i.poids + salNet + i.salCo + i.autres
  const charges = i.creditsEnCours + i.leasing
  const mensualiteMax = Math.max(0, (revenusRetenus * i.effort) / 100 - charges)

  const parEuro = mensualiteParEuro(i.taux, i.duree, i.assur)
  const capacite = mensualiteMax / parEuro

  const fraisNotaire = i.notaire / 100
  const cout = i.prix * (1 + fraisNotaire)
  const apport = i.apportBiens + i.epargne + i.epMois * i.horizon + (i.percoOk ? i.perco : 0)
  const apportMin = i.prix * fraisNotaire + i.prix * 0.1
  const budget = capacite + apport
  const prixMax = budget / (1 + fraisNotaire)
  const emprunt = Math.max(0, cout - apport)

  const mensualiteProjet = emprunt * parEuro
  const tauxEffort = revenusRetenus > 0 ? ((mensualiteProjet + charges) / revenusRetenus) * 100 : 0
  const revenuNecessaire = (mensualiteProjet + charges) / (i.effort / 100)
  const revenuManquant = Math.max(0, revenuNecessaire - revenusRetenus)

  const netParPro = (i.pPro * (1 - stripe) - i.iaPro) * resteApresCharges
  const netParEnt = parEnt * (1 - stripe) * resteApresCharges
  const enEntreprise = i.poids > 0 ? revenuManquant / i.poids : null
  const clientsPro = revenuManquant <= 0 ? 0 : enEntreprise === null || netParPro <= 0 ? null : Math.ceil(enEntreprise / netParPro)
  const entreprisesTorix = revenuManquant <= 0 ? 0 : enEntreprise === null || netParEnt <= 0 ? null : Math.ceil(enEntreprise / netParEnt)

  const verdict = budget < cout ? 'manque' : apport < apportMin ? 'apport' : 'ok'

  return {
    margeTiroir, margeTorix, netEntreprise, revenusRetenus, mensualiteMax, capacite,
    cout, apport, apportMin, budget, prixMax, emprunt, tauxEffort, verdict,
    manque: Math.max(0, cout - budget), revenuManquant, clientsPro, entreprisesTorix,
  }
}

// ── Valeur de la start-up ────────────────────────────────────────────────
// Ordre de grandeur pour une revente : revenu annuel récurrent (ARR) de
// Tiroir et de Torix multiplié par un multiple de logiciel par abonnement.
// Pour une jeune société, les acheteurs appliquent souvent 2 à 4 fois l'ARR
// (sans croissance prouvée) à 6 à 10 fois (forte croissance, faible
// désabonnement). Ce n'est pas une évaluation : un expert ou une
// transaction réelle fixe le prix.

export type ValorisationInputs = {
  multipleBas: number
  multipleHaut: number
  /** Trésorerie nette (+) ou dettes (−) de la société, ajoutée à la valeur. */
  tresorerie: number
}

export const DEFAULT_VALORISATION: ValorisationInputs = { multipleBas: 3, multipleHaut: 8, tresorerie: 0 }

export type ValorisationResult = {
  mrr: number
  arr: number
  bas: number
  milieu: number
  haut: number
}

export function computeValorisation(i: FinancementInputs, v: ValorisationInputs): ValorisationResult {
  const tiroir = i.nPrem * i.pPrem + i.nPro * i.pPro + i.nBiz * i.pBiz + (i.volMkt * i.comMkt) / 100
  const torix = i.nEnt * (i.pEnt + i.nApp * i.pApp)
  const mrr = tiroir + torix
  const arr = mrr * 12
  const lo = Math.min(v.multipleBas, v.multipleHaut)
  const hi = Math.max(v.multipleBas, v.multipleHaut)
  const val = (m: number) => Math.max(0, arr * m + v.tresorerie)
  return { mrr, arr, bas: val(lo), milieu: val((lo + hi) / 2), haut: val(hi) }
}
