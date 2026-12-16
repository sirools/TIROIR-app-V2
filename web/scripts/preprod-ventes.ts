// Parcours de vente, de bout en bout, sur la PRÉPROD (tiroir-preprod) :
// offres (offre, contre-proposition, acceptation, réservation, vendu),
// enchères (refus, enchères simultanées, clôture lancée deux fois, remise).
// Comptes de test créés puis supprimés ; aucun e-mail ne part (sans
// RESEND_API_KEY, l'envoi échoue proprement et c'est journalisé).
//
//   PREPROD_URL=https://qjcwunmfhgkflebguoxo.supabase.co PREPROD_SERVICE_KEY=… \
//     npx vite-node scripts/preprod-ventes.ts
//
// Refuse de tourner sur une autre base que la préprod.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const URL = process.env.PREPROD_URL ?? ''
const KEY = process.env.PREPROD_SERVICE_KEY ?? ''
if (!URL.includes('qjcwunmfhgkflebguoxo')) throw new Error('Préprod seulement (qjcwunmfhgkflebguoxo).')
delete process.env.RESEND_API_KEY
process.env.MESSAGES_KEY ||= 'cle-preprod-audit'

const admin: SupabaseClient = createClient(URL, KEY, { auth: { persistSession: false } })
const results: { step: string; ok: boolean; detail?: string }[] = []
const check = (step: string, ok: boolean, detail?: unknown) => {
  results.push({ step, ok, detail: detail === undefined ? undefined : JSON.stringify(detail) })
  console.log(`${ok ? 'OK ' : 'KO '} ${step}${detail === undefined ? '' : `  ${JSON.stringify(detail)}`}`)
}

async function user(tag: string): Promise<string> {
  const { data, error } = await admin.auth.admin.createUser({ email: `audit-${tag}-${Date.now()}@example.test`, email_confirm: true })
  if (error || !data.user) throw new Error(`compte ${tag} : ${error?.message}`)
  const id = data.user.id
  await admin.from('profiles').upsert({ id, display_name: `Audit ${tag}`, pseudo: `audit${tag}${Date.now() % 100000}`, pseudo_key: `audit${tag}${Date.now() % 100000}` })
  return id
}

