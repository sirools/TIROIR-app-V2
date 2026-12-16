// Paiement en ligne des ventes, de bout en bout, sur la PRÉPROD et Stripe en
// mode TEST (PR « paiement-vente ») :
//   · qui peut payer (vendeur actif ou non, objet tenu par un autre acheteur) ;
//   · « Acheter maintenant » avec envoi : session Checkout au bon montant ;
//   · paiement reçu : événement checkout.session.completed SIGNÉ envoyé au
//     webhook de l'aperçu Vercel → commande payée, objet vendu, message, e-mails ;
//     le même événement rejoué : rien de plus ;
//   · 48 h sans paiement : offre libérée ; enchère proposée au second.
// Le vendeur est simulé « actif » dans la base de préprod (son vrai compte
// Stripe Express se crée par l'onboarding, à faire à la main). Comptes de
// test créés puis supprimés.
//
//   PREPROD_URL=… PREPROD_SERVICE_KEY=… PREVIEW_URL=https://…vercel.app PREVIEW_BYPASS=… \
//   MARKET_ENABLED=1 MARKET_STRIPE_MODE=test MARKET_STRIPE_SECRET_KEY=sk_test_… MARKET_STRIPE_WEBHOOK_SECRET=whsec_… \
//   NEXT_PUBLIC_SUPABASE_URL=… NEXT_PUBLIC_SUPABASE_ANON_KEY=… npx vite-node scripts/preprod-paiement.ts
//
// Refuse une autre base que la préprod, et une clé Stripe qui n'est pas de test.
import { createHmac, randomUUID } from 'node:crypto'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const URL = process.env.PREPROD_URL ?? ''
const KEY = process.env.PREPROD_SERVICE_KEY ?? ''
const SK = process.env.MARKET_STRIPE_SECRET_KEY ?? ''
const WHSEC = process.env.MARKET_STRIPE_WEBHOOK_SECRET ?? ''
const PREVIEW = process.env.PREVIEW_URL ?? ''
const BYPASS = process.env.PREVIEW_BYPASS ?? ''
if (!URL.includes('qjcwunmfhgkflebguoxo')) throw new Error('Préprod seulement (qjcwunmfhgkflebguoxo).')
if (!SK.startsWith('sk_test_')) throw new Error('Clé Stripe de TEST seulement.')
delete process.env.RESEND_API_KEY
process.env.MESSAGES_KEY ||= 'cle-preprod-audit'

const admin: SupabaseClient = createClient(URL, KEY, { auth: { persistSession: false } })
const results: { step: string; ok: boolean }[] = []
const check = (step: string, ok: boolean, detail?: unknown) => {
  results.push({ step, ok })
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
  const { data, error } = await admin.auth.admin.createUser({ email: `audit-pay-${tag}-${Date.now()}@example.test`, email_confirm: true })
  if (error || !data.user) throw new Error(`compte ${tag} : ${error?.message}`)
  const id = data.user.id
  const p = `paie${tag}${Date.now() % 100000}`
  await admin.from('profiles').upsert({ id, display_name: `Audit ${tag}`, pseudo: p, pseudo_key: p })
  return id
}

