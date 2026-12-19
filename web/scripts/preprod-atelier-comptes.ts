// Atelier Gobelins, voie A (strategie/atelier-gobelins.md) : comptes
// étudiants créés d'avance sur la PRÉ-PROD, sans aucun e-mail, et leur
// suppression après l'atelier. Refuse de tourner sur une autre base que la
// pré-prod (lib/atelierAccounts.ts).
//
// Créer (la promotion doit exister, son code être ACTIF et l'espace
// OUVERT : le déclencheur attach_student_cohort refuse sinon) :
//
//   PREPROD_URL=https://qjcwunmfhgkflebguoxo.supabase.co PREPROD_SERVICE_KEY=… \
//   SITE=<adresse publique du site de pré-prod> CODE=GOBELINS-ATELIER COMPTES=30 \
//   CARTES=$HOME/Desktop/cartes-atelier.html \
//     npx vite-node scripts/preprod-atelier-comptes.ts creer
//
// Les mots de passe n'existent qu'une fois, dans le fichier des cartes
// (hors du dépôt, exigé) : l'imprimer, puis le supprimer.
//
// Vider (après l'atelier ; la purge de la promotion dans /admin/etudiants
// fait déjà l'essentiel, ceci ramasse ce qui reste du lot) :
//
//   PREPROD_URL=… PREPROD_SERVICE_KEY=… npx vite-node scripts/preprod-atelier-comptes.ts vider
import { randomInt } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'
import {
  MAX_ACCOUNTS, accountEmail, accountMetadata, assertOutsideRepo, assertPreprod,
  cardsHtml, generatePassword, isBatchAccount, loginUrl,
} from '../lib/atelierAccounts'
import { deleteAccountWithFiles } from '../lib/studentsServer'

const URL = process.env.PREPROD_URL ?? ''
const KEY = process.env.PREPROD_SERVICE_KEY ?? ''
assertPreprod(URL)
if (!KEY) throw new Error('PREPROD_SERVICE_KEY manquante.')
// Rien ne doit partir d'ici, même par accident.
delete process.env.RESEND_API_KEY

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

async function creer() {
  const site = process.env.SITE ?? ''
  const count = Number(process.env.COMPTES ?? '0')
  const cards = process.env.CARTES ?? ''
  if (!/^https:\/\//.test(site)) throw new Error('SITE : adresse publique https du site de pré-prod.')
  if (!Number.isInteger(count) || count < 1 || count > MAX_ACCOUNTS) throw new Error(`COMPTES : 1 à ${MAX_ACCOUNTS}.`)
  assertOutsideRepo(cards, resolve(__dirname, '..', '..'))
  const metadata = accountMetadata(process.env.CODE ?? '')

  const existing = new Set((await allUsers()).map(u => (u.email ?? '').toLowerCase()))
  const created: { email: string; password: string }[] = []
  for (let n = 1; n <= count; n++) {
    const email = accountEmail(n)
    if (existing.has(email)) {
      // Mot de passe inconnu : ne pas imprimer une carte fausse.
      throw new Error(`${email} existe déjà : lancer « vider » d'abord.`)
    }
    const password = generatePassword(randomInt)
    const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: metadata })
    if (error) {
      const hint = /STUDENT_CODE_REFUSED/.test(error.message) ? ' (code inactif, promotion terminée ou espace fermé)'
        : /STUDENT_COHORT_FULL/.test(error.message) ? ' (promotion complète)' : ''
      if (created.length) writeFileSync(cards, cardsHtml(site, created), { mode: 0o600 })
      throw new Error(`${email} : ${error.message}${hint}. ${created.length} compte(s) créé(s)${created.length ? `, cartes dans ${cards}` : ''}.`)
    }
    created.push({ email, password })
  }
  writeFileSync(cards, cardsHtml(site, created), { mode: 0o600 })
  console.log(`${created.length} comptes créés, rattachés à ${metadata.student_cohort_code}.`)
  console.log(`Cartes : ${cards} (à imprimer, puis supprimer).`)
  console.log(`Connexion : ${loginUrl(site)}`)
}

async function vider() {
  const batch = (await allUsers()).filter(isBatchAccount)
  let files = 0
  const failures: string[] = []
  for (const u of batch) {
    try { files += await deleteAccountWithFiles(admin, u.id) }
    catch (e) { failures.push(`${u.email} : ${(e as Error).message}`) }
  }
  console.log(`${batch.length - failures.length}/${batch.length} comptes du lot supprimés, ${files} fichier(s).`)
  if (failures.length) { console.error(failures.join('\n')); process.exitCode = 1 }
}

const command = process.argv[2]
;(command === 'creer' ? creer() : command === 'vider' ? vider() : Promise.reject(new Error('Commande : creer ou vider.')))
  .catch(e => { console.error((e as Error).message); process.exitCode = 1 })
