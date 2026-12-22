// Simulation économique du back-office : fonctions pures, partagées par
// l'onglet Simulation de /admin et par le bac à sable des étudiants
// (/admin/bac-a-sable). Sorties de pages/admin.tsx sans changement.

export interface AppSettings {
  free_ai_quota_monthly: number
  free_objects_max: number
  free_photos_per_object: number
  premium_ai_quota_monthly: number
  premium_photo_enhance_quota_monthly: number
  pro_ai_quota_monthly: number
  pro_photo_enhance_quota_monthly: number
  free_value_estimate_monthly: number
  premium_value_estimate_monthly: number
  pro_value_estimate_monthly: number
  assistant_daily_messages: number
  max_collections_per_account: number
  supabase_db_limit_mb: number
  supabase_storage_limit_mb: number
  supabase_plan_monthly_usd: number
  supabase_egress_limit_gb: number
  supabase_egress_used_gb: number
  supabase_egress_reading_date: string | null
  estimated_cost_per_ai_analysis_usd: number
  estimated_cost_per_photo_enhance_usd: number
  monthly_ai_spend_alert_usd: number
}

// ── Simulation économique ──────────────────────────────────────────────
// Cockpit business local (aucune persistance). Modélise plusieurs offres
// (Premium / Pro / Entreprise-API), tous les usages IA de l'app, et évalue
// la crédibilité des hypothèses.
export type SimMode = 'launch' | 'installed' | 'hybrid'

export interface SimulationInputs {
  // A. Acquisition
  visitors: number
  convVisitToAccount: number          // % visite → compte
  convAccountToActivated: number      // % compte → 1er objet
  // B. Revenus & abonnements
  convToPremium: number               // % des activés → premium (funnel)
  premiumPrice: number                // € / mois
  proPrice: number                    // € / mois
  enterprisePrice: number             // € / mois
  premiumFeePct: number               // commission mobile (App/Play Store)
  proFeePct: number                   // frais paiement web (Stripe…)
  enterpriseFeePct: number            // frais Entreprise / API
  directPremium: number               // abonnés Premium existants (base installée)
  directPro: number                   // abonnés Pro existants
  directEnterprise: number            // abonnés Entreprise/API existants
  // C. Usage IA (par utilisateur / mois)
  captureAiFreePerUser: number        // analyses capture objet — gratuit (Claude Vision)
  captureAiPremiumPerUser: number     // analyses capture objet — payant
  assistantMsgPremiumPerUser: number  // messages assistant IA — payant (Claude)
  valueEstimatePremiumPerUser: number // estimations de valeur — payant (Sonnet + web search)
  photoEnhancePremiumPerUser: number  // retouches photo — payant (Gemini)
  aiRetryMultiplier: number           // retries transitoires Claude/Gemini (≈1.0–1.2)
  // D. Coûts unitaires IA (local, non persisté)
  costAssistantMsgUsd: number         // coût moyen message assistant
  costValueEstimateUsd: number        // coût moyen estimation de valeur
  // E. Infra & stockage
  storageFreeMb: number               // Mo / utilisateur gratuit
  storagePremiumMb: number            // Mo / utilisateur premium
  storageProMb: number                // Mo / utilisateur Pro/Entreprise
  storageCostPerGbUsd: number         // coût storage / Go / mois
  bandwidthPerActiveUserMb: number    // bande passante / utilisateur actif / mois (optionnel)
  bandwidthCostPerGbUsd: number       // coût bande passante / Go
  // F. Résultat business réaliste
  fixedCostsMonthly: number           // coûts fixes mensuels (outils, infra, compta, support)
  taxProvisionPct: number             // provision charges / taxes / sécurité
  targetNetIncome: number             // objectif de rémunération nette / mois
}

