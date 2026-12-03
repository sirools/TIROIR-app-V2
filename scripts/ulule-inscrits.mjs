#!/usr/bin/env node
// scripts/ulule-inscrits.mjs
//
// E-mail unique à tous les inscrits de Tiroir : la cagnotte Ulule de
// décembre 2026. Un seul envoi, aucune relance.
//
// Réutilise ce qui existe déjà, sans rien ajouter :
//   - Resend (même API que send-lifecycle-emails) ;
//   - email_preferences : le jeton de désinscription de chaque compte, et
//     la page /desinscription qui l'exploite (lien + en-têtes en un clic) ;
//   - email_sends : le journal, dont la contrainte UNIQUE(user_id, campaign)
//     garantit qu'un compte n'est servi qu'une fois, même si le script est
//     relancé ou lancé deux fois en même temps. Le webhook Resend y
//     rattache déjà remises, ouvertures, clics, rebonds et plaintes.
//
// Textes : design/i18n/email/fr.json, section ulule.inscrits (seule source).
// Couleurs : design/tokens.json.
//
// La base n'est modifiée QUE dans email_sends (campagne CAMPAGNE). Une
// seule exception, désactivée par défaut : --creer-jetons-manquants, pour
// un compte qui n'aurait pas encore de ligne dans email_preferences.
//
// Usage :
//   node scripts/ulule-inscrits.mjs --dry-run [--apercu <dossier>]
//   node scripts/ulule-inscrits.mjs --test [--variante nue|design]   (défaut : nue)
//   node scripts/ulule-inscrits.mjs --envoi-reel [--lot 25] [--limite 200]
//
// Environnement :
//   SUPABASE_URL               (défaut : le projet de prod)
//   SUPABASE_SERVICE_ROLE_KEY  lecture des comptes, écriture du journal
//   SUPABASE_APIKEY            facultatif : en-tête apikey, si différent
//   SUPABASE_KEY_HEADER=apikey clé au nouveau format, envoyée dans apikey seul
//   RESEND_API_KEY             --test et --envoi-reel seulement
//
// Exclusions manuelles (comptes de test, comptes du fondateur) :
//   scripts/ulule-inscrits.exclus.txt — une adresse par ligne, # pour un
//   commentaire. Fichier ignoré par git : il contient des adresses.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..')
const CAMPAGNE = 'ulule-inscrits-2026-12'
const ADRESSE_TEST = 'hello@tiroir.app'
const SITE = 'https://www.tiroir.app'
const LOGO = `${SITE}/icons/app-icon.png`
const LIEN_ULULE =
  'https://fr.ulule.com/tiroir-app/?utm_source=email&utm_medium=inscrits&utm_campaign=ulule-dec-2026'
const FICHIER_EXCLUS = join(RACINE, 'scripts', 'ulule-inscrits.exclus.txt')

const T = JSON.parse(readFileSync(join(RACINE, 'design/i18n/email/fr.json'), 'utf8')).ulule.inscrits
const TOKENS = JSON.parse(readFileSync(join(RACINE, 'design/tokens.json'), 'utf8')).color
const C = Object.fromEntries(Object.entries(TOKENS).map(([k, v]) => [k, v.value]))

// Le mail doit dire la même chose que le reste de Tiroir : date de fin et
// objectif sont relus dans web/lib/crowdfunding.ts (source du site, des
// autres e-mails Ulule et de Torix). Un écart bloque tout envoi.
export function verifierCoherence() {
  const src = readFileSync(join(RACINE, 'web/lib/crowdfunding.ts'), 'utf8')
  const fin = src.match(/endDate:\s*'([^']+)'/)?.[1]
  const objectif = Number(src.match(/goalEuros:\s*(\d+)/)?.[1])
  if (!fin || !objectif) throw new Error('crowdfunding.ts illisible : date de fin ou objectif introuvable')
  const jour = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', timeZone: 'Europe/Paris' })
    .format(new Date(fin)).replace(' ', '\u00a0')
  const montant = new Intl.NumberFormat('fr-FR').format(objectif).replace(/\s/g, '\u202f') + '\u00a0€'
  const corps = T.body.join(' ')
  const ecarts = []
  if (!T.subject.replace(/\s/g, ' ').includes(jour.replace(/\s/g, ' '))) ecarts.push(`objet sans « ${jour} »`)
  if (!corps.includes(jour)) ecarts.push(`texte sans « ${jour} »`)
  if (!corps.includes(montant)) ecarts.push(`texte sans « ${montant} »`)
  if (ecarts.length) throw new Error(`INCOHERENCE avec web/lib/crowdfunding.ts : ${ecarts.join(', ')}`)
  return { jour, montant }
}

