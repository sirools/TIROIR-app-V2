#!/usr/bin/env node
// Démo de l'API assureurs (docs/PLAN-API-ASSUREURS.md, § 7), sur la
// PRÉ-PROD seulement. Crée, ou retrouve s'ils existent :
//   - l'assureur « Assureur de démonstration » (is_test) ;
//   - un compte de démonstration « atelier » (profiles.is_demo), sa
//     collection « Atelier » et les six machines à bois FICTIVES de la page
//     /assureurs (mêmes noms, valeurs et dates) ;
//   - le partage actif du compte avec l'assureur de démo ;
//   - une clé tir_test_…, affichée une seule fois (à la première création,
//     ou avec --new-key, qui révoque les clés de démo précédentes).
//
//   SUPABASE_URL=https://qjcwunmfhgkflebguoxo.supabase.co \
//   SUPABASE_SERVICE_ROLE_KEY=… \
//   node scripts/insurers-demo.mjs [--new-key]
//
// Rejouable sans dommage. Refuse de tourner sur la base de production.
// Puis : docs/api-assureurs/demo.http.
import { createRequire } from 'node:module'
import { createHash, randomBytes } from 'node:crypto'

const require = createRequire(new URL('../web/package.json', import.meta.url))
const { createClient } = require('@supabase/supabase-js')

const PROD_REF = 'jsduaelevpwflvwhhhvx'
const url = process.env.SUPABASE_URL ?? ''
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''
if (!url || !serviceKey) {
  console.error('SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont requis (pré-prod).')
  process.exit(1)
}
if (url.includes(PROD_REF)) {
  console.error('Base de production : refusé. Ce script ne sert que la pré-prod.')
  process.exit(1)
}

const db = createClient(url, serviceKey, { auth: { persistSession: false } })

const INSURER = { slug: 'demo-assureur', name: 'Assureur de démonstration', contact_email: null, is_test: true }
// Adresse non distribuable (.invalid) : aucun e-mail réel ne part.
const DEMO_EMAIL = 'atelier@demo.tiroir.invalid'
const DEMO_NAME = 'Atelier de menuiserie (fictif)'

// Les machines de l'exemple de la page /assureurs (web/lib/insurers.ts et
// design/i18n/site/fr.json, section assureurs.rapport.machines).
const MACHINES = [
  { title: 'Scie à format', condition: 'Bon état', value: 4800, recorded: '2015-03-12' },
  { title: 'Dégauchisseuse-raboteuse', condition: 'Bon état', value: 3200, recorded: '2015-03-12' },
  { title: 'Toupie', condition: 'État correct', value: 2600, recorded: '2015-09-04' },
  { title: 'Scie à ruban', condition: 'Très bon état', value: 1900, recorded: '2016-02-21' },
  { title: 'Mortaiseuse à mèche', condition: 'État correct', value: 1400, recorded: '2016-06-30' },
  { title: 'Aspiration à copeaux', condition: 'Bon état', value: 900, recorded: '2016-11-08' },
]

const step = (msg) => console.log(`✓ ${msg}`)
const must = (what, { data, error }) => {
  if (error) { console.error(`✗ ${what} : ${error.message}`); process.exit(1) }
  return data
}

// Même format que web/lib/insurersAuth.ts.
function generateKey() {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789'
  const prefix = Array.from(randomBytes(8), b => alphabet[b % alphabet.length]).join('')
  const key = `tir_test_${prefix}_${randomBytes(32).toString('base64url')}`
  return { key, prefix, hash: createHash('sha256').update(key, 'utf8').digest('hex') }
}

// 1. Assureur
let insurer = must('assureur', await db.from('insurers').select('id, name').eq('slug', INSURER.slug).maybeSingle())
if (!insurer) insurer = must('assureur', await db.from('insurers').insert(INSURER).select('id, name').single())
step(`assureur « ${insurer.name} »`)