export const DEFAULT_SIM: SimulationInputs = {
  visitors: 1000,
  convVisitToAccount: 8,
  convAccountToActivated: 60,
  convToPremium: 4,
  premiumPrice: 6.99,
  proPrice: 29,
  enterprisePrice: 149,
  premiumFeePct: 30,
  proFeePct: 3,
  enterpriseFeePct: 1,
  directPremium: 50,
  directPro: 5,
  directEnterprise: 1,
  captureAiFreePerUser: 10,
  captureAiPremiumPerUser: 40,
  assistantMsgPremiumPerUser: 30,
  valueEstimatePremiumPerUser: 5,
  photoEnhancePremiumPerUser: 15,
  aiRetryMultiplier: 1.1,
  costAssistantMsgUsd: 0.003,
  costValueEstimateUsd: 0.02,
  storageFreeMb: 20,
  storagePremiumMb: 80,
  storageProMb: 200,
  storageCostPerGbUsd: 0.021, // ~ Supabase storage au-delà du quota gratuit
  bandwidthPerActiveUserMb: 0,
  bandwidthCostPerGbUsd: 0.09,
  fixedCostsMonthly: 100,
  taxProvisionPct: 35,
  targetNetIncome: 2000,
}

export const SCENARIOS = [25, 50, 100, 1000, 10000]

// Clé de persistance locale des hypothèses de simulation (navigateur uniquement)
export const SIM_STORAGE_KEY = 'tiroir.admin.sim.v1'

// ── Types de sortie ────────────────────────────────────────────────────
export interface FunnelResult {
  visitors: number; accounts: number; activated: number
  visitToAccountPct: number; accountToActivatedPct: number
}
export interface SubscriberResult {
  accounts: number; activated: number; activatedFree: number
  funnelPremium: number
  premium: number; pro: number; enterprise: number; paidTotal: number
}
export interface RevenueResult {
  mrrPremiumGross: number; mrrProGross: number; mrrEnterpriseGross: number; mrrGross: number
  mrrPremiumNet: number; mrrProNet: number; mrrEnterpriseNet: number; mrrNet: number
  arpuPaid: number; netRevenuePerActivated: number
}
export interface CostResult {
  captureAnalyses: number; assistantMsgs: number; valueEstimates: number; photoEnhances: number
  costCapture: number; costAssistant: number; costValueEstimate: number; costPhoto: number
  costAiTotal: number; costAiPerActivated: number; costAiPerPaid: number; freeCaptureCost: number
}
export interface InfraResult {
  storageMb: number; costStorage: number; bandwidthMb: number; costBandwidth: number; storagePctOfLimit: number
}
export type HealthStatus = 'rentable' | 'fragile' | 'déficitaire'
export interface SimAlert { level: 'bad' | 'warn' | 'ok'; text: string }
export interface HealthResult {
  costVariable: number; marginVariable: number; marginPct: number; status: HealthStatus; alerts: SimAlert[]
}
export interface BusinessOutcome {
  marginVariable: number; marginAfterFixed: number
  potentialNetIncome: number; incomeGap: number
  perPremiumContribution: number; premiumEquivNeeded: number | null
}
export interface RatiosResult {
  visitToAccountPct: number; accountToActivatedPct: number; activatedToPaidPct: number; visitToPaidPct: number
  sharePremium: number; sharePro: number; shareEnterprise: number
  arpuPaid: number; marginPerPaid: number; costAiPerActivated: number; costAiPerPaid: number
  flags: { activatedToPaidOver100: boolean; visitToPaidOver5: boolean; premiumConvOver10: boolean; aiCostOverRevenue: boolean }
}
export type Plausibility = 'forte' | 'moyenne' | 'faible'
export interface PlausibilityResult {
  plausibility: Plausibility; scenarioType: string; reasons: string[]; recommendations: string[]
}
export interface ObservedKpis {
  accounts: number; activatedAccounts: number; activationPct: number
  aiThisMonth: number; photoThisMonth: number; storageMb: number
}