// ── Arguments ─────────────────────────────────────────────────────

const args = process.argv.slice(2)
const has = f => args.includes(f)
const val = (f, d) => { const i = args.indexOf(f); return i >= 0 && args[i + 1] ? args[i + 1] : d }

const MODE = has('--envoi-reel') ? 'reel' : has('--test') ? 'test' : has('--dry-run') ? 'dry' : null
const PRINCIPAL = process.argv[1] === fileURLToPath(import.meta.url)
const LOT = Math.max(1, Math.min(100, Number(val('--lot', 25))))
const LIMITE = val('--limite', null) === null ? Infinity : Math.max(1, Number(val('--limite')))
const PAUSE_LOT_MS = Number(val('--pause', 5000))
const INCLURE_CONTRIBUTEURS = has('--inclure-contributeurs')
// Apple ne relaie que les expéditeurs déclarés dans Sign in with Apple : à
// l'envoi de présentation, chaque adresse privaterelay a rebondi.
const INCLURE_RELAIS_APPLE = has('--inclure-relais-apple')
const EXCLURE_PRO = has('--exclure-pro')
const CREER_JETONS = has('--creer-jetons-manquants')
const APERCU = val('--apercu', null)
// « nue » : un mail d'une personne à une autre, sans logo, fond, bouton ni
// pré-en-tête caché — ce qui pèse le plus vers l'onglet Promotions de Gmail.
const VARIANTE = val('--variante', 'nue')
if (!['nue', 'design'].includes(VARIANTE)) { console.error('--variante nue | design'); process.exit(2) }

// ── Supabase (REST, sans dépendance) ──────────────────────────────

const SB_URL = (process.env.SUPABASE_URL || 'https://jsduaelevpwflvwhhhvx.supabase.co').replace(/\/$/, '')
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || ''
const SB_APIKEY = process.env.SUPABASE_APIKEY || SB_KEY
// Clé historique (JWT) : apikey + Authorization. Nouvelle clé sb_secret_… :
// en-tête apikey seul (SUPABASE_KEY_HEADER=apikey), la passerelle en déduit le rôle.
const SB_APIKEY_SEUL = process.env.SUPABASE_KEY_HEADER === 'apikey' || SB_KEY.startsWith('sb_secret_')
const sbHeaders = extra => (SB_APIKEY_SEUL
  ? { apikey: SB_KEY, ...extra }
  : { apikey: SB_APIKEY, Authorization: `Bearer ${SB_KEY}`, ...extra })

async function sb(path, init = {}) {
  const r = await fetch(`${SB_URL}${path}`, { ...init, headers: sbHeaders(init.headers) })
  const corps = await r.text()
  if (!r.ok) throw new Error(`supabase ${init.method ?? 'GET'} ${path.split('?')[0]} → ${r.status} ${corps.slice(0, 300)}`)
  return corps ? JSON.parse(corps) : null
}

/** Lecture complète d'une table, par pages de 1000 (plafond de l'API). */
async function toutLire(table, select, filtre = '') {
  const lignes = []
  for (let debut = 0; ; debut += 1000) {
    const page = await sb(`/rest/v1/${table}?select=${select}${filtre}`, {
      headers: { Range: `${debut}-${debut + 999}`, 'Range-Unit': 'items' },
    })
    lignes.push(...page)
    if (page.length < 1000) return lignes
  }
}

async function tousLesComptes() {
  const comptes = []
  for (let page = 1; ; page++) {
    const r = await sb(`/auth/v1/admin/users?page=${page}&per_page=1000`)
    const users = r.users ?? []
    comptes.push(...users)
    if (users.length < 1000) return comptes
  }
}

// ── Rendu ─────────────────────────────────────────────────────────

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function remplir(s, valeurs) {
  const sortie = s.replace(/\{(\w+)\}/g, (_, k) => {
    if (valeurs[k] === undefined) throw new Error(`VARIABLE_MANQUANTE: ${k}`)
    return valeurs[k]
  })
  if (/\{\w+\}/.test(sortie)) throw new Error(`VARIABLE_NON_RESOLUE: ${sortie}`)
  return sortie
}

const POLICE = `-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif`

