#!/usr/bin/env node
// Crée dans Stripe les produits et prix que vend le site, s'ils n'existent
// pas encore : packs de crédits IA (paiement unique) et siège Business
// (abonnement mensuel). Rejouable sans effet : chaque prix est retrouvé
// par sa lookup_key, la même en mode test et en mode réel.
//
//   STRIPE_SECRET_KEY=sk_test_… node scripts/stripe-setup.mjs
//   STRIPE_SECRET_KEY=sk_test_… node scripts/stripe-setup.mjs --apply-price-changes
//
// Un prix Stripe ne se modifie pas. Sans option, un montant qui a changé
// dans la grille est seulement signalé (⚠). Avec --apply-price-changes, un
// nouveau prix est créé sur le même produit et reprend la lookup_key
// (transfer_lookup_key) : les nouveaux achats et les nouveaux abonnements
// paient le nouveau montant ; les abonnements Business en cours gardent
// l'ancien prix tant qu'on ne les migre pas (l'ancien prix est désactivé,
// pas supprimé).
//
// D'abord avec la clé de TEST (préprod). La clé réelle seulement le jour
// de l'ouverture, après validation. La clé n'est jamais écrite nulle part.
//
// La liste doit rester celle de web/lib/stripeConfig.ts (grille OFFERS_V4) :
// le test web/__tests__/stripeBilling.test.ts les compare.
//
// Crée aussi les coupons des offres limitées (PROMOS), avec leur code
// client. Un coupon Stripe ne se modifie pas : s'il existe, il est vérifié,
// jamais recréé.

export const PRODUCTS = [
  { lookupKey: 'tiroir_web_credits_50', name: 'Tiroir — 50 crédits IA', amount: 299 },
  { lookupKey: 'tiroir_web_credits_150', name: 'Tiroir — 150 crédits IA', amount: 699 },
  { lookupKey: 'tiroir_web_credits_500', name: 'Tiroir — 500 crédits IA', amount: 1999 },
  { lookupKey: 'tiroir_business_seat_monthly', name: 'Tiroir Business — siège', amount: 3900, recurring: 'month' },
  // Abonnements des particuliers : un produit par palier (`product`), un
  // prix par période.
  { lookupKey: 'tiroir_web_premium_monthly', taxBehavior: 'exclusive', name: 'Tiroir Premium', product: 'premium', amount: 1500, recurring: 'month' },
  { lookupKey: 'tiroir_web_premium_yearly', taxBehavior: 'exclusive', name: 'Tiroir Premium', product: 'premium', amount: 15000, recurring: 'year' },
  { lookupKey: 'tiroir_web_pro_monthly', taxBehavior: 'exclusive', name: 'Tiroir Pro', product: 'pro', amount: 5000, recurring: 'month' },
  { lookupKey: 'tiroir_web_pro_yearly', taxBehavior: 'exclusive', name: 'Tiroir Pro', product: 'pro', amount: 50000, recurring: 'year' },
]

// Taux de TVA (assujetti depuis le 08/11/2026) : 20 % ajoutés aux prix HT
// des abonnements (STRIPE_TAX_RATE_ID), 20 % compris dans les packs vendus
// TTC (STRIPE_TAX_RATE_INCLUSIVE_ID). Retrouvés par metadata.tiroir_key.
export const TAX_RATES = [
  { key: 'vat_fr_20_exclusive', env: 'STRIPE_TAX_RATE_ID', inclusive: false },
  { key: 'vat_fr_20_inclusive', env: 'STRIPE_TAX_RATE_INCLUSIVE_ID', inclusive: true },
]

// Offres limitées : un coupon (réduction, durée, produit visé, date limite)
// et le code que tape ou reçoit le client. Valeurs reprises de
// web/lib/promoNoel.ts (comparées par web/__tests__/promoNoel.test.ts).
export const PROMOS = [
  {
    couponId: 'tiroir_noel_2026_premium',
    code: 'NOEL24',
    name: 'Noël 2026 — Premium −24 %',
    percentOff: 24,
    duration: 'once',          // première échéance : 1er mois ou 1re année
    product: 'premium',        // Premium mensuel et annuel (même produit)
    until: '2027-02-01T00:00:00+01:00',
  },
]

const API_VERSION = '2024-06-20'

function form(params, prefix = '') {
  return Object.entries(params).flatMap(([k, v]) => {
    const key = prefix ? `${prefix}[${k}]` : k
    if (v === undefined || v === null) return []
    if (typeof v === 'object') return [form(v, key)]
    return [`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`]
  }).filter(Boolean).join('&')
}