// ── Fonctions pures ───────────────────────────────────────────────────
export function calculateFunnel(inp: SimulationInputs): FunnelResult {
  const accounts = inp.visitors * (inp.convVisitToAccount / 100)
  const activated = accounts * (inp.convAccountToActivated / 100)
  return {
    visitors: inp.visitors, accounts, activated,
    visitToAccountPct: inp.visitors > 0 ? (accounts / inp.visitors) * 100 : 0,
    accountToActivatedPct: accounts > 0 ? (activated / accounts) * 100 : 0,
  }
}

export function calculateSubscribers(funnel: FunnelResult, inp: SimulationInputs, mode: SimMode): SubscriberResult {
  // Conversions issues du trafic simulé (launch + hybride uniquement)
  const funnelPremium = (mode === 'launch' || mode === 'hybrid')
    ? funnel.activated * (inp.convToPremium / 100) : 0
  // Abonnés existants saisis manuellement (base installée + hybride)
  const directPremium = (mode === 'installed' || mode === 'hybrid') ? inp.directPremium : 0
  const directPro = (mode === 'installed' || mode === 'hybrid') ? inp.directPro : 0
  const directEnterprise = (mode === 'installed' || mode === 'hybrid') ? inp.directEnterprise : 0

  const premium = funnelPremium + directPremium
  const pro = directPro
  const enterprise = directEnterprise
  const paidTotal = premium + pro + enterprise
  // Les gratuits actifs = activés du funnel n'ayant pas converti via le funnel.
  const activatedFree = Math.max(funnel.activated - funnelPremium, 0)
  return { accounts: funnel.accounts, activated: funnel.activated, activatedFree, funnelPremium, premium, pro, enterprise, paidTotal }
}

export function calculateRevenue(sub: SubscriberResult, inp: SimulationInputs): RevenueResult {
  const mrrPremiumGross = sub.premium * inp.premiumPrice
  const mrrProGross = sub.pro * inp.proPrice
  const mrrEnterpriseGross = sub.enterprise * inp.enterprisePrice
  const mrrGross = mrrPremiumGross + mrrProGross + mrrEnterpriseGross
  // Frais/commission propres à chaque canal de paiement
  const mrrPremiumNet = mrrPremiumGross * (1 - inp.premiumFeePct / 100)
  const mrrProNet = mrrProGross * (1 - inp.proFeePct / 100)
  const mrrEnterpriseNet = mrrEnterpriseGross * (1 - inp.enterpriseFeePct / 100)
  const mrrNet = mrrPremiumNet + mrrProNet + mrrEnterpriseNet
  const arpuPaid = sub.paidTotal > 0 ? mrrGross / sub.paidTotal : 0
  const netRevenuePerActivated = sub.activated > 0 ? mrrNet / sub.activated : 0
  return { mrrPremiumGross, mrrProGross, mrrEnterpriseGross, mrrGross,
    mrrPremiumNet, mrrProNet, mrrEnterpriseNet, mrrNet, arpuPaid, netRevenuePerActivated }
}

export function calculateAiCosts(sub: SubscriberResult, inp: SimulationInputs, settings: AppSettings): CostResult {
  const retry = inp.aiRetryMultiplier
  // Les usages "payants" (assistant, estimation, retouche, capture premium)
  // s'appliquent à l'ensemble des abonnés payants (Premium + Pro + Entreprise).
  const captureAnalyses = (sub.activatedFree * inp.captureAiFreePerUser + sub.paidTotal * inp.captureAiPremiumPerUser) * retry
  const assistantMsgs = sub.paidTotal * inp.assistantMsgPremiumPerUser * retry
  const valueEstimates = sub.paidTotal * inp.valueEstimatePremiumPerUser * retry
  const photoEnhances = sub.paidTotal * inp.photoEnhancePremiumPerUser * retry

  const costCapture = captureAnalyses * settings.estimated_cost_per_ai_analysis_usd
  const costAssistant = assistantMsgs * inp.costAssistantMsgUsd
  const costValueEstimate = valueEstimates * inp.costValueEstimateUsd
  const costPhoto = photoEnhances * settings.estimated_cost_per_photo_enhance_usd
  const costAiTotal = costCapture + costAssistant + costValueEstimate + costPhoto

  const costAiPerActivated = sub.activated > 0 ? costAiTotal / sub.activated : 0
  const costAiPerPaid = sub.paidTotal > 0 ? costAiTotal / sub.paidTotal : 0
  const freeCaptureCost = sub.activatedFree * inp.captureAiFreePerUser * retry * settings.estimated_cost_per_ai_analysis_usd

  return { captureAnalyses, assistantMsgs, valueEstimates, photoEnhances,
    costCapture, costAssistant, costValueEstimate, costPhoto, costAiTotal,
    costAiPerActivated, costAiPerPaid, freeCaptureCost }
}