function bouton() {
  // Bouton en tableau : Outlook (moteur Word) ignore le padding d'un <a>.
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0">
<tr><td align="center" bgcolor="${C['orange-700']}" style="border-radius:10px;background:${C['orange-700']}">
<a href="${esc(LIEN_ULULE)}" target="_blank" style="display:inline-block;padding:14px 26px;font-family:${POLICE};font-size:16px;font-weight:700;line-height:20px;color:${C.white};text-decoration:none;border-radius:10px">${esc(T.button)}</a>
</td></tr></table>`
}

export function rendre({ desinscription, adresse, variante = VARIANTE }) {
  if (!adresse) throw new Error('ADRESSE_POSTALE_MANQUANTE')
  if (variante === 'nue') return rendreNue({ desinscription, adresse })
  const lienDesinscription = `<a href="${esc(desinscription)}" style="color:${C.muted};text-decoration:underline">${esc(T.unsubscribeLabel)}</a>`
  const p = html => `<p style="margin:0 0 18px;font-family:${POLICE};font-size:16px;line-height:26px;color:${C.ink}">${html}</p>`
  const corps = T.body.map(s => (s === '{bouton}' ? bouton() : p(remplir(esc(s), {}))))

  const html = `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><title>${esc(T.subject)}</title></head>
<body style="margin:0;padding:0;background:${C['beige-2']}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(T.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C['beige-2']}">
<tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:${C.white};border:1px solid ${C.border};border-radius:16px">
<tr><td style="padding:36px 36px 12px">
<img src="${LOGO}" width="40" height="40" alt="Tiroir" style="display:block;border:0;border-radius:10px;margin:0 0 28px">
${p(esc(T.greeting))}
${corps.join('\n')}
${p(esc(T.signature))}
</td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px">
<tr><td style="padding:20px 36px 0;font-family:${POLICE};font-size:13px;line-height:20px;color:${C.muted}">
${remplir(esc(T.footer), { desinscription: lienDesinscription })}<br>${esc(adresse)}
</td></tr></table>
</td></tr></table>
</body></html>`

  const texte = [
    T.greeting, '',
    ...T.body.flatMap(s => [s === '{bouton}' ? `${T.button} : ${LIEN_ULULE}` : s, '']),
    T.signature, '', '--',
    remplir(T.footer, { desinscription: desinscription }),
    adresse,
  ].join('\n')

  return { subject: T.subject, html, text: texte }
}

function texteBrut({ desinscription, adresse }) {
  return [
    T.greeting, '',
    ...T.body.flatMap(s => [s === '{bouton}' ? `${T.button} : ${LIEN_ULULE}` : s, '']),
    T.signature, '', '--',
    remplir(T.footer, { desinscription }),
    adresse,
  ].join('\n')
}

/** Même texte, mise en forme minimale, comme les autres e-mails Ulule (web/lib/ululeEmails.ts). */
function rendreNue({ desinscription, adresse }) {
  const p = html => `<p>${html}</p>`
  const corps = T.body.map(s => (s === '{bouton}'
    ? p(`<a href="${esc(LIEN_ULULE)}">${esc(T.button)}</a>`)
    : p(esc(s))))
  const pied = remplir(esc(T.footer), { desinscription: `<a href="${esc(desinscription)}">${esc(T.unsubscribeLabel)}</a>` })
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"></head>` +
    `<body style="font-size:16px;line-height:1.5">` +
    [p(esc(T.greeting)), ...corps, p(esc(T.signature)),
      `<p style="font-size:13px;color:${C.muted}">${pied}<br>${esc(adresse)}</p>`].join('') +
    `</body></html>`
  return { subject: T.subject, html, text: texteBrut({ desinscription, adresse }) }
}

// ── Resend ────────────────────────────────────────────────────────

