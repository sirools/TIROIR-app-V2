// Déclaration fiscale des vendeurs (DAC7, CGI art. 1649 ter A). Module pur,
// sans réseau ni chiffrement : seuils, totaux par trimestre, vérification
// des informations fiscales, export pour la DGFiP. Le serveur est dans
// dac7Server.ts.
//
// Ce qu'on déclare, par vendeur et par année civile (directive 2021/514) :
//  - la contrepartie versée ou créditée, NETTE des commissions retenues,
//    par trimestre : ici le montant transféré au vendeur (seller_net),
//    rattaché au trimestre de son versement (released_at) ; une vente
//    remboursée après versement est reprise au vendeur, elle ne compte pas ;
//  - le nombre de ventes par trimestre ;
//  - les commissions retenues par Tiroir par trimestre (TTC) ;
//  - l'identité : nom, date de naissance, adresse, numéro fiscal et pays
//    de délivrance (ou, pour une société : raison sociale, adresse, numéro
//    fiscal, TVA), et l'IBAN s'il est connu.
// Vendeur exclu : moins de 30 ventes ET au plus 2 000 € dans l'année.

export const DAC7_MIN_SALES = 30
export const DAC7_MAX_EXCLUDED_CENTS = 200_000
/** On demande les informations un peu avant le seuil, pour les avoir au 31 décembre. */
export const DAC7_ASK_SALES = 25
export const DAC7_ASK_CENTS = 150_000
/** Relances : deux, à 30 jours d'écart ; versements retenus 30 jours après la seconde (≥ 60 jours après la demande). */
export const DAC7_REMINDER_DAYS = 30
export const DAC7_REMINDERS = 2

export type ReleasedOrder = {
  seller_id: string
  released_at: string | null
  status: string
  seller_net_cents: number | null
  seller_fee_ht_cents: number | null
  seller_fee_vat_cents: number | null
}

export type Quarter = { sales: number; netCents: number; feeCents: number }
export type SellerYear = { sellerId: string; sales: number; netCents: number; feeCents: number; quarters: [Quarter, Quarter, Quarter, Quarter] }

const emptyQ = (): Quarter => ({ sales: 0, netCents: 0, feeCents: 0 })

/** Totaux de l'année par vendeur : ventes versées (et non reprises) dans l'année civile. */
export function sellerYears(orders: ReleasedOrder[], year: number): SellerYear[] {
  const by = new Map<string, SellerYear>()
  for (const o of orders) {
    if (o.status !== 'fonds_verses' || !o.released_at) continue
    const at = new Date(o.released_at)
    if (at.getUTCFullYear() !== year) continue
    const s = by.get(o.seller_id) ?? { sellerId: o.seller_id, sales: 0, netCents: 0, feeCents: 0, quarters: [emptyQ(), emptyQ(), emptyQ(), emptyQ()] }
    const q = s.quarters[Math.floor(at.getUTCMonth() / 3)]
    const net = o.seller_net_cents ?? 0
    const fee = (o.seller_fee_ht_cents ?? 0) + (o.seller_fee_vat_cents ?? 0)
    q.sales++; q.netCents += net; q.feeCents += fee
    s.sales++; s.netCents += net; s.feeCents += fee
    by.set(o.seller_id, s)
  }
  return [...by.values()].sort((a, b) => b.netCents - a.netCents)
}

/** À déclarer : au moins 30 ventes, ou plus de 2 000 €. */
export const isReportable = (s: Pick<SellerYear, 'sales' | 'netCents'>) =>
  s.sales >= DAC7_MIN_SALES || s.netCents > DAC7_MAX_EXCLUDED_CENTS

/** Assez près du seuil pour demander les informations fiscales. */
export const shouldAsk = (s: Pick<SellerYear, 'sales' | 'netCents'>) =>
  s.sales >= DAC7_ASK_SALES || s.netCents >= DAC7_ASK_CENTS

// ── Étapes de la demande ──────────────────────────────────────────────
export type TaxProfileState = {
  requested_at: string | null
  reminders: number
  last_reminder_at: string | null
  held_at: string | null
  completed_at: string | null
}
export type TaxStatus = 'none' | 'requested' | 'held' | 'complete'