async function postEvent(event: Record<string, unknown>): Promise<number> {
  const payload = JSON.stringify(event)
  const t = Math.floor(Date.now() / 1000)
  const sig = createHmac('sha256', WHSEC).update(`${t}.${payload}`).digest('hex')
  const res = await fetch(`${PREVIEW}/api/market/stripe/webhook?x-vercel-protection-bypass=${encodeURIComponent(BYPASS)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Stripe-Signature': `t=${t},v1=${sig}` }, body: payload,
  })
  return res.status
}

async function main() {
  const sales = await import('../lib/market/sales')
  const { engineDeps } = await import('../lib/market/deps')
  const { tick } = await import('../lib/market/engine')
  const env = sales.salesPayments()
  if (!env) throw new Error('variables MARKET_* absentes')
  const users: string[] = []
  try {
    const seller = await user('vendeur'); users.push(seller)
    const buyer = await user('acheteur'); users.push(buyer)
    const other = await user('autre'); users.push(other)
    await admin.from('market_access').insert({ user_id: seller, note: 'audit paiement' })
    await admin.from('market_sellers').insert({
      user_id: seller, stripe_mode: 'test', stripe_account_id: `acct_audit${Date.now()}`,
      details_submitted: true, transfers_active: true, payouts_enabled: true, requirements_due: [],
    })

    // ── Prix affiché, envoi postal ───────────────────────────────
    const { data: obj } = await admin.from('objects').insert({ user_id: seller, title: 'Audit commode', status: 'for_sale', sale_price: 3000, value_currency: 'EUR' }).select('id').single()
    const objectId = obj!.id as string
    const shareToken = `auditpay${Date.now()}`
    await admin.from('share_links').insert({ user_id: seller, token: shareToken, object_ids: [objectId], options: {} })
    await admin.from('market_sale_settings').insert({ object_id: objectId, seller_id: seller, shipping_cents: 690 })
    const ref = { source: 'fixed' as const, shareToken, objectId }

    const state = await sales.payState(admin, ref, buyer)
    check('acheteur : « Acheter maintenant » proposé, port 6,90 €, vendeur reçoit 2 850 €',
      state.can && state.shippingCents === 690 && state.sellerNetCents === 285_000, state.can ? { ship: state.shippingCents, net: state.sellerNetCents } : state)
    check('le vendeur ne s’achète pas lui-même', !(await sales.payState(admin, ref, seller)).can)
    await admin.from('market_sellers').update({ transfers_active: false }).eq('user_id', seller)
    const off = await sales.payState(admin, ref, buyer)
    check('vendeur sans compte actif : pas de « Payer »', !off.can && off.why === 'SELLER_INACTIVE', off)
    await admin.from('market_sellers').update({ transfers_active: true }).eq('user_id', seller)

    const started = await sales.startSalePayment(admin, { ref, buyerId: buyer, buyerEmail: null, delivery: 'post', locale: 'fr', origin: PREVIEW })
    check('Checkout créé', started.ok && started.url.startsWith('https://checkout.stripe.com/'), started.ok ? started.orderId : started)
    if (!started.ok) return
    const order = (await sales.getSaleOrder(admin, started.orderId))!
    const session = await stripe<{ id: string; amount_total: number; shipping_address_collection: unknown }>('GET', `/v1/checkout/sessions/${order.checkout_session_id}`)
    check('Stripe : 3 006,90 € (prix + port, aucun frais), adresse demandée', session.amount_total === 300_690 && !!session.shipping_address_collection, session.amount_total)
    const taken = await sales.startSalePayment(admin, { ref, buyerId: other, buyerEmail: null, delivery: 'hand', locale: 'fr', origin: PREVIEW })
    check('un autre acheteur ne peut pas payer le même objet', !taken.ok && taken.error === 'NOT_AVAILABLE', taken)

    // Paiement de test (carte de test Stripe pm_card_visa), puis l'événement signé.
    const pi = await stripe<{ id: string; status: string }>('POST', '/v1/payment_intents', {
      amount: '300690', currency: 'eur', 'automatic_payment_methods[enabled]': 'true', 'automatic_payment_methods[allow_redirects]': 'never', payment_method: 'pm_card_visa', confirm: 'true',
      transfer_group: `market_${order.id}`, 'metadata[kind]': 'market_order', 'metadata[order_id]': order.id, description: 'Audit préprod paiement-vente',
    })
    const event = {
      id: `evt_audit_${randomUUID().replace(/-/g, '')}`, object: 'event', type: 'checkout.session.completed', livemode: false, api_version: '2024-06-20',
      created: Math.floor(Date.now() / 1000),
      data: { object: {
        id: session.id, object: 'checkout.session', mode: 'payment', payment_status: 'paid', amount_total: 300_690, payment_intent: pi.id,
        metadata: { kind: 'market_order', order_id: order.id },
        shipping_details: { name: 'Audit Acheteur', address: { line1: '1 rue de l’Audit', city: 'Lyon', postal_code: '69001', country: 'FR' } },
      } },
    }
    const s1 = await postEvent(event)
    const paid = (await sales.getSaleOrder(admin, order.id))!
    const { data: objAfter } = await admin.from('objects').select('status, sold_price').eq('id', objectId).single()
    const { data: notes } = await admin.from('market_notifications').select('kind').like('dedupe_key', `%${order.id}`)
    const { data: thread } = await admin.from('threads').select('id').eq('object_id', objectId)
    const { data: lines } = await admin.from('thread_messages').select('id').in('thread_id', (thread ?? []).map(t => t.id))
    check('webhook signé : 200, commande payée, objet vendu 3 000 €',
      s1 === 200 && paid.status === 'paye' && objAfter?.status === 'sold' && Number(objAfter?.sold_price) === 3000, { s1, status: paid.status, objAfter })
    check('e-mails mis en file (acheteur, vendeur) et vendeur/acheteur mis en relation',
      (notes ?? []).map(n => n.kind).sort().join() === 'paid_buyer,paid_seller' && (lines ?? []).length === 1, { notes, lines: (lines ?? []).length })
    const { data: addr } = await admin.from('market_orders').select('shipping_address, seller_net_cents, ship_by').eq('id', order.id).single()
    check('adresse gardée pour le vendeur, 2 850 € + port à lui verser', !!addr?.shipping_address && addr?.seller_net_cents === 285_690, addr?.seller_net_cents)

    const s2 = await postEvent(event)
    const { data: notes2 } = await admin.from('market_notifications').select('id').like('dedupe_key', `%${order.id}`)
    const { data: seen } = await admin.from('market_stripe_events').select('id').eq('id', event.id)
    check('même événement rejoué : 200, rien de plus', s2 === 200 && (notes2 ?? []).length === 2 && (seen ?? []).length === 1, { s2 })
    const bad = await fetch(`${PREVIEW}/api/market/stripe/webhook?x-vercel-protection-bypass=${encodeURIComponent(BYPASS)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'Stripe-Signature': 't=1,v1=00' }, body: JSON.stringify(event),
    })
    check('signature fausse refusée', bad.status === 400, bad.status)

    // ── Offre acceptée : 48 h, puis libérée ───────────────────────
    const { data: obj2 } = await admin.from('objects').insert({ user_id: seller, title: 'Audit lampe', status: 'for_sale', value_currency: 'EUR' }).select('id').single()
    const { data: th } = await admin.from('threads').insert({ kind: 'annonce', object_id: obj2!.id, dedupe_key: `audit-pay-${Date.now()}` }).select('id').single()
    await admin.from('thread_participants').insert([{ thread_id: th!.id, role: 'seller', user_id: seller }, { thread_id: th!.id, role: 'buyer', user_id: buyer }])
    const { data: offer } = await admin.from('sale_offers').insert({ thread_id: th!.id, object_id: obj2!.id, author_role: 'buyer', amount: 250, currency: 'EUR', status: 'accepted' }).select('id').single()
    const opened = await sales.openOrderFor(admin, { source: 'offer', offerId: offer!.id })
    check('offre acceptée : commande ouverte d’office, 48 h', !!opened && Math.abs(Date.parse(opened.pay_by) - Date.now() - 48 * 3600_000) < 60_000, opened?.pay_by)
    await admin.from('market_orders').update({ pay_by: new Date(Date.now() - 60_000).toISOString() }).eq('id', opened!.id)
    await tick(engineDeps(admin, env.env, env.cfg))
    const { data: o2 } = await admin.from('market_orders').select('status').eq('id', opened!.id).single()
    const { data: off2 } = await admin.from('sale_offers').select('status').eq('id', offer!.id).single()
    check('48 h passées : commande expirée, réservation levée', o2?.status === 'expire' && off2?.status === 'closed', { o2, off2 })

    // ── Enchère : le gagnant ne paie pas, le second a sa chance ───
    const { data: obj3 } = await admin.from('objects').insert({ user_id: seller, title: 'Audit tableau', status: 'owned', value_currency: 'EUR' }).select('id').single()
    const token = `auditpay${Date.now() % 1e9}`
    const { data: auc } = await admin.from('auctions').insert({
      user_id: seller, token, title: 'Audit tableau', object_ids: [obj3!.id], start_price: 100, reserve_price: 200, currency: 'EUR',
      ends_at: new Date(Date.now() - 3600_000).toISOString(), closed_at: new Date().toISOString(),
    }).select('id').single()
    await admin.from('auction_bids').insert([
      { auction_id: auc!.id, bidder_id: buyer, amount: 300, created_at: new Date(Date.now() - 7200_000).toISOString() },
      { auction_id: auc!.id, bidder_id: other, amount: 280, created_at: new Date(Date.now() - 7300_000).toISOString() },
    ])
    const won = await sales.openOrderFor(admin, { source: 'auction', token })
    check('enchère gagnée : commande du gagnant à 300 €', won?.buyer_id === buyer && won?.price_cents === 30_000, won && { buyer: won.buyer_id === buyer, price: won.price_cents })
    await admin.from('market_orders').update({ pay_by: new Date(Date.now() - 60_000).toISOString() }).eq('id', won!.id)
    await tick(engineDeps(admin, env.env, env.cfg))
    const { data: chain } = await admin.from('market_orders').select('buyer_id, rank, status, price_cents').eq('auction_id', auc!.id).order('rank')
    check('gagnant défaillant : proposée au second à 280 €, 48 h',
      chain?.length === 2 && chain[0].status === 'expire' && chain[1].buyer_id === other && chain[1].price_cents === 28_000 && chain[1].status === 'en_attente_paiement', chain?.map(c => ({ rank: c.rank, status: c.status, price: c.price_cents })))
    const { data: second } = await admin.from('market_notifications').select('kind, user_id').eq('kind', 'second_chance').eq('user_id', other)
    check('le second est prévenu', (second ?? []).length === 1)
  } finally {
    await admin.from('market_orders').delete().in('seller_id', users)
    await admin.from('market_sellers').delete().in('user_id', users)
    for (const id of users) {
      const { error } = await admin.auth.admin.deleteUser(id)
      if (error) console.error('nettoyage', error.message)
    }
    console.log(`\n${results.filter(r => r.ok).length}/${results.length} vérifications OK`)
  }
}

main().catch(e => { console.error(e); process.exit(1) })
