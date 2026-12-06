#!/usr/bin/env node
// Liens personnels du labyrinthe Torix 360°, un par inscrit de Tiroir :
//   https://tiroir.app/labyrinthe?j=<jeton du joueur>
//
// À lancer par Clément, sur sa machine, depuis la racine du dépôt :
//
//   node --env-file=web/.env scripts/liens-labyrinthe.mjs
//   node --env-file=web/.env scripts/liens-labyrinthe.mjs ~/Desktop/liens.csv
//
// - Les joueurs sont les comptes de Tiroir dont l'adresse est confirmée
//   (les adresses relais d'Apple, @privaterelay.appleid.com, sont comptées
//   à part : les e-mails n'y arrivent pas tant que l'expéditeur n'est pas
//   déclaré chez Apple).
// - La clé du labyrinthe (LABYRINTHE_CLE de Vercel) est demandée au
//   clavier, sans s'afficher. Elle signe les jetons ; elle n'est écrite
//   nulle part, et aucun lien ne la contient.
// - Le résultat est un CSV (e-mail ; lien) pour un publipostage. Rien n'est
//   affiché à l'écran que des totaux.
//
// Chaque lien ouvre le labyrinthe à son destinataire : ne pas partager le
// fichier, ne pas le mettre dans le dépôt. Un lien qui circule trop se
// coupe dans la table labyrinthe_parcours (revoque_at).
import { createHmac } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import readline from 'node:readline'

export const SITE = 'https://tiroir.app'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/**
 * Le jeton d'un inscrit. Même calcul que web/lib/labyrintheJoueur.ts
 * (jetonDe) : web/__tests__/labyrintheJoueur.test.ts vérifie qu'ils
 * donnent le même résultat.
 */
export function jetonInscrit(compte, cle) {
  if (!UUID.test(compte)) throw new Error(`Identifiant de compte inattendu : ${compte}`)
  const sujet = `u:${compte}`
  const signe = createHmac('sha256', cle).update(`labyrinthe-joueur:${sujet}`).digest('base64url').slice(0, 32)
  return `${Buffer.from(sujet).toString('base64url')}.${signe}`
}

export const lienDe = (compte, cle) => `${SITE}/labyrinthe?j=${jetonInscrit(compte, cle)}`

/** Une ligne par adresse confirmée ; les adresses relais d'Apple à part. */
export function lignes(comptes, cle) {
  const vues = new Set()
  const out = []
  for (const c of comptes) {
    const email = (c.email ?? '').trim().toLowerCase()
    if (!email || !c.email_confirmed_at || vues.has(email)) continue
    vues.add(email)
    out.push({ email, lien: lienDe(c.id, cle), relais: email.endsWith('@privaterelay.appleid.com') })
  }
  return out
}

function csv(rows) {
  const champ = v => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  // BOM : accents lisibles dans Excel.
  return '﻿' + ['e-mail;lien;relais Apple', ...rows.map(r => [r.email, r.lien, r.relais ? 'oui' : ''].map(champ).join(';'))].join('\n') + '\n'
}

async function comptes(url, key) {
  const out = []
  for (let page = 1; ; page++) {
    const res = await fetch(`${url}/auth/v1/admin/users?page=${page}&per_page=1000`, { headers: { apikey: key, Authorization: `Bearer ${key}` } })
    if (!res.ok) throw new Error(`Supabase ${res.status} : ${await res.text()}`)
    const { users = [] } = await res.json()
    out.push(...users)
    if (users.length < 1000) return out
  }
}

function demanderCle() {
  if (process.env.LABYRINTHE_CLE) return Promise.resolve(process.env.LABYRINTHE_CLE)
  return new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    rl.stdoutMuted = false
    rl._writeToOutput = s => { if (!rl.stdoutMuted) rl.output.write(s) }
    rl.question('Clé du labyrinthe (rien ne s’affiche) : ', cle => { rl.close(); process.stdout.write('\n'); resolve(cle) })
    rl.stdoutMuted = true
  })
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY manquantes : lancer avec --env-file=web/.env')
  const cle = (await demanderCle()).trim()
  if (cle.length < 12) throw new Error('Clé trop courte (12 caractères au moins) : rien n’est écrit.')

  const rows = lignes(await comptes(url, key), cle)
  const fichier = path.resolve(process.argv[2] ?? path.join(homedir(), 'Desktop', 'liens-labyrinthe.csv'))
  writeFileSync(fichier, csv(rows), { mode: 0o600 })
  const relais = rows.filter(r => r.relais).length
  console.log(`${rows.length} liens écrits dans ${fichier}`)
  if (relais) console.log(`${relais} adresses relais d’Apple (colonne « relais Apple ») : les e-mails risquent de ne pas arriver.`)
  console.log('Chaque lien ouvre le labyrinthe à son destinataire : ne partagez pas ce fichier.')
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(e => { console.error(e.message); process.exit(1) })
}
