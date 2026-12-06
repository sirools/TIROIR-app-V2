#!/usr/bin/env node
// Liens personnels de la page de Noël, un par contributeur Ulule :
//   https://tiroir.app/merci-noel?prenom=<prénom>&cle=<clé du labyrinthe>
//
// À lancer par Clément, sur sa machine, depuis la racine du dépôt :
//
//   node --env-file=web/.env scripts/liens-merci-noel.mjs
//   node --env-file=web/.env scripts/liens-merci-noel.mjs ~/Desktop/liens.csv
//
// - Les contributeurs viennent de la table `contributions` (import de
//   l'export Ulule, back-office → Ulule) : contributions payées, une ligne
//   par adresse e-mail. Importer le dernier export avant de lancer.
// - La clé du labyrinthe (LABYRINTHE_CLE de Vercel) est demandée au
//   clavier, sans s'afficher. Elle n'est écrite que dans le fichier produit.
// - Le résultat est un CSV (prénom ; e-mail ; lien) pour un tableur ou un
//   publipostage. Rien n'est affiché à l'écran que des totaux.
//
// Le fichier contient la clé et des adresses : ne pas le partager tel quel,
// ne pas le mettre dans le dépôt.
import { writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import readline from 'node:readline'

export const SITE = 'https://tiroir.app'
const PRENOM_MAX = 40
// Mêmes règles que web/lib/merciNoel.ts (cleanPrenom) : la page ignore un
// prénom qui ne les respecte pas (web/__tests__/liensMerciNoel.test.ts).
const PRENOM_OK = /^[\p{L}\p{M}' ’-]+$/u

/** Prénom tiré du nom Ulule (« Raphaël Dupont » → « Raphaël »), ou null. */
export function prenomDe(nom) {
  const premier = String(nom ?? '').normalize('NFC').trim().split(/\s+/)[0] ?? ''
  if (!premier || !PRENOM_OK.test(premier) || !/\p{L}/u.test(premier)) return null
  const court = Array.from(premier).slice(0, PRENOM_MAX).join('')
  // « JEAN » → « Jean », « marie-claire » → « Marie-Claire ».
  const tout = court === court.toUpperCase() || court === court.toLowerCase()
  return tout ? court.toLowerCase().replace(/(^|[-' ’])(\p{L})/gu, (m, sep, l) => sep + l.toUpperCase()) : court
}

/** Le lien d'un contributeur ; sans prénom utilisable, la page dit « Merci. ». */
export function lienDe(prenom, cle) {
  const params = new URLSearchParams()
  if (prenom) params.set('prenom', prenom)
  params.set('cle', cle)
  // URLSearchParams code les espaces en « + » : la page les lit bien,
  // mais %20 passe partout (messageries, tableurs).
  return `${SITE}/merci-noel?${params.toString().replace(/\+/g, '%20')}`
}

/** Une ligne par adresse (la première contribution payée), dans l'ordre d'arrivée. */
export function lignes(contributions, cle) {
  const vues = new Set()
  const out = []
  for (const c of contributions) {
    const email = (c.contributor_email ?? '').trim().toLowerCase()
    if (!email || vues.has(email)) continue
    vues.add(email)
    const prenom = prenomDe(c.contributor_name)
    out.push({ prenom: prenom ?? '', email, lien: lienDe(prenom, cle) })
  }
  return out
}

function csv(rows) {
  const champ = v => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  // BOM : accents lisibles dans Excel.
  return '﻿' + ['prénom;e-mail;lien', ...rows.map(r => [r.prenom, r.email, r.lien].map(champ).join(';'))].join('\n') + '\n'
}

async function contributionsPayees(url, key) {
  const out = []
  for (let offset = 0; ; offset += 1000) {
    const q = `select=contributor_name,contributor_email,contributed_at&is_paid=eq.true&order=contributed_at.asc.nullslast,id.asc&limit=1000&offset=${offset}`
    const res = await fetch(`${url}/rest/v1/contributions?${q}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } })
    if (!res.ok) throw new Error(`Supabase ${res.status} : ${await res.text()}`)
    const page = await res.json()
    out.push(...page)
    if (page.length < 1000) return out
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

  const rows = lignes(await contributionsPayees(url, key), cle)
  const fichier = path.resolve(process.argv[2] ?? path.join(homedir(), 'Desktop', 'liens-merci-noel.csv'))
  writeFileSync(fichier, csv(rows), { mode: 0o600 })
  const sansPrenom = rows.filter(r => !r.prenom).length
  console.log(`${rows.length} liens écrits dans ${fichier}`)
  if (sansPrenom) console.log(`${sansPrenom} sans prénom utilisable : leur page dira « Merci. »`)
  console.log('Le fichier contient la clé : ne le partagez pas tel quel.')
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(e => { console.error(e.message); process.exit(1) })
}
