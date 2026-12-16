// Essai en préprod de la déclaration fiscale des vendeurs (DAC7), sur la
// vraie base : 30 ventes versées fictives (le seuil) pour le vendeur de test, puis
//   demande d'informations fiscales → fiche donnée (chiffrée en base) →
//   export de la déclaration déchiffré ; et le récapitulatif de janvier.
// Aucun e-mail envoyé (la file est vidée à la fin), aucun appel Stripe.
//   PREPROD_URL, PREPROD_SERVICE_KEY, PREPROD_SELLER_ID
//   npx vite-node scripts/preprod-dac7.ts
import { createClient } from '@supabase/supabase-js'
import { dac7Lines, dac7Tick, saveTaxProfile, taxProfileOf } from '../lib/market/dac7Server'
import { dac7Csv } from '../lib/market/dac7'

const url = process.env.PREPROD_URL!, key = process.env.PREPROD_SERVICE_KEY!, seller = process.env.PREPROD_SELLER_ID!
if (!url || !key || !seller || url.includes('jsduaelevpwflvwhhhvx')) throw new Error('préprod seulement')
process.env.SUPABASE_SERVICE_ROLE_KEY = key
const admin = createClient(url, key, { auth: { persistSession: false } })

let okCount = 0, total = 0
function check(label: string, ok: boolean, detail?: unknown) {
  total++; if (ok) okCount++
  console.log(`${ok ? 'OK' : 'KO'}  ${label}${detail === undefined ? '' : `  ${JSON.stringify(detail)}`}`)
}

async function main() {
  const { data: u } = await admin.auth.admin.createUser({ email: `audit-dac7-${Date.now()}@example.test`, email_confirm: true })
  const buyer = u.user!.id
  const { data: before } = await admin.from('market_tax_profiles').select('user_id').eq('user_id', seller).maybeSingle()
  if (before) throw new Error('le vendeur de test a déjà une fiche fiscale : on ne touche à rien')
  const orders: string[] = []
  try {
    const rows = Array.from({ length: 30 }, (_, i) => ({
      seller_id: seller, buyer_id: buyer, stripe_mode: 'test', source: 'fixed', title: `Audit DAC7 ${i + 1}`,
      fee_snapshot: {}, price_cents: 6_000, seller_net_cents: 5_700, seller_fee_ht_cents: 250, seller_fee_vat_cents: 50,
      pay_by: '2026-03-01T00:00:00Z',
    }))
    const { data: ins, error } = await admin.from('market_orders').insert(rows).select('id')
    if (error) throw new Error(error.message)
    orders.push(...ins!.map(r => r.id as string))
    // Le déclencheur n'accepte que les étapes de la vente, dans l'ordre.
    for (const status of ['paye', 'recu']) {
      const { error: e } = await admin.from('market_orders').update({ status }).in('id', orders)
      if (e) throw new Error(`${status}: ${e.message}`)
    }
    for (const [i, id] of orders.entries()) {
      const { error: e } = await admin.from('market_orders').update({ status: 'fonds_verses', released_at: `2026-0${1 + (i % 9)}-15T10:00:00Z` }).eq('id', id)
      if (e) throw new Error(`fonds_verses: ${e.message}`)
    }

    const r1 = await dac7Tick(admin, 'test', new Date('2026-12-16T09:00:00Z'))
    const { data: notes } = await admin.from('market_notifications').select('kind, payload').eq('user_id', seller).like('dedupe_key', 'tax_%')
    check('30 ventes versées : informations fiscales demandées, e-mail en file', r1.requested === 1 && notes?.some(n => n.kind === 'tax_request') === true, r1)

    const saved = await saveTaxProfile(admin, seller, {
      kind: 'individual', firstName: 'Ada', lastName: 'Lovelace', birthDate: '1990-05-12',
      address: { line1: '12 rue des Lilas', postalCode: '75011', city: 'Paris', country: 'FR' }, tin: '3023217600053', tinCountry: 'FR',
    })
    const { data: raw } = await admin.from('market_tax_profiles').select('sealed, completed_at').eq('user_id', seller).single()
    check('fiche enregistrée, chiffrée en base (numéro fiscal illisible)', saved.ok && !!raw?.completed_at && !String(raw?.sealed).includes('3023217600053') && !String(raw?.sealed).includes('Lovelace'))

    const r2 = await dac7Tick(admin, 'test', new Date('2027-02-01T09:00:00Z'))
    check('fiche complète : plus de relance', r2.reminded === 0 && r2.held === 0 && (await taxProfileOf(admin, seller))?.held_at === null, r2)

    const csv = dac7Csv(await dac7Lines(admin, 'test', 2026))
    const line = csv.split('\r\n').find(l => l.includes('Lovelace'))
    check('export de la déclaration 2026 : vendeur à déclarer, fiche déchiffrée, 30 ventes, 1 710 € nets, 90 € de commissions', !!line && line.includes(';3023217600053;FR;') && line.includes(';30;1710,00;90,00;'), line?.split(';').slice(13, 16))

    const r3 = await dac7Tick(admin, 'test', new Date('2027-01-02T09:00:00Z'))
    const { data: recap } = await admin.from('market_notifications').select('payload').eq('user_id', seller).eq('kind', 'tax_recap').maybeSingle()
    check('2 janvier : récapitulatif 2026 en file pour le vendeur', r3.recaps >= 1 && (recap?.payload as Record<string, string>)?.sales === '30', recap?.payload)
  } finally {
    await admin.from('market_notifications').delete().eq('user_id', seller).like('dedupe_key', 'tax_%')
    await admin.from('market_tax_years').delete().eq('year', 2026).eq('stripe_mode', 'test')
    await admin.from('market_tax_profiles').delete().eq('user_id', seller)
    if (orders.length) await admin.from('market_orders').delete().in('id', orders)
    await admin.from('profiles').delete().eq('id', buyer)
    await admin.auth.admin.deleteUser(buyer)
  }
  console.log(`${okCount}/${total} vérifications OK`)
  if (okCount !== total) process.exit(1)
}
main().catch(e => { console.error(e); process.exit(1) })
