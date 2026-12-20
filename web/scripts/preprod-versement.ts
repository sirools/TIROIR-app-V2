// Versement au vendeur et sa reprise, contre Stripe en mode TEST, avec un
// VRAI compte vendeur de test activé (PREPROD_SELLER_ID : son compte Tiroir de
// préprod, relié à un compte Stripe connecté actif dans market_sellers).
//   A. paiement → remis → « J'ai bien reçu » → transfert au vendeur (prix − 5 %),
//      puis remboursement décidé au back-office : transfert repris, acheteur remboursé ;
//   B. paiement → versement → remboursement fait dans Stripe (comme depuis le
//      tableau de bord) → le webhook de l'aperçu reprend le versement tout seul ;
//   et, dans les deux cas, la facture de commission annulée par un avoir.
// Acheteur de test créé puis supprimé ; objets et commandes de test supprimés.
//
//   PREPROD_URL=… PREPROD_SERVICE_KEY=… PREPROD_SELLER_ID=… MARKET_ENABLED=1 MARKET_STRIPE_MODE=test \
//   MARKET_STRIPE_SECRET_KEY=sk_test_… MARKET_STRIPE_TAX_RATE_ID=… BILLING_VAT_MODE=… \
//   NEXT_PUBLIC_SUPABASE_URL=… NEXT_PUBLIC_SUPABASE_ANON_KEY=… npx vite-node scripts/preprod-versement.ts
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const URL = process.env.PREPROD_URL ?? ''
const KEY = process.env.PREPROD_SERVICE_KEY ?? ''
const SK = process.env.MARKET_STRIPE_SECRET_KEY ?? ''
const SELLER = process.env.PREPROD_SELLER_ID ?? ''
if (!URL.includes('qjcwunmfhgkflebguoxo')) throw new Error('Préprod seulement (qjcwunmfhgkflebguoxo).')
if (!SK.startsWith('sk_test_')) throw new Error('Clé Stripe de TEST seulement.')
if (!SELLER) throw new Error('PREPROD_SELLER_ID manquant')
delete process.env.RESEND_API_KEY
delete process.env.TORIX_OWNER_EMAIL

const admin: SupabaseClient = createClient(URL, KEY, { auth: { persistSession: false } })
const results: boolean[] = []
const check = (step: string, ok: boolean, detail?: unknown) => {
  results.push(ok)
  console.log(`${ok ? 'OK ' : 'KO '} ${step}${detail === undefined ? '' : `  ${JSON.stringify(detail)}`}`)
}
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

