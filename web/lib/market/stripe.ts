// Tiroir Market — appels Stripe Connect (fetch, sans SDK, client de
// lib/stripe/api.ts), avec les clés du Market (marketStripeEnv).
//
// Montage (vérifié dans la doc Stripe le 05/12/2026, strategie/tiroir-market.md § 3) :
//   - charges et transferts SÉPARÉS : l'acheteur paie la plateforme, les
//     fonds restent sur le solde Stripe de Tiroir, le transfert au vendeur
//     part à la libération (source_transaction = la charge) ;
//   - comptes connectés créés avec les « controller properties » (les types
//     Express / Custom sont dépréciés) : tableau de bord Express, frais et
//     pertes à la charge de la plateforme, KYC collecté par Stripe,
//     capacité `transfers` seule ;
//   - pas d'on_behalf_of : Tiroir reste le marchand de la transaction.
//
// Chaque écriture porte une clé d'idempotence dérivée de la commande :
// rejouée (cron, webhook, double clic), elle ne transfère ni ne rembourse
// deux fois.
import type { StripeCall } from '../stripe/api'
import { consumerInvoiceFooter, type Env } from '../stripeConfig'
import type { OrderAmounts } from './fees'
import { buyerOfSession, type BuyerDetails } from './saleInvoice'

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? v as Record<string, unknown> : {})
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)

// ── Vendeurs : compte connecté et onboarding ────────────────────────
/**
 * Clé d'idempotence de la création du compte : la même pendant 5 minutes
 * (double clic), puis une autre. Stripe garde aussi les REFUS, au moins
 * 24 h : avec une clé fixe, une erreur corrigée entre-temps (Connect pas
 * encore validé, le 21/12/2026) était resservie à chaque essai.
 */
export const accountKey = (userId: string, now = Date.now()): string => `market-account-${userId}-${Math.floor(now / 300_000)}`

export async function createConnectedAccount(stripe: StripeCall, p: { userId: string; email: string | null }): Promise<string> {
  const account = await stripe<{ id: string }>('POST', '/v1/accounts', {
    country: 'FR',
    email: p.email ?? undefined,
    business_type: 'individual',
    controller: {
      fees: { payer: 'application' },
      losses: { payments: 'application' },
      requirement_collection: 'stripe',
      stripe_dashboard: { type: 'express' },
    },
    capabilities: { transfers: { requested: true } },
    business_profile: { product_description: 'Vente d’objets personnels entre membres sur Tiroir Market' },
    metadata: { user_id: p.userId, app: 'tiroir_market' },
  }, { idempotencyKey: accountKey(p.userId) })
  return account.id
}

export async function onboardingLink(stripe: StripeCall, accountId: string, returnUrl: string, refreshUrl: string): Promise<string> {
  const link = await stripe<{ url: string }>('POST', '/v1/account_links', {
    account: accountId,
    type: 'account_onboarding',
    return_url: returnUrl,
    refresh_url: refreshUrl,
    collection_options: { fields: 'eventually_due' },
  })
  return link.url
}

/** Lien vers le tableau de bord Express du vendeur (versements, RIB). */
export async function dashboardLink(stripe: StripeCall, accountId: string): Promise<string> {
  const link = await stripe<{ url: string }>('POST', `/v1/accounts/${accountId}/login_links`, {})
  return link.url
}

/**
 * Le compte bancaire de versement du vendeur, tel que Stripe le garde : la
 * banque et les 4 derniers chiffres de l'IBAN, jamais l'IBAN entier. Tiroir
 * ne stocke rien (décision du 20/12/2026) : relu chez Stripe à l'affichage.
 */
export type PayoutBank = { bankName: string | null; last4: string; country: string | null; status: 'ok' | 'error' }

export function payoutBankOf(list: Record<string, unknown>): PayoutBank | null {
  const rows = (Array.isArray(list.data) ? list.data : []).map(obj).filter(r => r.object === 'bank_account' && str(r.last4))
  const row = rows.find(r => r.default_for_currency === true) ?? rows[0]
  if (!row) return null
  const last4 = String(row.last4).replace(/[^0-9A-Za-z]/g, '').slice(-4)
  if (!last4) return null
  return {
    bankName: str(row.bank_name),
    last4,
    country: str(row.country),
    // Stripe marque « errored » un compte sur lequel un versement a échoué.
    status: row.status === 'errored' || row.status === 'verification_failed' ? 'error' : 'ok',
  }
}

export async function payoutBank(stripe: StripeCall, accountId: string): Promise<PayoutBank | null> {
  const list = await stripe<Record<string, unknown>>('GET', `/v1/accounts/${accountId}/external_accounts`, { object: 'bank_account', limit: 5 })
  return payoutBankOf(list)
}

