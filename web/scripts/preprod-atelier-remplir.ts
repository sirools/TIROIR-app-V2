// Atelier Gobelins : remplir la PRÉ-PROD de données fictives, puis tout
// remettre comme avant. strategie/backoffice-bac-a-sable.md, § 4 et 5.
// Refuse de tourner sur une autre base que la pré-prod (lib/preprod.ts).
//
// Remplir (la veille) : ~40 comptes demoNN@atelier.tiroir.invalid
// (gratuit, Premium, Pro), abonnements inventés, collections, objets, une
// photo en aplat par objet, dépenses IA inventées. Sauvegarde d'abord
// app_settings dans SAUVEGARDE (hors du dépôt).
//
//   PREPROD_URL=https://qjcwunmfhgkflebguoxo.supabase.co PREPROD_SERVICE_KEY=… \
//   COMPTES=40 SAUVEGARDE=$HOME/Desktop/app-settings-preprod.json \
//     npx vite-node scripts/preprod-atelier-remplir.ts remplir
//
// Vider (après l'atelier) : comptes de démonstration ET comptes étudiants du
// lot (avec leurs photos), tables du bac à sable, et app_settings remis
// depuis SAUVEGARDE si elle est donnée.
//
//   PREPROD_URL=… PREPROD_SERVICE_KEY=… SAUVEGARDE=$HOME/Desktop/app-settings-preprod.json \
//     npx vite-node scripts/preprod-atelier-remplir.ts vider
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'
import { assertOutsideRepo, assertPreprod, isBatchAccount } from '../lib/atelierAccounts'
import {
  DEMO_DEFAULT, DEMO_METADATA, PHOTO_COLORS, daysAgoIso, demoAccounts, demoSubscriptionId,
  isDemoAccount, placeholderPng, settingsToRestore, type DemoAccount,
} from '../lib/atelierSeed'
import { deleteAccountWithFiles } from '../lib/studentsServer'

const URL = process.env.PREPROD_URL ?? ''
const KEY = process.env.PREPROD_SERVICE_KEY ?? ''
assertPreprod(URL)
if (!KEY) throw new Error('PREPROD_SERVICE_KEY manquante.')
// Rien ne doit partir d'ici, même par accident.
delete process.env.RESEND_API_KEY

const BUCKET = 'object-images'
const REPO = resolve(__dirname, '..', '..')
const admin: SupabaseClient = createClient(URL, KEY, { auth: { persistSession: false } })

async function allUsers(): Promise<User[]> {
  const users: User[] = []
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) throw new Error(`liste des comptes : ${error.message}`)
    users.push(...data.users)
    if (data.users.length < 1000) return users
  }
}

const must = <T,>(label: string, r: { data: T; error: { message: string } | null }): T => {
  if (r.error) throw new Error(`${label} : ${r.error.message}`)
  return r.data
}

async function seedAccount(a: DemoAccount, now: number): Promise<{ objects: number; photos: number; calls: number }> {
  const created = await admin.auth.admin.createUser({ email: a.email, email_confirm: true, user_metadata: { ...DEMO_METADATA } })
  if (created.error || !created.data.user) throw new Error(`${a.email} : ${created.error?.message}`)
  const uid = created.data.user.id

  // Profil et tiroir : créés par le déclencheur d'inscription ; on complète.
  must('profil', await admin.from('profiles').update({
    display_name: a.displayName, plan: a.plan, plan_source: a.plan === 'free' ? null : 'web',
  }).eq('id', uid))
  let drawer = must('tiroir', await admin.from('drawers').select('id').eq('user_id', uid).maybeSingle())
  if (!drawer) drawer = must('tiroir', await admin.from('drawers').insert({ user_id: uid }).select('id').single())

  if (a.plan !== 'free') {
    must('abonnement', await admin.from('subscriptions').insert({
      user_id: uid, source: 'stripe', external_id: demoSubscriptionId(a.n), tier: a.plan, period: a.period,
      status: 'active', current_period_end: daysAgoIso(a.period === 'yearly' ? -200 : -20, now),
    }))
  }

  let objects = 0, photos = 0
  for (const c of a.collections) {
    const col = must('collection', await admin.from('collections')
      .insert({ user_id: uid, drawer_id: (drawer as { id: string }).id, name: c.name }).select('id').single()) as { id: string }
    for (const o of c.objects) {
      const at = daysAgoIso(o.daysAgo, now)
      const obj = must('objet', await admin.from('objects').insert({
        user_id: uid, collection_id: col.id, title: o.title, status: o.status, attributes: o.attributes,
        created_at: at, updated_at: at,
      }).select('id').single()) as { id: string }
      objects++
      const png = placeholderPng(PHOTO_COLORS[o.color])
      const path = `${uid}/${obj.id}/demo-0.png`
      const up = await admin.storage.from(BUCKET).upload(path, png, { contentType: 'image/png', upsert: true })
      if (up.error) throw new Error(`photo : ${up.error.message}`)
      must('photo', await admin.from('object_images').insert({
        object_id: obj.id, user_id: uid, storage_path: path, mime_type: 'image/png', size_bytes: png.length, position: 0, is_cover: true,
      }))
      photos++
    }
  }

  if (a.aiCalls.length) {
    must('dépenses IA', await admin.from('ai_usage').insert(a.aiCalls.map(c => ({
      user_id: uid, feature: c.feature, model: c.model, input_tokens: c.input_tokens, output_tokens: c.output_tokens,
      cost_usd: c.cost_usd, duration_ms: c.duration_ms, meta: { seed_batch: DEMO_METADATA.seed_batch },
      created_at: daysAgoIso(c.daysAgo, now),
    }))))
  }
  return { objects, photos, calls: a.aiCalls.length }
}