async function stripe(key, method, path, params = {}) {
  const body = form(params)
  const res = await fetch(`https://api.stripe.com${path}${method === 'GET' ? `?${body}` : ''}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, 'Stripe-Version': API_VERSION, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: method === 'GET' ? undefined : body,
  })
  const json = await res.json()
  if (!res.ok) throw new Error(json.error?.message ?? `Stripe ${res.status}`)
  return json
}

async function main() {
  const key = process.env.STRIPE_SECRET_KEY
  if (!key) throw new Error('STRIPE_SECRET_KEY manquante')
  const mode = key.includes('_live_') ? 'RÉEL' : 'test'
  const applyChanges = process.argv.includes('--apply-price-changes')
  console.log(`Stripe, mode ${mode}${applyChanges ? ' — changements de prix appliqués' : ''}`)

  // Produit Stripe déjà utilisé par un palier (Premium mensuel et annuel
  // partagent le même produit).
  const productOf = new Map()
  for (const t of TAX_RATES) {
    const list = await stripe(key, 'GET', '/v1/tax_rates', { active: true, limit: 100 })
    const hit = list.data.find(r => r.metadata?.tiroir_key === t.key)
    if (hit) { console.log(`✓ TVA ${t.key} → ${hit.id} (${t.env})`); continue }
    const rate = await stripe(key, 'POST', '/v1/tax_rates', {
      display_name: 'TVA', description: `TVA France 20 % (${t.inclusive ? 'comprise' : 'ajoutée'})`,
      percentage: 20, inclusive: t.inclusive, country: 'FR', jurisdiction: 'FR', tax_type: 'vat',
      metadata: { tiroir_key: t.key },
    })
    console.log(`+ TVA ${t.key} → ${rate.id} (${t.env})`)
  }

  for (const p of PRODUCTS) {
    const found = await stripe(key, 'GET', '/v1/prices', { 'lookup_keys[0]': p.lookupKey, active: true, limit: 1 })
    if (found.data[0]) {
      const price = found.data[0]
      if (p.product) productOf.set(p.product, typeof price.product === 'string' ? price.product : price.product.id)
      // Palier sur le prix : le webhook le reconnaît encore une fois archivé.
      if (p.product && price.metadata?.tier !== p.product) await stripe(key, 'POST', `/v1/prices/${price.id}`, { metadata: { tier: p.product } })
      const behavior = p.taxBehavior ?? 'inclusive'
      const ok = price.unit_amount === p.amount && price.currency === 'eur' && (price.tax_behavior ?? 'inclusive') === behavior
      if (ok || !applyChanges) {
        console.log(`${ok ? '✓' : `⚠ montant ou TVA différents (grille : ${p.amount / 100} €, TVA ${behavior === 'exclusive' ? 'ajoutée' : 'comprise'}) :`} ${p.lookupKey} → ${price.id} (${price.unit_amount / 100} €)`)
        continue
      }
      const next = await stripe(key, 'POST', '/v1/prices', {
        product: typeof price.product === 'string' ? price.product : price.product.id,
        currency: 'eur',
        unit_amount: p.amount,
        tax_behavior: p.taxBehavior ?? 'inclusive',
        lookup_key: p.lookupKey,
        transfer_lookup_key: true,
        ...(p.product ? { metadata: { tier: p.product } } : {}),
        ...(p.recurring ? { recurring: { interval: p.recurring } } : {}),
      })
      await stripe(key, 'POST', `/v1/prices/${price.id}`, { active: false })
      console.log(`↻ ${p.lookupKey} : ${price.unit_amount / 100} € → ${p.amount / 100} € (${price.id} désactivé, ${next.id} actif — à reporter dans l'environnement)`)
      continue
    }
    let productId = p.product ? productOf.get(p.product) : null
    if (!productId) {
      const product = await stripe(key, 'POST', '/v1/products', { name: p.name, metadata: p.product ? { tier: p.product } : { lookup_key: p.lookupKey } })
      productId = product.id
      if (p.product) productOf.set(p.product, productId)
    }
    const price = await stripe(key, 'POST', '/v1/prices', {
      product: productId,
      currency: 'eur',
      unit_amount: p.amount,
      // Packs et siège Business : prix TTC (TVA comprise) ; abonnements des
      // particuliers : prix HT, TVA 20 % ajoutée (taxBehavior: 'exclusive').
      tax_behavior: p.taxBehavior ?? 'inclusive',
      lookup_key: p.lookupKey,
      ...(p.product ? { metadata: { tier: p.product } } : {}),
      ...(p.recurring ? { recurring: { interval: p.recurring } } : {}),
    })
    console.log(`+ ${p.lookupKey} → ${price.id} (${p.amount / 100} €)`)
  }

  for (const promo of PROMOS) {
    const product = productOf.get(promo.product)
    if (!product) { console.log(`⚠ coupon ${promo.couponId} : produit ${promo.product} introuvable, rien créé`); continue }
    const until = Math.floor(Date.parse(promo.until) / 1000)
    let coupon = await stripe(key, 'GET', `/v1/coupons/${promo.couponId}`, { 'expand[0]': 'applies_to' }).catch(() => null)
    if (coupon) {
      const ok = coupon.percent_off === promo.percentOff && coupon.duration === promo.duration
        && coupon.redeem_by === until && (coupon.applies_to?.products ?? []).includes(product)
      console.log(`${ok ? '✓' : '⚠ réglages différents de la grille :'} coupon ${promo.couponId} (−${coupon.percent_off} %, ${coupon.duration})`)
    } else {
      coupon = await stripe(key, 'POST', '/v1/coupons', {
        id: promo.couponId, name: promo.name, percent_off: promo.percentOff, duration: promo.duration,
        redeem_by: until, applies_to: { products: [product] },
      })
      console.log(`+ coupon ${promo.couponId} (−${promo.percentOff} %, ${promo.duration}, jusqu'au ${promo.until})`)
    }
    const codes = await stripe(key, 'GET', '/v1/promotion_codes', { code: promo.code, limit: 1 })
    if (codes.data[0]) { console.log(`✓ code ${promo.code} → ${codes.data[0].id}${codes.data[0].active ? '' : ' (inactif)'}`); continue }
    const created = await stripe(key, 'POST', '/v1/promotion_codes', { coupon: promo.couponId, code: promo.code, expires_at: until })
    console.log(`+ code ${promo.code} → ${created.id}`)
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(e => { console.error(e.message); process.exit(1) })
}