async function main() {
  const { contactSeller, answerOffer, reservationOf } = await import('../lib/messagingServer')
  const { createAuction, loadAuctionByToken, manageAuction } = await import('../lib/auctionServer')
  const { closeAuction } = await import('../lib/auctionClose')
  const users: string[] = []
  try {
    const seller = await user('vendeur'); users.push(seller)
    const alice = await user('alice'); users.push(alice)
    const bruno = await user('bruno'); users.push(bruno)
    const origin = 'https://preprod.invalid'

    // ── Offres ─────────────────────────────────────────────
    const { data: obj } = await admin.from('objects').insert({ user_id: seller, title: 'Audit Vision Pro', status: 'for_sale', sale_price: 3000, value_currency: 'EUR' }).select('id').single()
    const objectId = obj!.id as string
    const listing = { kind: 'object' as const, id: objectId, sellerId: seller, title: 'Audit Vision Pro', shareToken: 'audit' }
    const base = { listing, locale: 'fr' as const, ip: '203.0.113.9', origin }
    const own = await contactSeller(admin, { ...base, buyer: { userId: seller }, text: 'x', offer: { amount: 2000, currency: 'EUR' } })
    check('offre sur son propre objet refusée', !own.ok && own.error === 'OWN_LISTING', own)
    const a = await contactSeller(admin, { ...base, buyer: { userId: alice }, text: 'Offre 2300', offer: { amount: 2300, currency: 'EUR' } })
    const b = await contactSeller(admin, { ...base, buyer: { userId: bruno }, text: 'Offre 2400', offer: { amount: 2400, currency: 'EUR' } })
    check('deux offres créent deux fils', a.ok && b.ok && a.threadId !== b.threadId, { a, b })
    if (!a.ok || !b.ok) throw new Error('offres')
    check('le vendeur n’est pas prévenu sans Resend (échec journalisé, notified=false)', a.notified === false)
    const offerOf = async (threadId: string) => (await admin.from('sale_offers').select('id, status, author_role, amount').eq('thread_id', threadId).order('created_at', { ascending: false }).limit(1).single()).data!
    const sv = { userId: seller, guest: null }
    const intruder = await answerOffer(admin, { threadId: a.threadId, viewer: { userId: bruno, guest: null }, offerId: (await offerOf(a.threadId)).id, answer: 'accept', locale: 'fr', ip: null, origin })
    check('un tiers ne peut pas accepter l’offre d’un autre', !intruder.ok && intruder.error === 'NOT_FOUND', intruder)
    const selfAccept = await answerOffer(admin, { threadId: a.threadId, viewer: { userId: alice, guest: null }, offerId: (await offerOf(a.threadId)).id, answer: 'accept', locale: 'fr', ip: null, origin })
    check('l’acheteur ne peut pas accepter sa propre offre', !selfAccept.ok && selfAccept.error === 'NOT_OPEN', selfAccept)
    const counter = await answerOffer(admin, { threadId: a.threadId, viewer: sv, offerId: (await offerOf(a.threadId)).id, answer: 'counter', amount: 2600, locale: 'fr', ip: null, origin })
    check('contre-proposition du vendeur', counter.ok, counter)
    // Deux acceptations en même temps sur le même objet (deux onglets, deux fils).
    const [x, y] = await Promise.all([
      answerOffer(admin, { threadId: a.threadId, viewer: { userId: alice, guest: null }, offerId: (await offerOf(a.threadId)).id, answer: 'accept', locale: 'fr', ip: null, origin }),
      answerOffer(admin, { threadId: b.threadId, viewer: sv, offerId: (await offerOf(b.threadId)).id, answer: 'accept', locale: 'fr', ip: null, origin }),
    ])
    const { data: acceptedRows } = await admin.from('sale_offers').select('id').eq('object_id', objectId).eq('status', 'accepted')
    check('deux acceptations simultanées : une seule réservation', (acceptedRows ?? []).length === 1, { x, y, accepted: (acceptedRows ?? []).length })
    check('objet réservé', (await reservationOf(admin, objectId)) !== null)

    // ── Enchères ───────────────────────────────────────────
    const { data: obj2 } = await admin.from('objects').insert({ user_id: seller, title: 'Audit enchère', status: 'owned', value_currency: 'EUR' }).select('id').single()
    const created = await createAuction(admin, seller, { ids: [obj2!.id as string], title: 'Audit enchère', startPrice: 2000, reservePrice: null, days: 1, endsAt: null, password: null })
    check('création de l’enchère', created.ok, created)
    if (!created.ok) throw new Error('enchère')
    const bidOf = (bidder: string, amount: number) => admin.rpc('place_auction_bid', { p_token: created.token, p_bidder: bidder, p_amount: amount })
    const ownBid = await bidOf(seller, 2500)
    check('enchère sur sa propre vente refusée', !!ownBid.error?.message.includes('OWN_AUCTION'), ownBid.error?.message)
    const low = await bidOf(alice, 1500)
    check('enchère trop basse refusée', !!low.error?.message.includes('BID_TOO_LOW'), low.error?.message)
    // Dix enchères au même montant, au même instant : une seule passe (verrou FOR UPDATE).
    const burst = await Promise.all(Array.from({ length: 10 }, (_, i) => bidOf(i % 2 ? alice : bruno, 2100)))
    const passed = burst.filter(r => !r.error).length
    check('10 enchères simultanées au même montant : une seule acceptée', passed === 1, { passed, errors: burst.filter(r => r.error).map(r => r.error!.message.slice(0, 20)) })
    await bidOf(alice, 2200)
    await bidOf(bruno, 2300)
    // Fin : on avance la date de fin dans le passé, puis le cron passe deux fois en même temps.
    const ended = new Date(Date.now() - 120_000).toISOString()
    await admin.from('auctions').update({ ends_at: ended }).eq('token', created.token)
    const late = await bidOf(alice, 2400)
    check('enchère après la fin refusée', !!late.error?.message.includes('AUCTION_CLOSED'), late.error?.message)
    const auction = (await loadAuctionByToken(admin, created.token))!
    const closes = await Promise.all([closeAuction(admin, auction, origin), closeAuction(admin, auction, origin)])
    check('clôture lancée deux fois : une seule fait le travail', closes.filter(c => c === 'won').length === 1 && closes.includes('skipped'), closes)
    const { data: threads } = await admin.from('threads').select('id').eq('auction_id', auction.id)
    check('une seule conversation gagnant ↔ vendeur', (threads ?? []).length === 1, (threads ?? []).length)
    const { data: msgs } = await admin.from('thread_messages').select('id').in('thread_id', (threads ?? []).map(t => t.id))
    check('un seul message automatique', (msgs ?? []).length === 1, (msgs ?? []).length)
    const handed = await manageAuction(admin, auction, 'handed_over')
    const { data: sold } = await admin.from('objects').select('status, sold_price').eq('id', obj2!.id).single()
    check('remise : objet vendu au prix gagnant', handed.ok && sold?.status === 'sold' && Number(sold?.sold_price) === 2300, { handed, sold })
  } finally {
    for (const id of users) await admin.auth.admin.deleteUser(id)
    console.log(`\n${results.filter(r => r.ok).length}/${results.length} vérifications OK`)
  }
}

main().catch(e => { console.error(e); process.exit(1) })