export function calculateInfraCosts(sub: SubscriberResult, inp: SimulationInputs, settings: AppSettings): InfraResult {
  const storageMb = sub.activatedFree * inp.storageFreeMb
    + sub.premium * inp.storagePremiumMb
    + (sub.pro + sub.enterprise) * inp.storageProMb
  const costStorage = (storageMb / 1024) * inp.storageCostPerGbUsd
  const bandwidthMb = sub.activated * inp.bandwidthPerActiveUserMb
  const costBandwidth = (bandwidthMb / 1024) * inp.bandwidthCostPerGbUsd
  const storagePctOfLimit = settings.supabase_storage_limit_mb > 0
    ? (storageMb / settings.supabase_storage_limit_mb) * 100 : 0
  return { storageMb, costStorage, bandwidthMb, costBandwidth, storagePctOfLimit }
}

export function calculateScenarioHealth(
  sub: SubscriberResult, rev: RevenueResult, ai: CostResult, infra: InfraResult, settings: AppSettings,
): HealthResult {
  // Coût variable = coût IA total + coût storage estimé
  const costVariable = ai.costAiTotal + infra.costStorage
  const marginVariable = rev.mrrNet - costVariable
  const marginPct = rev.mrrNet > 0 ? (marginVariable / rev.mrrNet) * 100 : (costVariable > 0 ? -100 : 0)

  let status: HealthStatus
  if (marginVariable < 0) status = 'déficitaire'
  else if (marginPct < 40) status = 'fragile'
  else status = 'rentable'

  const alerts: SimAlert[] = []
  if (costVariable > rev.mrrNet) {
    alerts.push({ level: 'bad', text: `Marge négative : le coût variable (${fmtMoney(costVariable)}) dépasse le MRR net (${fmtMoney(rev.mrrNet)}). → Augmenter le prix Pro, réduire l'usage IA gratuit ou limiter les retouches photo.` })
  }
  if (ai.costAiTotal > settings.monthly_ai_spend_alert_usd) {
    alerts.push({ level: 'bad', text: `Dépense IA élevée : coût IA total (${fmtMoney(ai.costAiTotal)}) au-dessus du seuil configuré (${settings.monthly_ai_spend_alert_usd} $). → Réduire temporairement le quota gratuit ou augmenter le seuil de spend Anthropic.` })
  }
  if (sub.activatedFree > 0 && ai.freeCaptureCost > rev.mrrNet) {
    alerts.push({ level: 'warn', text: `Analyses gratuites coûteuses (${fmtMoney(ai.freeCaptureCost)} > MRR net). → Baisser temporairement le quota gratuit (actuellement ${settings.free_ai_quota_monthly}/mois) ou améliorer la conversion.` })
  }
  if (sub.activated > 0 && sub.paidTotal / sub.activated < 0.02 && costVariable > rev.mrrNet) {
    alerts.push({ level: 'warn', text: `Acquisition coûteuse : peu d'abonnés payants (${fmtInt(sub.paidTotal)}) pour ${fmtInt(sub.activatedFree)} gratuits actifs. → Concentrer l'acquisition sur des canaux qui convertissent, ou brider l'IA gratuite.` })
  }
  if (infra.storagePctOfLimit >= 90) {
    alerts.push({ level: 'bad', text: `Stockage simulé à ${fmtPct(infra.storagePctOfLimit)} de la limite déclarée (${settings.supabase_storage_limit_mb} Mo). → Passer Supabase à un plan supérieur ou réduire la taille moyenne des uploads.` })
  } else if (infra.storagePctOfLimit >= 70) {
    alerts.push({ level: 'warn', text: `Stockage simulé à ${fmtPct(infra.storagePctOfLimit)} de la limite déclarée (${settings.supabase_storage_limit_mb} Mo). → Surveiller la croissance et anticiper un plan supérieur.` })
  }
  if (alerts.length === 0) {
    alerts.push({ level: 'ok', text: 'Aucune alerte de coût : scénario sain dans les hypothèses actuelles.' })
  }

  return { costVariable, marginVariable, marginPct, status, alerts }
}

