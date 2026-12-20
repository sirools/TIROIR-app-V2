#!/usr/bin/env node
// Pose les e-mails d'authentification générés (supabase/templates/auth)
// dans la configuration Auth d'un projet Supabase, par l'API
// d'administration. Le jeton vient de SUPABASE_ACCESS_TOKEN ; il n'est
// jamais affiché.
//
//   SUPABASE_ACCESS_TOKEN=… node scripts/auth-emails-apply.mjs <ref> [--dry-run]
//
// L'adresse de vérification du modèle d'inscription est celle du projet
// visé (https://<ref>.supabase.co) : la pré-prod renvoie vers la pré-prod.
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { authEmailSubject, authEmailTemplate } from '../design/authEmails.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const [ref] = process.argv.slice(2).filter(a => !a.startsWith('--'))
const dryRun = process.argv.includes('--dry-run')

if (!ref || !/^[a-z]{20}$/.test(ref)) {
  console.error('Usage : node scripts/auth-emails-apply.mjs <ref du projet> [--dry-run]')
  process.exit(1)
}

const supabaseUrl = `https://${ref}.supabase.co`
const body = {
  mailer_subjects_confirmation: authEmailSubject(ROOT, 'confirmation'),
  mailer_templates_confirmation_content: authEmailTemplate(ROOT, 'confirmation', supabaseUrl),
  mailer_subjects_recovery: authEmailSubject(ROOT, 'recovery'),
  mailer_templates_recovery_content: authEmailTemplate(ROOT, 'recovery', supabaseUrl),
}

if (dryRun) {
  for (const [k, v] of Object.entries(body)) console.log(`${k} : ${v.length} caractères`)
  process.exit(0)
}

const token = process.env.SUPABASE_ACCESS_TOKEN
if (!token) {
  console.error('SUPABASE_ACCESS_TOKEN manquant')
  process.exit(1)
}

const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/config/auth`, {
  method: 'PATCH',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})
if (!res.ok) {
  console.error(`Échec ${res.status} : ${(await res.text()).slice(0, 300)}`)
  process.exit(1)
}
const saved = await res.json()
const same = Object.keys(body).every(k => saved[k] === body[k])
console.log(same ? `✓ E-mails d'authentification posés sur ${ref}` : `⚠ Posé sur ${ref}, mais la configuration relue diffère`)
process.exit(same ? 0 : 1)