export type SellerState = {
  details_submitted: boolean
  transfers_active: boolean
  payouts_enabled: boolean
  requirements_due: string[]
}

/** État d'un compte connecté, tel que Stripe le renvoie (GET ou account.updated). */
export function sellerStateOf(account: Record<string, unknown>): SellerState {
  const req = obj(account.requirements)
  const due = [...(Array.isArray(req.currently_due) ? req.currently_due : []), ...(Array.isArray(req.past_due) ? req.past_due : [])]
  return {
    details_submitted: account.details_submitted === true,
    transfers_active: obj(account.capabilities).transfers === 'active',
    payouts_enabled: account.payouts_enabled === true,
    requirements_due: Array.from(new Set(due.filter((x): x is string => typeof x === 'string'))).slice(0, 50),
  }
}

/**
 * L'état montré au vendeur dans « Mes ventes » :
 *   none       : pas encore de compte ;
 *   incomplete : Stripe attend encore des informations (identité, RIB…) ;
 *   review     : tout est donné, Stripe vérifie ;
 *   active     : paiements en ligne ouverts.
 * Tant qu'il n'est pas « active », la vente reste en main propre.
 */
export type SellerStatus = 'none' | 'incomplete' | 'review' | 'active'
export function sellerStatus(s: Pick<SellerState, 'details_submitted' | 'transfers_active' | 'requirements_due'> | null | undefined): SellerStatus {
  if (!s) return 'none'
  if (s.details_submitted && s.transfers_active) return 'active'
  if (!s.details_submitted || s.requirements_due.length > 0) return 'incomplete'
  return 'review'
}

/** Un vendeur peut publier quand Stripe a tout et que les transferts sont actifs. */
export const sellerReady = (s: Pick<SellerState, 'details_submitted' | 'transfers_active'> | null | undefined) =>
  !!s && s.details_submitted && s.transfers_active

// ── Clients : enregistrer un moyen de paiement (SetupIntent) ───────
export async function createCustomer(stripe: StripeCall, p: { userId: string; email: string | null }): Promise<string> {
  const c = await stripe<{ id: string }>('POST', '/v1/customers', {
    email: p.email ?? undefined,
    metadata: { user_id: p.userId, app: 'tiroir_market' },
  }, { idempotencyKey: `market-customer-${p.userId}` })
  return c.id
}

/**
 * Checkout en mode « setup » : la carte est enregistrée chez Stripe pour
 * pouvoir enchérir. Elle n'est jamais débitée à l'insu du membre : le
 * gagnant revient payer lui-même (paymentCheckout).
 */
export async function setupCheckout(stripe: StripeCall, p: {
  customer: string; userId: string; locale: string; successUrl: string; cancelUrl: string; notice: string
}): Promise<string> {
  const session = await stripe<{ url: string }>('POST', '/v1/checkout/sessions', {
    mode: 'setup',
    customer: p.customer,
    payment_method_types: ['card'],
    setup_intent_data: { metadata: { kind: 'market_setup', user_id: p.userId } },
    metadata: { kind: 'market_setup', user_id: p.userId },
    custom_text: { submit: { message: p.notice } },
    locale: checkoutLocale(p.locale),
    success_url: p.successUrl,
    cancel_url: p.cancelUrl,
  })
  return session.url
}

const checkoutLocale = (l: string) => (['fr', 'en', 'de', 'es', 'pt'].includes(l) ? l : 'fr')

/** Moyen de paiement d'une session « setup » terminée. */
export async function paymentMethodOfSetupSession(stripe: StripeCall, session: Record<string, unknown>): Promise<string | null> {
  const si = session.setup_intent
  const intent = typeof si === 'string' ? await stripe('GET', `/v1/setup_intents/${si}`) : obj(si)
  if (intent.status !== 'succeeded') return null
  return str(intent.payment_method) ?? str(obj(intent.payment_method).id)
}

// ── Paiement du gagnant ─────────────────────────────────────────────
export type PaymentLabels = { item: string; shipping: string; fee: string; description: string }

/**
 * Checkout « payment », en session : l'acheteur paie lui-même (3-D Secure,
 * Apple Pay). Trois lignes : l'objet (vendu par le membre), le port, les
 * frais de service Tiroir TTC (la facture détaillant HT et TVA est émise à
 * part, à la libération). La charge reste sur le compte de Tiroir
 * (transfer_group = la commande) jusqu'au transfert.
 */