// 2. Compte de démonstration
let userId
const { data: list } = await db.auth.admin.listUsers({ perPage: 1000 })
const existing = list?.users?.find(u => u.email === DEMO_EMAIL)
let password = null
if (existing) {
  userId = existing.id
  step(`compte ${DEMO_EMAIL} (existant)`)
} else {
  password = randomBytes(12).toString('base64url')
  const created = must('compte', await db.auth.admin.createUser({
    email: DEMO_EMAIL, password, email_confirm: true, user_metadata: { locale: 'fr', display_name: DEMO_NAME },
  }))
  userId = created.user.id
  step(`compte ${DEMO_EMAIL} créé`)
}
const profile = must('profil', await db.from('profiles').select('id').eq('id', userId).maybeSingle())
if (profile) must('profil', await db.from('profiles').update({ is_demo: true, display_name: DEMO_NAME }).eq('id', userId))
else must('profil', await db.from('profiles').insert({ id: userId, is_demo: true, display_name: DEMO_NAME }))
step('profil marqué « démo »')

// 3. Tiroir, collection, machines
let drawer = must('tiroir', await db.from('drawers').select('id').eq('user_id', userId).limit(1).maybeSingle())
if (!drawer) drawer = must('tiroir', await db.from('drawers').insert({ user_id: userId }).select('id').single())
let collection = must('collection', await db.from('collections').select('id').eq('user_id', userId).eq('name', 'Atelier').maybeSingle())
if (!collection) {
  collection = must('collection', await db.from('collections')
    .insert({ user_id: userId, drawer_id: drawer.id, name: 'Atelier', emoji: '🪚' }).select('id').single())
}
const have = new Set(must('objets', await db.from('objects').select('title').eq('user_id', userId)).map(o => o.title))
for (const m of MACHINES) {
  if (have.has(m.title)) continue
  must(m.title, await db.from('objects').insert({
    user_id: userId,
    collection_id: collection.id,
    title: m.title,
    status: 'owned',
    attributes: { category: 'Machine à bois', condition: m.condition },
    market_value: m.value,
    value_currency: '€',
    value_estimated_at: `${m.recorded}T09:00:00Z`,
    created_at: `${m.recorded}T09:00:00Z`,
  }))
}
step(`collection « Atelier » et ${MACHINES.length} machines fictives`)

// 4. Partage actif
let consent = must('partage', await db.from('insurer_consents').select('id')
  .eq('user_id', userId).eq('insurer_id', insurer.id).eq('status', 'active').maybeSingle())
if (!consent) {
  consent = must('partage', await db.from('insurer_consents').insert({
    user_id: userId, insurer_id: insurer.id, display_name: DEMO_NAME, policy_ref: 'DEMO-0001',
    share_purchase_prices: false, include_unfiled: false, consent_text_version: 'demo',
  }).select('id').single())
}
must('collection partagée', await db.from('insurer_consent_collections')
  .upsert({ consent_id: consent.id, collection_id: collection.id, user_id: userId }, { onConflict: 'consent_id,collection_id' }))
step(`partage actif (identifiant d'assuré pour l'API : ${consent.id})`)

// 5. Clé de test
const keys = must('clés', await db.from('insurer_api_keys').select('id').eq('insurer_id', insurer.id).is('revoked_at', null))
let newKey = null
if (process.argv.includes('--new-key') || keys.length === 0) {
  if (keys.length) {
    must('révocation', await db.from('insurer_api_keys').update({ revoked_at: new Date().toISOString() }).in('id', keys.map(k => k.id)))
  }
  const g = generateKey()
  must('clé', await db.from('insurer_api_keys').insert({
    insurer_id: insurer.id, prefix: g.prefix, key_hash: g.hash, label: 'démo', rate_limit_per_minute: 60,
  }))
  newKey = g.key
}

console.log('')
if (newKey) console.log(`Clé de test (affichée une seule fois) :\n  ${newKey}\n`)
else console.log('Clé de test : déjà créée (relancer avec --new-key pour en obtenir une nouvelle).\n')
if (password) console.log(`Connexion au compte de démo (pré-prod) :\n  ${DEMO_EMAIL} / ${password}\n`)
console.log('Requêtes prêtes à rejouer : docs/api-assureurs/demo.http')