async function envoyer(to, mail, desinscription) {
  const key = process.env.RESEND_API_KEY
  if (!key) throw new Error('RESEND_API_KEY manquante')
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: T.from,
        to: [to],
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
        // Désinscription en un clic depuis le client mail (exigée par Gmail
        // et Yahoo) : la page /desinscription désinscrit au chargement.
        headers: {
          'List-Unsubscribe': `<${desinscription}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
      }),
    })
    if (!r.ok) return { ok: false, erreur: `resend ${r.status}: ${(await r.text()).slice(0, 300)}` }
    return { ok: true, id: (await r.json())?.id ?? '' }
  } catch (e) {
    return { ok: false, erreur: `resend exception: ${e.message}` }
  }
}

const dormir = ms => new Promise(r => setTimeout(r, ms))
const lienDesinscription = token => `${SITE}/desinscription?t=${token}`

async function adressePostale() {
  const [r] = await sb('/rest/v1/app_settings?select=email_postal_address&id=eq.1')
  const a = (r?.email_postal_address ?? '').trim()
  if (!a) throw new Error('app_settings.email_postal_address est vide : aucun envoi sans adresse postale (obligation légale).')
  return a
}

// ── Destinataires ─────────────────────────────────────────────────

const DOMAINES_FICTIFS = /@(.+\.)?(example\.(com|org|net)|test|invalid|local|localhost|mailinator\.com|yopmail\.(com|fr)|guerrillamail\.com|tempmail\.com|10minutemail\.com)$/i

function exclusionsManuelles() {
  if (!existsSync(FICHIER_EXCLUS)) return new Set()
  return new Set(readFileSync(FICHIER_EXCLUS, 'utf8').split('\n')
    .map(l => l.replace(/#.*/, '').trim().toLowerCase()).filter(Boolean))
}

function planEffectif(p) {
  if (p?.plan === 'pro' && p.pro_expires_at && new Date(p.pro_expires_at) < new Date(new Date().toDateString())) return 'free'
  return p?.plan ?? 'free'
}

async function construireListe() {
  const [comptes, profils, prefs, ambassadeurs, contributions, journal, incidents] = await Promise.all([
    tousLesComptes(),
    toutLire('profiles', 'id,plan,pro_expires_at,is_admin'),
    toutLire('email_preferences', 'user_id,unsubscribed_at,unsubscribe_token'),
    toutLire('ambassadors', 'email,unsubscribed_at', '&email=not.is.null'),
    toutLire('contributions', 'contributor_email', '&is_paid=is.true&contributor_email=not.is.null'),
    toutLire('email_sends', 'user_id,status', `&campaign=eq.${CAMPAGNE}`),
    toutLire('email_sends', 'user_id,bounced_at,complained_at', '&or=(bounced_at.not.is.null,complained_at.not.is.null)'),
  ])
  const profilDe = new Map(profils.map(p => [p.id, p]))
  const prefDe = new Map(prefs.map(p => [p.user_id, p]))
  const ambassadeursDesinscrits = new Set(ambassadeurs.filter(a => a.unsubscribed_at).map(a => a.email.toLowerCase()))
  const contributeurs = new Set(contributions.map(c => c.contributor_email.toLowerCase()))
  const dejaJournalises = new Map(journal.map(j => [j.user_id, j.status]))
  const manuels = exclusionsManuelles()
  const plaintes = new Set(incidents.filter(i => i.complained_at).map(i => i.user_id))
  const rebonds = new Set(incidents.filter(i => i.bounced_at).map(i => i.user_id))

  const exclus = {}
  const exclure = (raison, email) => { (exclus[raison] ??= []).push(email ?? '(sans adresse)') }
  const vus = new Set()
  const retenus = []
  const sansJeton = []
  const maintenant = Date.now()

  // Les plus anciens d'abord : « les premières personnes à avoir ouvert Tiroir ».
  comptes.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))

  for (const u of comptes) {
    const email = (u.email ?? '').trim().toLowerCase()
    const profil = profilDe.get(u.id)
    const pref = prefDe.get(u.id)
    if (!email) { exclure('sans adresse e-mail', null); continue }
    if (!u.email_confirmed_at) { exclure('adresse non vérifiée', email); continue }
    if (u.is_anonymous) { exclure('compte anonyme', email); continue }
    if (u.banned_until && Date.parse(u.banned_until) > maintenant) { exclure('compte banni', email); continue }
    if (manuels.has(email)) { exclure('liste manuelle (ulule-inscrits.exclus.txt)', email); continue }
    if (profil?.is_admin) { exclure('compte admin', email); continue }
    if (EXCLURE_PRO && planEffectif(profil) === 'pro') { exclure('compte Pro', email); continue }
    if (DOMAINES_FICTIFS.test(email)) { exclure('domaine fictif ou jetable', email); continue }
    if (/@tiroir\.app$/.test(email)) { exclure('adresse interne @tiroir.app', email); continue }
    if (/(^|[._+-])test([._+-]|\d|@)/.test(email)) { exclure('adresse de test (« test » dans l’adresse)', email); continue }
    if (plaintes.has(u.id)) { exclure('plainte pour spam lors d’un envoi précédent', email); continue }
    if (rebonds.has(u.id)) { exclure('rebond lors d’un envoi précédent', email); continue }
    if (!INCLURE_RELAIS_APPLE && /@privaterelay\.appleid\.com$/.test(email)) { exclure('adresse Apple masquée (rebond assuré)', email); continue }
    if (pref?.unsubscribed_at) { exclure('désinscrit des e-mails Tiroir', email); continue }
    if (ambassadeursDesinscrits.has(email)) { exclure('désinscrit des e-mails Ulule', email); continue }
    if (!INCLURE_CONTRIBUTEURS && contributeurs.has(email)) { exclure('a déjà contribué sur Ulule', email); continue }
    if (vus.has(email)) { exclure('doublon', email); continue }
    vus.add(email)
    if (dejaJournalises.has(u.id)) { exclure(`déjà au journal (${dejaJournalises.get(u.id)})`, email); continue }
    if (!pref) { sansJeton.push({ user_id: u.id, email }); continue }
    retenus.push({ user_id: u.id, email, token: pref.unsubscribe_token, plan: planEffectif(profil) })
  }

  const pending = journal.filter(j => j.status === 'pending').length
  return { total: comptes.length, retenus, sansJeton, exclus, pending, journal: journal.length }
}

function resume(l) {
  console.log(`Comptes en base : ${l.total}`)
  console.log(`Destinataires retenus : ${l.retenus.length}` +
    ` (${['free', 'premium', 'pro'].map(k => `${l.retenus.filter(r => (r.plan || 'free') === k).length} ${k === 'free' ? 'gratuits' : k === 'premium' ? 'Premium' : 'Pro'}`).join(', ')}` +
    `${l.retenus.some(r => !['free', 'premium', 'pro'].includes(r.plan || 'free')) ? ', autres : ' + l.retenus.filter(r => !['free', 'premium', 'pro'].includes(r.plan || 'free')).map(r => r.plan).join('/') : ''})`)
  console.log(`Déjà au journal de la campagne « ${CAMPAGNE} » : ${l.journal} (dont ${l.pending} en attente)`)
  if (l.sansJeton.length) {
    console.log(`\n⚠ ${l.sansJeton.length} compte(s) sans ligne email_preferences, donc sans jeton de désinscription :`)
    for (const s of l.sansJeton) console.log(`   ${s.email}`)
    console.log('   Non servis tant que --creer-jetons-manquants n’est pas passé (écrit dans email_preferences).')
  }
  console.log('\nExclus :')
  for (const [raison, emails] of Object.entries(l.exclus).sort((a, b) => b[1].length - a[1].length)) {
    console.log(`  ${String(emails.length).padStart(4)}  ${raison}`)
  }
  // Ce qui a été écarté pour « compte de test » se relit en entier : une
  // règle trop large priverait quelqu'un de réel du message.
  const aRelire = ['compte admin', 'compte Pro', 'domaine fictif ou jetable', 'adresse interne @tiroir.app',
    'adresse de test (« test » dans l’adresse)', 'liste manuelle (ulule-inscrits.exclus.txt)']
  console.log('\nÉcartés comme comptes de test ou internes (à relire) :')
  for (const r of aRelire) for (const e of l.exclus[r] ?? []) console.log(`   ${e}  — ${r}`)
}

// ── Modes ─────────────────────────────────────────────────────────

async function dryRun() {
  const l = await construireListe()
  resume(l)
  console.log('\n5 premières adresses :')
  for (const r of l.retenus.slice(0, 5)) console.log(`   ${r.email}`)
  const adresse = await adressePostale()
  const mail = rendre({ desinscription: lienDesinscription(randomUUID()), adresse })
  console.log(`\nRendu : objet « ${mail.subject} », HTML ${(Buffer.byteLength(mail.html) / 1024).toFixed(1)} Ko (Gmail coupe au-delà de 102 Ko).`)
  if (APERCU) {
    mkdirSync(APERCU, { recursive: true })
    writeFileSync(join(APERCU, 'ulule-inscrits.html'), mail.html)
    writeFileSync(join(APERCU, 'ulule-inscrits.txt'), mail.text)
    console.log(`Aperçu écrit dans ${APERCU}`)
  }
  console.log('\nDry-run : rien n’a été envoyé ni écrit en base.')
}

async function test() {
  // Jeton inconnu de la base : le lien ouvre la vraie page /desinscription,
  // qui affiche son message, mais ne désinscrit personne.
  const desinscription = lienDesinscription(randomUUID())
  const mail = rendre({ desinscription, adresse: await adressePostale() })
  const r = await envoyer(ADRESSE_TEST, mail, desinscription)
  if (!r.ok) { console.error(`Échec : ${r.erreur}`); process.exit(1) }
  console.log(`Envoyé à ${ADRESSE_TEST} (Resend ${r.id}). Rien n’a été écrit en base.`)
}

async function envoiReel() {
  const adresse = await adressePostale()
  const l = await construireListe()
  resume(l)
  if (l.pending > 0) {
    // Même doctrine que la campagne J+3 : une ligne « pending » peut être un
    // envoi parti mais non confirmé. On ne la relâche jamais d'office.
    console.error(`\n${l.pending} ligne(s) « pending » au journal : vérifier dans Resend avant de relancer.`)
    process.exit(1)
  }
  if (l.sansJeton.length && CREER_JETONS) {
    const crees = await sb('/rest/v1/email_preferences?on_conflict=user_id&select=user_id,unsubscribe_token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Prefer: 'resolution=ignore-duplicates,return=representation' },
      body: JSON.stringify(l.sansJeton.map(s => ({ user_id: s.user_id }))),
    })
    const tokenDe = new Map(crees.map(c => [c.user_id, c.unsubscribe_token]))
    for (const s of l.sansJeton) if (tokenDe.has(s.user_id)) l.retenus.push({ ...s, token: tokenDe.get(s.user_id) })
    console.log(`\n${crees.length} jeton(s) de désinscription créé(s).`)
  }

  const file = l.retenus.slice(0, LIMITE)
  console.log(`\nEnvoi réel : ${file.length} destinataire(s), par lots de ${LOT}.\n`)
  let envoyes = 0
  const echecs = []

  for (let i = 0; i < file.length; i += LOT) {
    const lot = file.slice(i, i + LOT)
    // Réserver AVANT d'envoyer : la contrainte UNIQUE(user_id, campaign)
    // arbitre. Seules les lignes effectivement insérées sont servies.
    const reserves = await sb('/rest/v1/email_sends?on_conflict=user_id,campaign&select=user_id', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Prefer: 'resolution=ignore-duplicates,return=representation' },
      body: JSON.stringify(lot.map(d => ({ user_id: d.user_id, campaign: CAMPAGNE, reason: 'backfill', status: 'pending' }))),
    })
    const ok = new Set(reserves.map(r => r.user_id))

    for (const d of lot.filter(d => ok.has(d.user_id))) {
      const desinscription = lienDesinscription(d.token)
      let r
      try {
        r = await envoyer(d.email, rendre({ desinscription, adresse }), desinscription)
      } catch (e) {
        r = { ok: false, erreur: e.message }
      }
      await sb(`/rest/v1/email_sends?user_id=eq.${d.user_id}&campaign=eq.${CAMPAGNE}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(r.ok
          ? { status: 'sent', provider_id: r.id, sent_at: new Date().toISOString(), error: null }
          : { status: 'failed', error: r.erreur.slice(0, 500) }),
      })
      if (r.ok) envoyes++
      else echecs.push(`${d.email} : ${r.erreur}`)
      await dormir(600) // Resend : 2 requêtes par seconde par défaut.
    }
    console.log(`  lot ${i / LOT + 1} : ${Math.min(i + LOT, file.length)}/${file.length} traités`)
    if (i + LOT < file.length) await dormir(PAUSE_LOT_MS)
  }

  console.log(`\nEnvoyés : ${envoyes}. Échecs : ${echecs.length}.`)
  for (const e of echecs) console.log(`   ${e}`)
  // Pas de relance automatique : un échec reste « failed » au journal et
  // n'est jamais repris par une nouvelle exécution.
}

if (PRINCIPAL) {
  if (!MODE || [has('--envoi-reel'), has('--test'), has('--dry-run')].filter(Boolean).length > 1) {
    console.error('Choisir un seul mode : --dry-run, --test ou --envoi-reel')
    process.exit(2)
  }
  // Toujours la clé service : même --test lit l'adresse postale en base.
  if (!SB_KEY) { console.error('SUPABASE_SERVICE_ROLE_KEY manquante'); process.exit(2) }
  try { verifierCoherence() } catch (e) { console.error(e.message); process.exit(1) }
  const run = { dry: dryRun, test, reel: envoiReel }[MODE]
  run().catch(e => { console.error(e.message); process.exit(1) })
}