export async function paymentCheckout(stripe: StripeCall, p: {
  orderId: string; customer: string; amounts: OrderAmounts; handDelivery: boolean
  labels: PaymentLabels; locale: string; successUrl: string; cancelUrl: string; expiresAt: number
}): Promise<{ id: string; url: string }> {
  const meta = { kind: 'market_order', order_id: p.orderId }
  const line = (name: string, cents: number) => ({ price_data: { currency: 'eur', unit_amount: cents, product_data: { name } }, quantity: 1 })
  const lines = [line(p.labels.item, p.amounts.priceCents)]
  if (p.amounts.shippingCents > 0) lines.push(line(p.labels.shipping, p.amounts.shippingCents))
  lines.push(line(p.labels.fee, p.amounts.buyerFeeHtCents + p.amounts.buyerFeeVatCents))
  return stripe<{ id: string; url: string }>('POST', '/v1/checkout/sessions', {
    mode: 'payment',
    managed_payments: { enabled: false },
    customer: p.customer,
    // Carte (et Apple Pay / Google Pay) seulement : un moyen asynchrone
    // (SEPA) ne se prête pas au transfert depuis la charge.
    payment_method_types: ['card'],
    line_items: lines,
    payment_intent_data: { transfer_group: `market_${p.orderId}`, metadata: meta, description: p.labels.description },
    ...(p.handDelivery ? {} : { shipping_address_collection: { allowed_countries: ['FR'] } }),
    metadata: meta,
    client_reference_id: p.orderId,
    expires_at: p.expiresAt,
    locale: checkoutLocale(p.locale),
    success_url: p.successUrl,
    cancel_url: p.cancelUrl,
  })
}

/** Échéance d'une session Checkout : entre 30 min et 24 h (bornes Stripe), et pas après la date limite de paiement. */
export function checkoutExpiry(payBy: number, now: number = Date.now()): number {
  const min = now + 31 * 60_000
  const max = now + 23.5 * 3600_000
  return Math.floor(Math.max(min, Math.min(max, payBy)) / 1000)
}

export type PaidSession = {
  orderId: string
  sessionId: string
  paymentIntent: string
  chargeId: string | null
  amountTotal: number
  shippingAddress: Record<string, unknown> | null
  /** Nom, adresse de facturation, n° de TVA : pour la facture du vendeur (saleInvoice.ts). */
  buyer?: BuyerDetails | null
}

/** Session de paiement terminée et payée, avec sa charge (pour le transfert). */
export async function paidSession(stripe: StripeCall, s: Record<string, unknown>): Promise<PaidSession | null> {
  const orderId = str(obj(s.metadata).order_id)
  const pi = str(s.payment_intent) ?? str(obj(s.payment_intent).id)
  if (obj(s.metadata).kind !== 'market_order' || !orderId || !pi || s.payment_status !== 'paid') return null
  let chargeId: string | null = null
  try {
    const intent = await stripe('GET', `/v1/payment_intents/${pi}`)
    chargeId = str(intent.latest_charge) ?? str(obj(intent.latest_charge).id)
  } catch { /* la charge sera relue au transfert */ }
  // Ancienne place (API ≤ 2025-02) ou nouvelle (collected_information), selon la version du webhook.
  const ship = Object.keys(obj(s.shipping_details)).length ? obj(s.shipping_details) : obj(obj(s.collected_information).shipping_details)
  const address = Object.keys(obj(ship.address)).length ? { name: str(ship.name), ...obj(ship.address) } : null
  return {
    orderId, sessionId: String(s.id), paymentIntent: pi, chargeId,
    amountTotal: Number(s.amount_total ?? 0), shippingAddress: address,
    buyer: buyerOfSession(s),
  }
}

export async function chargeOfPaymentIntent(stripe: StripeCall, pi: string): Promise<string | null> {
  const intent = await stripe('GET', `/v1/payment_intents/${pi}`)
  return str(intent.latest_charge) ?? str(obj(intent.latest_charge).id)
}

// ── Libération et remboursement ─────────────────────────────────────
export async function transferToSeller(stripe: StripeCall, p: {
  orderId: string; amountCents: number; destination: string; chargeId: string; description: string
}): Promise<string> {
  const t = await stripe<{ id: string }>('POST', '/v1/transfers', {
    amount: p.amountCents,
    currency: 'eur',
    destination: p.destination,
    source_transaction: p.chargeId,
    transfer_group: `market_${p.orderId}`,
    description: p.description,
    metadata: { kind: 'market_order', order_id: p.orderId },
  }, { idempotencyKey: `market-transfer-${p.orderId}` })
  return t.id
}

