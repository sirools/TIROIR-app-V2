// Remboursements et litiges, sur la PRÉPROD et Stripe en mode TEST (PR
// « remboursements-litiges ») : vrais paiements de test (carte de test
// Stripe), puis :
//   · le vendeur rembourse : remboursement intégral chez Stripe, objet rendu ;
//   · l'acheteur signale un problème : litige, versement gelé, e-mail en file ;
//     le vendeur rembourse pendant le litige : litige clos « remboursé » ;
//   · un second clic ne rembourse pas deux fois.
// Le vendeur est simulé « actif » dans la base. Aucun e-mail ne part (pas de
// RESEND_API_KEY). Comptes de test créés puis supprimés.
//
//   PREPROD_URL=… PREPROD_SERVICE_KEY=… MARKET_ENABLED=1 MARKET_STRIPE_MODE=test \
//   MARKET_STRIPE_SECRET_KEY=sk_test_… NEXT_PUBLIC_SUPABASE_URL=… NEXT_PUBLIC_SUPABASE_ANON_KEY=… \
//     npx vite-node scripts/preprod-remboursement.ts
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const URL = process.env.PREPROD_URL ?? ''
const KEY = process.env.PREPROD_SERVICE_KEY ?? ''
const SK = process.env.MARKET_STRIPE_SECRET_KEY ?? ''
if (!URL.includes('qjcwunmfhgkflebguoxo')) throw new Error('Préprod seulement (qjcwunmfhgkflebguoxo).')
if (!SK.startsWith('sk_test_')) throw new Error('Clé Stripe de TEST seulement.')
delete process.env.RESEND_API_KEY
delete process.env.TORIX_OWNER_EMAIL

const admin: SupabaseClient = createClient(URL, KEY, { auth: { persistSession: false } })
const results: boolean[] = []
const check = (step: string, ok: boolean, detail?: unknown) => {
  results.push(ok)
  console.log(`${ok ? 'OK ' : 'KO '} ${step}${detail === undefined ? '' : `  ${JSON.stringify(detail)}`}`)
}