async function remplir() {
  const total = Number(process.env.COMPTES ?? DEMO_DEFAULT)
  const backup = process.env.SAUVEGARDE ?? ''
  assertOutsideRepo(backup, REPO)
  const accounts = demoAccounts(total)

  const existing = (await allUsers()).filter(isDemoAccount)
  if (existing.length) throw new Error(`${existing.length} compte(s) de démonstration déjà là : lancer « vider » d'abord.`)

  // Sauvegarde des réglages avant tout (jamais écrasée : c'est l'état d'avant l'atelier).
  if (existsSync(backup)) {
    console.log(`Sauvegarde déjà présente, gardée telle quelle : ${backup}`)
  } else {
    const settings = must('app_settings', await admin.from('app_settings').select('*').eq('id', 1).single())
    writeFileSync(backup, JSON.stringify(settings, null, 2), { mode: 0o600 })
    console.log(`Réglages sauvegardés : ${backup}`)
  }

  const now = Date.now()
  const sum = { accounts: 0, objects: 0, photos: 0, calls: 0 }
  const plans = { free: 0, premium: 0, pro: 0 }
  for (const a of accounts) {
    const r = await seedAccount(a, now)
    sum.accounts++; sum.objects += r.objects; sum.photos += r.photos; sum.calls += r.calls; plans[a.plan]++
  }
  const cost = accounts.flatMap(a => a.aiCalls).reduce((s, c) => s + c.cost_usd, 0)
  console.log(`${sum.accounts} comptes de démonstration (${plans.free} gratuits, ${plans.premium} Premium, ${plans.pro} Pro).`)
  console.log(`${sum.objects} objets, ${sum.photos} photos, ${sum.calls} appels IA inventés (${cost.toFixed(2)} $ fictifs).`)
  console.log('Aucun e-mail envoyé ; les comptes n’ont pas de mot de passe (personne ne s’y connecte).')
}

async function vider() {
  const backup = process.env.SAUVEGARDE ?? ''
  const users = await allUsers()
  const demo = users.filter(isDemoAccount)
  const students = users.filter(isBatchAccount)
  let files = 0
  const failures: string[] = []
  for (const u of [...demo, ...students]) {
    try { files += await deleteAccountWithFiles(admin, u.id) }
    catch (e) { failures.push(`${u.email} : ${(e as Error).message}`) }
  }
  console.log(`${demo.length} compte(s) de démonstration et ${students.length} compte(s) étudiant(s) du lot ; ${failures.length} échec(s), ${files} fichier(s) supprimé(s).`)

  // Tables du bac à sable : absentes si le brouillon n'a pas été appliqué.
  for (const table of ['sandbox_email_log', 'sandbox_settings'] as const) {
    const { error, count } = await admin.from(table).delete({ count: 'exact' }).not('user_id', 'is', null)
    console.log(error ? `${table} : non vidée (${error.message})` : `${table} : ${count ?? 0} ligne(s) supprimée(s).`)
  }

  if (backup) {
    assertOutsideRepo(backup, REPO)
    const values = settingsToRestore(JSON.parse(readFileSync(backup, 'utf8')))
    must('app_settings', await admin.from('app_settings').update(values).eq('id', 1))
    console.log(`app_settings remis depuis ${backup} (${Object.keys(values).length} réglages). La sauvegarde peut être supprimée.`)
  } else {
    console.log('SAUVEGARDE non donnée : app_settings laissé tel quel.')
  }
  if (failures.length) { console.error(failures.join('\n')); process.exitCode = 1 }
}

const command = process.argv[2]
;(command === 'remplir' ? remplir() : command === 'vider' ? vider() : Promise.reject(new Error('Commande : remplir ou vider.')))
  .catch(e => { console.error((e as Error).message); process.exitCode = 1 })