export function calculateBusinessOutcome(
  rev: RevenueResult, health: HealthResult, ai: CostResult, inp: SimulationInputs,
): BusinessOutcome {
  const marginVariable = health.marginVariable
  const marginAfterFixed = marginVariable - inp.fixedCostsMonthly
  // Provision (charges/taxes) appliquée uniquement sur une marge positive
  const potentialNetIncome = marginAfterFixed > 0
    ? marginAfterFixed * (1 - inp.taxProvisionPct / 100)
    : marginAfterFixed
  const incomeGap = potentialNetIncome - inp.targetNetIncome

  // Contribution nette approximative d'un abonné Premium supplémentaire
  const perPremiumNet = inp.premiumPrice * (1 - inp.premiumFeePct / 100)
  const perPremiumVarCost = ai.costAiPerPaid + (inp.storagePremiumMb / 1024) * inp.storageCostPerGbUsd
  const perPremiumContribution = perPremiumNet - perPremiumVarCost
  let premiumEquivNeeded: number | null = null
  if (perPremiumContribution > 0 && inp.taxProvisionPct < 100) {
    const requiredMarginAfterFixed = inp.targetNetIncome / (1 - inp.taxProvisionPct / 100)
    const requiredContribution = requiredMarginAfterFixed + inp.fixedCostsMonthly
    premiumEquivNeeded = Math.ceil(requiredContribution / perPremiumContribution)
  }
  return { marginVariable, marginAfterFixed, potentialNetIncome, incomeGap, perPremiumContribution, premiumEquivNeeded }
}

export function calculateRatios(
  funnel: FunnelResult, sub: SubscriberResult, rev: RevenueResult, ai: CostResult, health: HealthResult,
): RatiosResult {
  const activatedToPaidPct = funnel.activated > 0 ? (sub.paidTotal / funnel.activated) * 100 : 0
  const visitToPaidPct = funnel.visitors > 0 ? (sub.paidTotal / funnel.visitors) * 100 : 0
  const marginPerPaid = sub.paidTotal > 0 ? health.marginVariable / sub.paidTotal : 0
  return {
    visitToAccountPct: funnel.visitToAccountPct,
    accountToActivatedPct: funnel.accountToActivatedPct,
    activatedToPaidPct, visitToPaidPct,
    sharePremium: sub.paidTotal > 0 ? (sub.premium / sub.paidTotal) * 100 : 0,
    sharePro: sub.paidTotal > 0 ? (sub.pro / sub.paidTotal) * 100 : 0,
    shareEnterprise: sub.paidTotal > 0 ? (sub.enterprise / sub.paidTotal) * 100 : 0,
    arpuPaid: rev.arpuPaid, marginPerPaid,
    costAiPerActivated: ai.costAiPerActivated, costAiPerPaid: ai.costAiPerPaid,
    flags: {
      activatedToPaidOver100: activatedToPaidPct > 100,
      visitToPaidOver5: visitToPaidPct > 5,
      premiumConvOver10: activatedToPaidPct > 10,
      aiCostOverRevenue: rev.netRevenuePerActivated > 0
        ? ai.costAiPerActivated > rev.netRevenuePerActivated
        : ai.costAiPerActivated > 0,
    },
  }
}