export function taxStatus(p: TaxProfileState | null): TaxStatus {
  if (!p) return 'none'
  if (p.completed_at) return 'complete'
  if (p.held_at) return 'held'
  return p.requested_at ? 'requested' : 'none'
}

/** Ce qu'il faut faire aujourd'hui pour un vendeur près du seuil. */
export function nextTaxStep(p: TaxProfileState | null, now: number): 'request' | 'remind' | 'hold' | null {
  const st = taxStatus(p)
  if (st === 'complete' || st === 'held') return null
  if (st === 'none' || !p?.requested_at) return 'request'
  const since = now - Date.parse(p.last_reminder_at ?? p.requested_at)
  if (since < DAC7_REMINDER_DAYS * 86_400_000) return null
  return p.reminders < DAC7_REMINDERS ? 'remind' : 'hold'
}

// ── Informations fiscales ─────────────────────────────────────────────
export type Address = { line1: string; line2?: string; postalCode: string; city: string; country: string }
export type TaxIdentity =
  | { kind: 'individual'; firstName: string; lastName: string; birthDate: string; address: Address; tin: string; tinCountry: string; iban?: string }
  | { kind: 'entity'; legalName: string; address: Address; tin: string; tinCountry: string; vatNumber?: string; iban?: string }

export type TaxField = 'firstName' | 'lastName' | 'birthDate' | 'legalName' | 'line1' | 'postalCode' | 'city' | 'country' | 'tin' | 'tinCountry' | 'vatNumber' | 'iban'

const clean = (v: unknown, max = 120) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const compact = (v: unknown) => (typeof v === 'string' ? v.replace(/[\s.\-]/g, '').toUpperCase() : '')
const isCountry = (c: string) => /^[A-Z]{2}$/.test(c)

/**
 * Numéro fiscal français (SPI) : 13 chiffres, le premier de 0 à 3 ; les trois
 * derniers sont la clé, reste de la division des dix premiers par 511.
 */
export function validFrenchTin(tin: string): boolean {
  if (!/^[0-3]\d{12}$/.test(tin)) return false
  return Number(tin.slice(0, 10)) % 511 === Number(tin.slice(10))
}

/** SIREN (9 chiffres) ou SIRET (14), clé de Luhn. */
export function validSiren(n: string): boolean {
  if (!/^(\d{9}|\d{14})$/.test(n)) return false
  let sum = 0
  for (let i = 0; i < n.length; i++) {
    let d = Number(n[n.length - 1 - i])
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9 }
    sum += d
  }
  return sum % 10 === 0
}

/** IBAN : pays, longueur plausible, clé modulo 97. */
export function validIban(raw: string): boolean {
  const iban = compact(raw)
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) return false
  const moved = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, c => String(c.charCodeAt(0) - 55))
  let rest = 0
  for (const ch of moved) rest = (rest * 10 + Number(ch)) % 97
  return rest === 1
}

function validBirthDate(v: string, now: number): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const t = Date.parse(`${v}T00:00:00Z`)
  if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== v) return false
  const age = (now - t) / (365.25 * 86_400_000)
  return age >= 18 && age < 120
}