/** Annule un transfert déjà fait (remboursement après versement : décision de l'admin). */
export async function reverseTransfer(stripe: StripeCall, orderId: string, transferId: string): Promise<void> {
  await stripe('POST', `/v1/transfers/${transferId}/reversals`, {
    metadata: { kind: 'market_order', order_id: orderId },
  }, { idempotencyKey: `market-reversal-${orderId}` })
}

/** Remboursement intégral de l'acheteur (commission acheteur comprise). */
export async function refundBuyer(stripe: StripeCall, orderId: string, paymentIntent: string, reason: string): Promise<string> {
  const r = await stripe<{ id: string }>('POST', '/v1/refunds', {
    payment_intent: paymentIntent,
    reason: 'requested_by_customer',
    metadata: { kind: 'market_order', order_id: orderId, motif: reason.slice(0, 200) },
  }, { idempotencyKey: `market-refund-${orderId}` })
  return r.id
}

// ── Factures de commission ──────────────────────────────────────────
export type InvoiceResult = { id: string; number: string | null; htCents: number; vatCents: number; hostedUrl: string | null; pdfUrl: string | null }

/**
 * Facture de Tiroir pour sa commission (vendeur ou acheteur), dans Stripe
 * Invoicing : même numérotation `TIROIR-` que les abonnements, TVA par le
 * taux Stripe « HT + 20 % », marquée payée hors Stripe (le montant est
 * déjà retenu sur la vente). Elle entre dans l'export TVA mensuel.
 */
export async function commissionInvoice(stripe: StripeCall, p: {
  orderId: string; party: 'seller' | 'buyer'; customer: string; htCents: number
  taxRateId: string | null; description: string; env?: Env
}): Promise<InvoiceResult> {
  const key = `market-invoice-${p.party}-${p.orderId}`
  const meta = { kind: 'market_commission', order_id: p.orderId, party: p.party }
  const invoice = await stripe<{ id: string }>('POST', '/v1/invoices', {
    customer: p.customer,
    currency: 'eur',
    collection_method: 'charge_automatically',
    auto_advance: false,
    pending_invoice_items_behavior: 'exclude',
    description: p.description,
    footer: consumerInvoiceFooter(p.env),
    metadata: meta,
  }, { idempotencyKey: `${key}-create` })
  await stripe('POST', '/v1/invoiceitems', {
    customer: p.customer,
    invoice: invoice.id,
    currency: 'eur',
    amount: p.htCents,
    description: p.description,
    ...(p.taxRateId ? { tax_rates: [p.taxRateId] } : {}),
    metadata: meta,
  }, { idempotencyKey: `${key}-item` })
  await stripe('POST', `/v1/invoices/${invoice.id}/finalize`, { auto_advance: false }, { idempotencyKey: `${key}-finalize` })
  const paid = await stripe('POST', `/v1/invoices/${invoice.id}/pay`, { paid_out_of_band: true }, { idempotencyKey: `${key}-pay` })
  const total = Number(paid.total ?? 0)
  const tax = Number(paid.tax ?? 0)
  return {
    id: invoice.id, number: str(paid.number), htCents: total - tax, vatCents: tax,
    hostedUrl: str(paid.hosted_invoice_url), pdfUrl: str(paid.invoice_pdf),
  }
}

export type CreditNoteResult = { id: string; number: string | null; pdfUrl: string | null }

/**
 * Avoir annulant une facture de commission (vente remboursée après versement :
 * Tiroir rend sa commission). Avoir intégral de la ligne, TVA comprise ; la
 * facture ayant été réglée hors Stripe (commission retenue sur la vente),
 * l'avoir l'est aussi (`out_of_band_amount`). Idempotent par commande.
 */
export async function commissionCreditNote(stripe: StripeCall, p: {
  orderId: string; party: 'seller' | 'buyer'; invoiceId: string; memo: string
}): Promise<CreditNoteResult> {
  const invoice = await stripe('GET', `/v1/invoices/${p.invoiceId}`)
  const lines = await stripe<{ data: { id: string; quantity?: number | null }[] }>('GET', `/v1/invoices/${p.invoiceId}/lines`, { limit: 10 })
  const note = await stripe('POST', '/v1/credit_notes', {
    invoice: p.invoiceId,
    lines: lines.data.map(l => ({ type: 'invoice_line_item', invoice_line_item: l.id, quantity: l.quantity ?? 1 })),
    out_of_band_amount: Number(invoice.total ?? 0),
    reason: 'order_change',
    memo: p.memo.slice(0, 500),
    metadata: { kind: 'market_commission_credit', order_id: p.orderId, party: p.party },
  }, { idempotencyKey: `market-credit-${p.party}-${p.orderId}` })
  return { id: String(note.id), number: str(note.number), pdfUrl: str(note.pdf) }
}