export function evaluateScenarioPlausibility(
  funnel: FunnelResult, sub: SubscriberResult, ratios: RatiosResult, mode: SimMode, inp: SimulationInputs,
): PlausibilityResult {
  const reasons: string[] = []
  const recommendations: string[] = []
  let majorFlags = 0, minorFlags = 0

  let scenarioType = mode === 'hybrid' ? 'Hybride'
    : mode === 'installed' ? 'Base installée' : 'Launch / Acquisition'

  const b2bPaid = sub.pro + sub.enterprise
  if (b2bPaid > 0 && (funnel.activated < 50 || b2bPaid / Math.max(funnel.activated, 1) > 0.2)) {
    scenarioType = 'Commercial ciblé (B2B)'
    reasons.push('Abonnés Pro/Entreprise significatifs avec peu d’utilisateurs activés grand public : ressemble à une vente commerciale ciblée, pas à un lancement Product Hunt.')
  }

  // 1. Abonnés payants > activés (launch/hybride)
  if (sub.paidTotal > funnel.activated && (mode === 'launch' || mode === 'hybrid')) {
    majorFlags++
    reasons.push('Les abonnés payants dépassent les utilisateurs activés. Cohérent seulement pour une base installée, pas pour un lancement acquisition.')
    recommendations.push('Basculer en mode « Base installée » ou réduire le nombre d’abonnés directs.')
  }
  // 2. Visite → payant (pertinent seulement quand les abonnés viennent du funnel)
  if (mode === 'launch' || mode === 'hybrid') {
    if (ratios.visitToPaidPct > 5) {
      majorFlags++
      reasons.push(`Taux visite → payant de ${fmtPct(ratios.visitToPaidPct)} : irréaliste pour un lancement (repère sain < 2–3 %).`)
      recommendations.push('Réduire la conversion premium ou augmenter le volume de visiteurs.')
    } else if (ratios.visitToPaidPct > 3) {
      minorFlags++
      reasons.push(`Taux visite → payant de ${fmtPct(ratios.visitToPaidPct)} : optimiste pour un lancement.`)
    }
  }
  // 3. Activation très élevée
  if (inp.convAccountToActivated > 80) {
    minorFlags++
    reasons.push(`Activation compte → objet de ${fmtPct(inp.convAccountToActivated)} : très ambitieuse.`)
    recommendations.push('Comparer avec le taux d’activation observé et l’aligner si besoin.')
  }
  // 4. Conversion premium B2C très optimiste
  if ((mode === 'launch' || mode === 'hybrid') && inp.convToPremium > 10) {
    minorFlags++
    reasons.push(`Conversion premium de ${fmtPct(inp.convToPremium)} : très optimiste en B2C (repère 2–5 %).`)
    recommendations.push('Ramener la conversion premium autour de 2–5 %.')
  }
  // 5. Coût IA / activé > revenu net / activé
  if (ratios.flags.aiCostOverRevenue && sub.paidTotal > 0) {
    minorFlags++
    reasons.push('Le coût IA par utilisateur activé dépasse le revenu net par activé.')
    recommendations.push('Réduire l’usage IA gratuit, baisser le quota gratuit ou augmenter la conversion.')
  }

  let plausibility: Plausibility
  if (majorFlags >= 1 || minorFlags >= 2) plausibility = 'faible'
  else if (minorFlags === 1) plausibility = 'moyenne'
  else plausibility = 'forte'

  if (reasons.length === 0) reasons.push('Ratios du funnel dans des plages crédibles.')
  return { plausibility, scenarioType, reasons, recommendations }
}