async function stripe<T = Record<string, unknown>>(method: 'GET' | 'POST', path: string, params: Record<string, string> = {}): Promise<T> {
  const res = await fetch(`https://api.stripe.com${path}`, {
    method, headers: { Authorization: `Bearer ${SK}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: method === 'POST' ? new URLSearchParams(params).toString() : undefined,
  })
  const body = await res.json() as T & { error?: { message: string } }
  if (!res.ok) throw new Error(`Stripe ${path} : ${body.error?.message}`)
  return body
}

async function main() {
  const sales = await import('../lib/market/sales')
  const { engineDeps } = await import('../lib/market/deps')
  const { markPaid, declareShipment, confirmReceived, adminDecide } = await import('../lib/market/engine')
  const pay = sales.salesPayments()
  if (!pay) throw new Error('variables MARKET_* absentes')
  const d = engineDeps(admin, pay.env, pay.cfg)
  const { data: sellerRow } = await admin.from('market_sellers').select('stripe_account_id, transfers_active').eq('user_id', SELLER).eq('stripe_mode', 'test').single()
  if (!sellerRow?.transfers_active) throw new Error('le vendeur de test n’est pas actif')
  const account = sellerRow.stripe_account_id as string

  const { data: u } = await admin.auth.admin.createUser({ email: `audit-versement-${Date.now()}@example.test`, email_confirm: true })
  const buyer = u.user!.id
  const p = `vers${Date.now() % 100000}`
  await admin.from('profiles').upsert({ id: buyer, display_name: 'Audit acheteur', pseudo: p, pseudo_key: p })
  const objects: string[] = []
  const orders: string[] = []
  async function creditOf(orderId: string) {
    const { data } = await admin.from('market_invoices').select('credit_note_id, credit_note_number').eq('order_id', orderId).eq('party', 'seller').maybeSingle()
    if (!data?.credit_note_id) return null
    const note = await stripe<{ total: number; status: string; invoice: string }>('GET', `/v1/credit_notes/${data.credit_note_id}`)
    return { number: data.credit_note_number as string, total: note.total, status: note.status }
  }

  async function paidAndReceived(title: string, euros: number) {
    const { data: obj } = await admin.from('objects').insert({ user_id: SELLER, title, status: 'for_sale', sale_price: euros, value_currency: 'EUR' }).select('id').single()
    objects.push(obj!.id as string)
    const shareToken = `auditvers${Date.now()}${Math.random().toString(36).slice(2, 6)}`
    await admin.from('share_links').insert({ user_id: SELLER, token: shareToken, object_ids: [obj!.id], options: {} })
    const started = await sales.startSalePayment(admin, { ref: { source: 'fixed', shareToken, objectId: obj!.id }, buyerId: buyer, buyerEmail: null, delivery: 'hand', locale: 'fr', origin: 'https://preprod.invalid' })
    if (!started.ok) throw new Error(`Checkout : ${started.error}`)
    orders.push(started.orderId)
    const pi = await stripe<{ id: string; latest_charge: string }>('POST', '/v1/payment_intents', {
      amount: String(euros * 100), currency: 'eur', 'automatic_payment_methods[enabled]': 'true', 'automatic_payment_methods[allow_redirects]': 'never',
      payment_method: 'pm_card_visa', confirm: 'true', transfer_group: `market_${started.orderId}`,
      'metadata[kind]': 'market_order', 'metadata[order_id]': started.orderId,
    })
    await markPaid(d, { orderId: started.orderId, sessionId: 'cs_audit', paymentIntent: pi.id, chargeId: pi.latest_charge, amountTotal: euros * 100, shippingAddress: null })
    await declareShipment(d, (await sales.getSaleOrder(admin, started.orderId))!, SELLER)
    await confirmReceived(d, (await sales.getSaleOrder(admin, started.orderId))!, buyer)
    return { orderId: started.orderId, pi: pi.id }
  }

  try {
    // ── A. Versement, puis remboursement décidé au back-office ──
    const a = await paidAndReceived('Audit versement A', 60)
    const oa = (await sales.getSaleOrder(admin, a.orderId))!
    const tr = await stripe<{ amount: number; destination: string; reversed: boolean; amount_reversed: number }>('GET', `/v1/transfers/${oa.transfer_id}`)
    check('« J’ai bien reçu » : versé au vendeur, 57 € sur 60 € (5 % retenus)', oa.status === 'fonds_verses' && tr.destination === account && tr.amount === 5_700, { status: oa.status, amount: tr.amount })
    const { data: inv } = await admin.from('market_invoices').select('party, ht_cents, vat_cents, number').eq('order_id', a.orderId)
    const fee = (inv ?? []).find(i => i.party === 'seller')
    check('facture de commission au vendeur : 3 € TTC', !!fee && Number(fee.ht_cents) + Number(fee.vat_cents) === 300, inv)
    const decided = await adminDecide(d, a.orderId, 'refund', 'audit : remboursement après versement')
    const tr2 = await stripe<{ reversed: boolean; amount_reversed: number }>('GET', `/v1/transfers/${oa.transfer_id}`)
    const refA = await stripe<{ data: { amount: number; status: string }[] }>('GET', `/v1/refunds?payment_intent=${a.pi}`)
    check('back-office « Rembourser » après versement : 57 € repris au vendeur, 60 € rendus',
      decided === 'refunded' && tr2.reversed && tr2.amount_reversed === 5_700 && refA.data[0]?.amount === 6_000,
      { reversed: tr2.amount_reversed, refund: refA.data.map(r => [r.amount, r.status]) })

    const cnA = await creditOf(a.orderId)
    check('avoir émis sur la facture de commission : 3 € TTC', cnA?.total === 300 && cnA.status === 'issued', cnA)
    await adminDecide(d, a.orderId, 'refund', 'rejoué')
    const { data: invA } = await admin.from('market_invoices').select('credit_note_id').eq('order_id', a.orderId)
    const notesA = await stripe<{ data: unknown[] }>('GET', `/v1/credit_notes?invoice=${(await admin.from('market_invoices').select('stripe_invoice_id').eq('order_id', a.orderId).single()).data!.stripe_invoice_id}`)
    check('remboursement rejoué : toujours un seul avoir', invA?.length === 1 && notesA.data.length === 1)

    // ── B. Versement, puis remboursement fait dans Stripe → webhook de l'aperçu ──
    const b = await paidAndReceived('Audit versement B', 40)
    const ob = (await sales.getSaleOrder(admin, b.orderId))!
    check('second versement : 38 € au vendeur', ob.status === 'fonds_verses' && !!ob.transfer_id)
    await stripe('POST', '/v1/refunds', { payment_intent: b.pi })
    let after = ob
    for (let i = 0; i < 15 && after.status !== 'rembourse'; i++) { await sleep(3000); after = (await sales.getSaleOrder(admin, b.orderId))! }
    const trB = await stripe<{ reversed: boolean; amount_reversed: number }>('GET', `/v1/transfers/${ob.transfer_id}`)
    check('remboursé dans Stripe : le webhook de l’aperçu note la commande et reprend les 38 €',
      after.status === 'rembourse' && trB.amount_reversed === 3_800, { status: after.status, reversed: trB.amount_reversed })
    // L'aperçu peut tourner sur un code plus ancien : l'avoir manquant est
    // rattrapé dès que le remboursement repasse (clic de l'admin, webhook rejoué).
    if (!(await creditOf(b.orderId))) await adminDecide(d, b.orderId, 'refund', 'rattrapage de l’avoir')
    const cnB = await creditOf(b.orderId)
    check('remboursement fait dans Stripe : avoir de 2 € TTC', cnB?.total === 200 && cnB.status === 'issued', cnB)
  } finally {
    await admin.from('market_invoices').delete().in('order_id', orders)
    await admin.from('market_orders').delete().in('id', orders)
    await admin.from('share_links').delete().eq('user_id', SELLER).like('token', 'auditvers%')
    await admin.from('objects').delete().in('id', objects)
    await admin.auth.admin.deleteUser(buyer)
    console.log(`\n${results.filter(Boolean).length}/${results.length} vérifications OK`)
  }
}

main().catch(e => { console.error(e); process.exit(1) })