async function stripe<T = Record<string, unknown>>(method: 'GET' | 'POST', path: string, params: Record<string, string> = {}): Promise<T> {
  const res = await fetch(`https://api.stripe.com${path}`, {
    method, headers: { Authorization: `Bearer ${SK}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: method === 'POST' ? new URLSearchParams(params).toString() : undefined,
  })
  const body = await res.json() as T & { error?: { message: string } }
  if (!res.ok) throw new Error(`Stripe ${path} : ${body.error?.message}`)
  return body
}

async function user(tag: string): Promise<string> {
  const { data, error } = await admin.auth.admin.createUser({ email: `audit-remb-${tag}-${Date.now()}@example.test`, email_confirm: true })
  if (error || !data.user) throw new Error(`compte ${tag} : ${error?.message}`)
  const p = `remb${tag}${Date.now() % 100000}`
  await admin.from('profiles').upsert({ id: data.user.id, display_name: `Audit ${tag}`, pseudo: p, pseudo_key: p })
  return data.user.id
}

async function main() {
  const sales = await import('../lib/market/sales')
  const { engineDeps } = await import('../lib/market/deps')
  const { markPaid, releaseFunds, sellerRefund } = await import('../lib/market/engine')
  const pay = sales.salesPayments()
  if (!pay) throw new Error('variables MARKET_* absentes')
  const d = engineDeps(admin, pay.env, pay.cfg)
  const users: string[] = []
  try {
    const seller = await user('vendeur'); users.push(seller)
    const buyer = await user('acheteur'); users.push(buyer)
    await admin.from('market_access').insert({ user_id: seller, note: 'audit remboursement' })
    await admin.from('market_sellers').insert({
      user_id: seller, stripe_mode: 'test', stripe_account_id: `acct_audit${Date.now()}`,
      details_submitted: true, transfers_active: true, payouts_enabled: true, requirements_due: [],
    })

    // Une vente au prix affiché, payée (vrai paiement de test), en main propre.
    async function paidSale(title: string, euros: number) {
      const { data: obj } = await admin.from('objects').insert({ user_id: seller, title, status: 'for_sale', sale_price: euros, value_currency: 'EUR' }).select('id').single()
      const shareToken = `auditremb${Date.now()}${Math.random().toString(36).slice(2, 6)}`
      await admin.from('share_links').insert({ user_id: seller, token: shareToken, object_ids: [obj!.id], options: {} })
      const started = await sales.startSalePayment(admin, { ref: { source: 'fixed', shareToken, objectId: obj!.id }, buyerId: buyer, buyerEmail: null, delivery: 'hand', locale: 'fr', origin: 'https://preprod.invalid' })
      if (!started.ok) throw new Error(`Checkout : ${started.error}`)
      const pi = await stripe<{ id: string; latest_charge: string }>('POST', '/v1/payment_intents', {
        amount: String(euros * 100), currency: 'eur', 'automatic_payment_methods[enabled]': 'true', 'automatic_payment_methods[allow_redirects]': 'never',
        payment_method: 'pm_card_visa', confirm: 'true', transfer_group: `market_${started.orderId}`,
        'metadata[kind]': 'market_order', 'metadata[order_id]': started.orderId,
      })
      await markPaid(d, { orderId: started.orderId, sessionId: 'cs_audit', paymentIntent: pi.id, chargeId: pi.latest_charge, amountTotal: euros * 100, shippingAddress: null })
      return { orderId: started.orderId, objectId: obj!.id as string, pi: pi.id }
    }

    // ── Le vendeur rembourse avant la remise ───────────────────
    const a = await paidSale('Audit remboursement', 120)
    const orderA = (await sales.getSaleOrder(admin, a.orderId))!
    check('vente payée (vrai paiement de test)', orderA.status === 'paye', orderA.status)
    check('l’acheteur ne peut pas « rembourser »', await sellerRefund(d, orderA, buyer).then(() => false, e => e.code === 'NOT_SELLER'))
    check('le vendeur rembourse', await sellerRefund(d, orderA, seller) === 'refunded')
    const refunds = await stripe<{ data: { amount: number; status: string }[] }>('GET', `/v1/refunds?payment_intent=${a.pi}`)
    check('Stripe : un remboursement de 120 € (tout, commission comprise)', refunds.data.length === 1 && refunds.data[0].amount === 12_000 && refunds.data[0].status === 'succeeded', refunds.data.map(r => [r.amount, r.status]))
    const { data: objA } = await admin.from('objects').select('status').eq('id', a.objectId).single()
    check('objet de nouveau en vente', objA?.status === 'for_sale', objA)
    const again = await sellerRefund(d, (await sales.getSaleOrder(admin, a.orderId))!, seller)
    const refunds2 = await stripe<{ data: unknown[] }>('GET', `/v1/refunds?payment_intent=${a.pi}`)
    check('second clic : rien de plus', again === 'already' && refunds2.data.length === 1)

    // ── L'acheteur signale un problème ─────────────────────────
    const b = await paidSale('Audit litige', 80)
    await d.store.updateOrder(b.orderId, 'paye', { status: 'expedie', shipped_at: new Date().toISOString(), release_at: new Date(Date.now() - 1000).toISOString() }, 'seller')
    const orderB = (await sales.getSaleOrder(admin, b.orderId))!
    await sales.openSaleDispute(admin, d, orderB, buyer, 'not_received', 'Le vendeur ne répond plus depuis la remise prévue.')
    const disputed = (await sales.getSaleOrder(admin, b.orderId))!
    const { data: disp } = await admin.from('market_disputes').select('reason, decision').eq('order_id', b.orderId)
    check('litige ouvert, motif enregistré', disputed.status === 'litige' && disp?.length === 1 && disp[0].reason === 'not_received', disp)
    check('versement bloqué même si la date est passée', await releaseFunds(d, disputed, 'cron').then(() => false, e => e.code === 'DISPUTED'))
    const { data: notes } = await admin.from('market_notifications').select('kind').eq('dedupe_key', `dispute_seller:${b.orderId}`)
    check('vendeur prévenu (e-mail en file)', (notes ?? []).length === 1)
    check('le vendeur rembourse pendant le litige', await sellerRefund(d, disputed, seller) === 'refunded')
    const { data: disp2 } = await admin.from('market_disputes').select('decision').eq('order_id', b.orderId)
    const refundsB = await stripe<{ data: { amount: number }[] }>('GET', `/v1/refunds?payment_intent=${b.pi}`)
    check('litige clos « remboursé », 80 € rendus chez Stripe', disp2?.[0]?.decision === 'refund' && refundsB.data[0]?.amount === 8_000, { disp2, refunds: refundsB.data.map(r => r.amount) })
  } finally {
    await admin.from('market_orders').delete().in('seller_id', users)
    await admin.from('market_sellers').delete().in('user_id', users)
    for (const id of users) {
      const { error } = await admin.auth.admin.deleteUser(id)
      if (error) console.error('nettoyage', error.message)
    }
    console.log(`\n${results.filter(Boolean).length}/${results.length} vérifications OK`)
  }
}

main().catch(e => { console.error(e); process.exit(1) })