/** Vérifie et normalise ce que le vendeur a saisi ; renvoie les champs fautifs sinon. */
export function parseTaxIdentity(input: unknown, now = Date.now()): { ok: true; value: TaxIdentity } | { ok: false; fields: TaxField[] } {
  const i = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const a = (i.address && typeof i.address === 'object' ? i.address : {}) as Record<string, unknown>
  const bad: TaxField[] = []
  const address: Address = {
    line1: clean(a.line1), postalCode: clean(a.postalCode, 12), city: clean(a.city, 80), country: compact(a.country),
    ...(clean(a.line2) ? { line2: clean(a.line2) } : {}),
  }
  if (address.line1.length < 3) bad.push('line1')
  if (!address.postalCode) bad.push('postalCode')
  if (address.city.length < 1) bad.push('city')
  if (!isCountry(address.country)) bad.push('country')
  const tinCountry = compact(i.tinCountry) || address.country
  const tin = compact(i.tin)
  if (!isCountry(tinCountry)) bad.push('tinCountry')
  const iban = compact(i.iban)
  if (iban && !validIban(iban)) bad.push('iban')

  if (i.kind === 'entity') {
    const legalName = clean(i.legalName)
    const vatNumber = compact(i.vatNumber)
    if (legalName.length < 2) bad.push('legalName')
    if (tinCountry === 'FR' ? !validSiren(tin) : !/^[A-Z0-9]{5,20}$/.test(tin)) bad.push('tin')
    if (vatNumber && !/^[A-Z]{2}[A-Z0-9]{8,12}$/.test(vatNumber)) bad.push('vatNumber')
    if (bad.length) return { ok: false, fields: bad }
    return { ok: true, value: { kind: 'entity', legalName, address, tin, tinCountry, ...(vatNumber ? { vatNumber } : {}), ...(iban ? { iban } : {}) } }
  }
  const firstName = clean(i.firstName, 80)
  const lastName = clean(i.lastName, 80)
  const birthDate = clean(i.birthDate, 10)
  if (!firstName) bad.push('firstName')
  if (!lastName) bad.push('lastName')
  if (!validBirthDate(birthDate, now)) bad.push('birthDate')
  if (tinCountry === 'FR' ? !validFrenchTin(tin) : !/^[A-Z0-9]{5,20}$/.test(tin)) bad.push('tin')
  if (bad.length) return { ok: false, fields: bad }
  return { ok: true, value: { kind: 'individual', firstName, lastName, birthDate, address, tin, tinCountry, ...(iban ? { iban } : {}) } }
}

/** Ce qu'on remontre au vendeur de sa fiche : jamais le numéro entier. */
export function maskedIdentity(v: TaxIdentity): { kind: TaxIdentity['kind']; name: string; tin: string; country: string } {
  return {
    kind: v.kind,
    name: v.kind === 'entity' ? v.legalName : `${v.firstName} ${v.lastName}`,
    tin: `•••• ${v.tin.slice(-3)}`,
    country: v.tinCountry,
  }
}

// ── Export pour la déclaration ────────────────────────────────────────
export type Dac7Line = { seller: SellerYear; identity: TaxIdentity | null; email: string | null }

const HEADER = [
  'Type', 'Nom ou raison sociale', 'Prénom', 'Date de naissance', 'Adresse', 'Code postal', 'Ville', 'Pays',
  'N° fiscal', 'Pays du n° fiscal', 'N° TVA', 'IBAN', 'E-mail',
  'Ventes', 'Montant net', 'Commissions',
  'T1 ventes', 'T1 montant', 'T1 commissions', 'T2 ventes', 'T2 montant', 'T2 commissions',
  'T3 ventes', 'T3 montant', 'T3 commissions', 'T4 ventes', 'T4 montant', 'T4 commissions',
]

/** CSV (tableur français) des vendeurs à déclarer, pour le formulaire en ligne de la DGFiP. */
export function dac7Csv(lines: Dac7Line[]): string {
  const cell = (v: string | number) => {
    const s = typeof v === 'number' ? (v / 100).toFixed(2).replace('.', ',') : v
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const rows = lines.map(({ seller: s, identity: id, email }) => {
    const a = id?.address
    const ident = !id ? ['à compléter', '', '', '', '', '', '', '', '', '', '', '']
      : id.kind === 'entity'
        ? ['société', id.legalName, '', '', [a!.line1, a!.line2].filter(Boolean).join(', '), a!.postalCode, a!.city, a!.country, id.tin, id.tinCountry, id.vatNumber ?? '', id.iban ?? '']
        : ['particulier', id.lastName, id.firstName, id.birthDate, [a!.line1, a!.line2].filter(Boolean).join(', '), a!.postalCode, a!.city, a!.country, id.tin, id.tinCountry, '', id.iban ?? '']
    return [
      ...ident.map(cell), cell(email ?? ''),
      String(s.sales), cell(s.netCents), cell(s.feeCents),
      ...s.quarters.flatMap(q => [String(q.sales), cell(q.netCents), cell(q.feeCents)]),
    ].join(';')
  })
  return '﻿' + [HEADER.join(';'), ...rows].join('\r\n') + '\r\n'
}