export function computeSimulation(inp: SimulationInputs, mode: SimMode, settings: AppSettings) {
  const funnel = calculateFunnel(inp)
  const sub = calculateSubscribers(funnel, inp, mode)
  const rev = calculateRevenue(sub, inp)
  const ai = calculateAiCosts(sub, inp, settings)
  const infra = calculateInfraCosts(sub, inp, settings)
  const health = calculateScenarioHealth(sub, rev, ai, infra, settings)
  const business = calculateBusinessOutcome(rev, health, ai, inp)
  const ratios = calculateRatios(funnel, sub, rev, ai, health)
  const plausibility = evaluateScenarioPlausibility(funnel, sub, ratios, mode, inp)
  return { ...funnel, ...sub, ...rev, ...ai, ...infra, ...health, business, ratios, plausibility }
}

export function fmtInt(n: number) {
  return Math.round(n).toLocaleString('fr-FR')
}

export function fmtMoney(n: number) {
  return `${n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
}

export function fmtPct(n: number) {
  return `${n.toLocaleString('fr-FR', { maximumFractionDigits: 0 })} %`
}

/** Colonnes de app_settings lues par le back-office (onglets Quotas et Simulation). */
export const APP_SETTINGS_COLUMNS = 'free_ai_quota_monthly,free_objects_max,free_photos_per_object,premium_ai_quota_monthly,premium_photo_enhance_quota_monthly,pro_ai_quota_monthly,pro_photo_enhance_quota_monthly,free_value_estimate_monthly,premium_value_estimate_monthly,pro_value_estimate_monthly,assistant_daily_messages,max_collections_per_account,supabase_db_limit_mb,supabase_storage_limit_mb,supabase_plan_monthly_usd,supabase_egress_limit_gb,supabase_egress_used_gb,supabase_egress_reading_date,estimated_cost_per_ai_analysis_usd,estimated_cost_per_photo_enhance_usd,monthly_ai_spend_alert_usd'

/** Ligne de app_settings → AppSettings, valeurs par défaut comprises. */
export function normalizeAppSettings(appSettings: unknown): AppSettings {
  // PostgREST renvoie les colonnes NUMERIC en chaînes : sans cette normalisation,
  // une addition côté page concaténerait au lieu d'additionner.
  const raw = (appSettings ?? {}) as Record<string, unknown>
  const num = (key: string, fallback: number) => {
    const v = Number(raw[key])
    return Number.isFinite(v) ? v : fallback
  }
  return {
    free_ai_quota_monthly: num('free_ai_quota_monthly', 30),
    free_objects_max: num('free_objects_max', 30),
    free_photos_per_object: num('free_photos_per_object', 1),
    premium_ai_quota_monthly: num('premium_ai_quota_monthly', 60),
    premium_photo_enhance_quota_monthly: num('premium_photo_enhance_quota_monthly', 20),
    pro_ai_quota_monthly: num('pro_ai_quota_monthly', 300),
    pro_photo_enhance_quota_monthly: num('pro_photo_enhance_quota_monthly', 100),
    free_value_estimate_monthly: num('free_value_estimate_monthly', 3),
    premium_value_estimate_monthly: num('premium_value_estimate_monthly', 20),
    pro_value_estimate_monthly: num('pro_value_estimate_monthly', 60),
    assistant_daily_messages: num('assistant_daily_messages', 50),
    max_collections_per_account: num('max_collections_per_account', 200),
    supabase_db_limit_mb: num('supabase_db_limit_mb', 8192),
    supabase_storage_limit_mb: num('supabase_storage_limit_mb', 102400),
    supabase_plan_monthly_usd: num('supabase_plan_monthly_usd', 25),
    supabase_egress_limit_gb: num('supabase_egress_limit_gb', 250),
    supabase_egress_used_gb: num('supabase_egress_used_gb', 0),
    supabase_egress_reading_date: (raw.supabase_egress_reading_date as string | null) ?? null,
    estimated_cost_per_ai_analysis_usd: num('estimated_cost_per_ai_analysis_usd', 0.01),
    estimated_cost_per_photo_enhance_usd: num('estimated_cost_per_photo_enhance_usd', 0.039),
    monthly_ai_spend_alert_usd: num('monthly_ai_spend_alert_usd', 50),
  }
}
