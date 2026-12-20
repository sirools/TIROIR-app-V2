// E-mails d'authentification de Supabase (confirmation d'inscription,
// mot de passe oublié) dans la langue du compte. Textes : design/i18n/email
// (clé « auth »), couleurs : design/tokens.json. Générés par
// design/generate.mjs dans supabase/templates/auth/, posés dans la
// configuration Auth du projet par scripts/auth-emails-apply.mjs.
//
// Supabase rend ces modèles avec les gabarits de Go : le modèle lit la
// langue enregistrée à l'inscription (user_metadata.locale, posée par
// l'app et par le site) et choisit son texte. Sans langue reconnue : le
// français, comme avant ces modèles.
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

/** Projet de prod : l'adresse de vérification est écrite dans le modèle. */
export const PROD_SUPABASE_URL = 'https://jsduaelevpwflvwhhhvx.supabase.co'
const SITE = 'https://tiroir.app'

export const AUTH_EMAIL_KINDS = ['confirmation', 'recovery']
/** Langues écrites, dans l'ordre des branches ; le français est la branche par défaut. */
export const AUTH_EMAIL_LANGS = ['en', 'es', 'de', 'pt-BR', 'pt-PT']
/** Langues d'e-mail sans texte d'authentification : elles lisent l'anglais. */
const READ_AS_ENGLISH = ['da']

const escapeHtml = s => s
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/ /g, '&nbsp;').replace(/’/g, '&rsquo;')

/** Préfixe du site pour une langue : /en, /es, /de ; le portugais lit l'anglais. */
const sitePrefix = lang => (lang === 'fr' ? '' : ['es', 'de'].includes(lang) ? `/${lang}` : '/en')

function loadTexts(root) {
  const texts = {}
  for (const lang of ['fr', ...AUTH_EMAIL_LANGS]) {
    const file = join(root, 'design/i18n/email', `${lang}.json`)
    const auth = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).auth : null
    if (!auth) throw new Error(`design/i18n/email/${lang}.json : clé « auth » manquante`)
    for (const kind of AUTH_EMAIL_KINDS) {
      for (const key of ['subject', 'title', 'text', 'button', 'footer', 'footerIgnore']) {
        if (typeof auth[kind]?.[key] !== 'string') throw new Error(`design/i18n/email/${lang}.json : auth.${kind}.${key} manquant`)
      }
    }
    if (typeof auth.fallback !== 'string') throw new Error(`design/i18n/email/${lang}.json : auth.fallback manquant`)
    texts[lang] = auth
  }
  return texts
}

function colors(root) {
  const c = JSON.parse(readFileSync(join(root, 'design/tokens.json'), 'utf8')).color
  return { beige: c.beige.value, orange: c.orange.value, ink: c.ink.value, muted: c.muted.value, white: c.white.value, tertiary: c['text-tertiary'].value }
}

/** Lien du bouton : vérification Supabase pour l'inscription, lien fourni par Supabase pour le mot de passe. */
function linkFor(kind, lang, supabaseUrl) {
  if (kind === 'recovery') return '{{ .ConfirmationURL }}'
  return `${supabaseUrl}/auth/v1/verify?token={{ .TokenHash }}&type=signup&redirect_to=${SITE}${sitePrefix(lang)}/email-confirme`
}

/** Corps d'un e-mail dans une langue (HTML, avec les variables de Supabase). */
export function authEmailBody(root, kind, lang, supabaseUrl = PROD_SUPABASE_URL) {
  const t = loadTexts(root)[lang]
  if (!t) throw new Error(`langue sans texte d'authentification : ${lang}`)
  const k = t[kind]
  const c = colors(root)
  const href = linkFor(kind, lang, supabaseUrl)
  return `<div style="background-color:${c.beige};padding:32px 16px;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;margin:0 auto;">
    <tr>
      <td style="background-color:${c.white};border-radius:16px;padding:40px 32px;text-align:center;">
        <img src="${SITE}/icons/app-icon-v2.png" width="48" height="48" alt="Tiroir" style="border-radius:12px;">
        <p style="font-size:18px;font-weight:bold;color:${c.ink};margin:8px 0 24px;">Tiroir</p>
        <h1 style="font-size:22px;color:${c.ink};margin:0 0 12px;">${escapeHtml(k.title)}</h1>
        <p style="font-size:15px;color:${c.muted};line-height:1.6;margin:0 0 28px;">${escapeHtml(k.text)}</p>
        <a href="${href}" style="display:inline-block;background-color:${c.orange};color:${c.white};font-weight:bold;font-size:15px;text-decoration:none;padding:14px 32px;border-radius:12px;">${escapeHtml(k.button)}</a>
        <p style="font-size:13px;color:${c.tertiary};line-height:1.6;margin:28px 0 0;">${escapeHtml(t.fallback)}<br>
          <a href="${href}" style="color:${c.orange};word-break:break-all;">${href}</a>
        </p>
      </td>
    </tr>
    <tr>
      <td style="text-align:center;padding:20px 8px;font-size:12px;color:${c.tertiary};line-height:1.6;">${escapeHtml(k.footer)}<br>${escapeHtml(k.footerIgnore)}</td>
    </tr>
  </table>
</div>`
}

/** Condition de Go qui reconnaît une langue (le danois lit l'anglais). */
function condition(lang) {
  const codes = lang === 'en' ? ['en', ...READ_AS_ENGLISH] : [lang]
  const tests = codes.map(code => `(eq $lang "${code}")`)
  return tests.length === 1 ? tests[0] : `or ${tests.join(' ')}`
}

/**
 * Choix de la langue. `printf "%v"` donne une chaîne même quand le compte
 * n'a pas de langue : `eq` ne compare jamais une valeur absente.
 */
function branches(render) {
  const head = '{{ $lang := printf "%v" .Data.locale }}'
  const parts = AUTH_EMAIL_LANGS.map((lang, i) => `{{ ${i === 0 ? 'if' : 'else if'} ${condition(lang)} }}${render(lang)}`)
  return `${head}${parts.join('')}{{ else }}${render('fr')}{{ end }}`
}

/** Modèle complet d'un e-mail, toutes langues comprises. */
export function authEmailTemplate(root, kind, supabaseUrl = PROD_SUPABASE_URL) {
  return branches(lang => `\n${authEmailBody(root, kind, lang, supabaseUrl)}\n`) + '\n'
}

/** Sujet d'un e-mail, toutes langues comprises (une seule ligne). */
export function authEmailSubject(root, kind) {
  const texts = loadTexts(root)
  return branches(lang => texts[lang][kind].subject)
}

/** Sujet dans une langue donnée, pour les aperçus et les tests. */
export function authEmailSubjectFor(root, kind, lang) {
  return loadTexts(root)[lang][kind].subject
}

/** Fichiers générés : un modèle par e-mail et les sujets. */
export function authEmailOutputs(root) {
  const header = '<!-- Généré par design/generate.mjs depuis design/i18n/email (clé « auth ») — ne pas modifier à la main. -->\n'
  const out = AUTH_EMAIL_KINDS.map(kind => [`supabase/templates/auth/${kind}.html`, header + authEmailTemplate(root, kind)])
  const subjects = Object.fromEntries(AUTH_EMAIL_KINDS.map(kind => [kind, authEmailSubject(root, kind)]))
  out.push(['supabase/templates/auth/subjects.json', JSON.stringify(subjects, null, 2) + '\n'])
  return out
}
