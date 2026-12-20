import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import {
  AUTH_EMAIL_KINDS, AUTH_EMAIL_LANGS, PROD_SUPABASE_URL,
  authEmailBody, authEmailOutputs, authEmailSubject, authEmailSubjectFor, authEmailTemplate,
} from '../../design/authEmails.mjs'

const root = join(__dirname, '..', '..')
const text = (lang: string) => JSON.parse(readFileSync(join(root, 'design/i18n/email', `${lang}.json`), 'utf8')).auth

/** Imitation minimale du choix de langue fait par Supabase (gabarits de Go). */
function pick(template: string, locale: string | undefined): string {
  const lang = locale ?? '<nil>'
  const re = /\{\{ (?:if|else if) (?:or )?((?:\(eq \$lang "[^"]+"\) ?)+) \}\}([\s\S]*?)(?=\{\{ (?:else if|else) )/g
  for (const m of template.matchAll(re)) {
    const codes = [...m[1].matchAll(/"([^"]+)"/g)].map(x => x[1])
    if (codes.includes(lang)) return m[2]
  }
  return template.slice(template.indexOf('{{ else }}') + 10, template.lastIndexOf('{{ end }}'))
}

describe('e-mails d’authentification dans la langue du compte', () => {
  test('les fichiers générés sont à jour', () => {
    for (const [rel, content] of authEmailOutputs(root)) {
      expect(readFileSync(join(root, rel), 'utf8'), rel).toBe(content)
    }
  })

  test('un compte anglais reçoit l’anglais, et le bouton mène à la page anglaise', () => {
    const tpl = authEmailTemplate(root, 'confirmation')
    const en = pick(tpl, 'en')
    expect(en).toContain(text('en').confirmation.button)
    expect(en).toContain('redirect_to=https://tiroir.app/en/email-confirme')
    expect(pick(authEmailSubject(root, 'confirmation'), 'en')).toBe(text('en').confirmation.subject)
  })

  test('sans langue ou en français : le français, avec la page sans préfixe', () => {
    const tpl = authEmailTemplate(root, 'confirmation')
    for (const locale of [undefined, 'fr', 'it']) {
      const body = pick(tpl, locale)
      expect(body).toContain('Confirmer mon adresse')
      expect(body).toContain('redirect_to=https://tiroir.app/email-confirme')
    }
  })

  test('chaque langue a son texte ; le portugais et le danois mènent à la page anglaise', () => {
    for (const kind of AUTH_EMAIL_KINDS) {
      const tpl = authEmailTemplate(root, kind)
      for (const lang of AUTH_EMAIL_LANGS) {
        expect(pick(tpl, lang), `${kind} ${lang}`).toContain(text(lang)[kind].title.replace(/’/g, '&rsquo;').replace(/ /g, '&nbsp;'))
        expect(authEmailSubjectFor(root, kind, lang)).toBe(text(lang)[kind].subject)
      }
      expect(pick(tpl, 'da')).toBe(pick(tpl, 'en'))
    }
    expect(pick(authEmailTemplate(root, 'confirmation'), 'pt-BR')).toContain('/en/email-confirme')
    expect(pick(authEmailTemplate(root, 'confirmation'), 'de')).toContain('/de/email-confirme')
  })

  test('le français reprend mot pour mot les textes d’avant', () => {
    const fr = authEmailBody(root, 'confirmation', 'fr')
    expect(fr).toContain('Bienvenue sur Tiroir 👋')
    expect(fr).toContain('Il ne reste qu&rsquo;une étape&nbsp;: confirme ton adresse email')
    expect(authEmailBody(root, 'recovery', 'fr')).toContain('Mot de passe oublié&nbsp;?')
  })

  test('liens : vérification du projet visé pour l’inscription, lien de Supabase pour le mot de passe', () => {
    expect(authEmailTemplate(root, 'confirmation')).toContain(`${PROD_SUPABASE_URL}/auth/v1/verify?token={{ .TokenHash }}&type=signup`)
    expect(authEmailTemplate(root, 'confirmation', 'https://qjcwunmfhgkflebguoxo.supabase.co')).not.toContain(PROD_SUPABASE_URL)
    expect(authEmailTemplate(root, 'recovery')).toContain('href="{{ .ConfirmationURL }}"')
  })

  test('gabarit bien formé : un if, un end, la langue lue sans jamais comparer une valeur absente', () => {
    for (const kind of AUTH_EMAIL_KINDS) {
      for (const tpl of [authEmailTemplate(root, kind), authEmailSubject(root, kind)]) {
        expect(tpl.startsWith('{{ $lang := printf "%v" .Data.locale }}')).toBe(true)
        expect(tpl.match(/\{\{ if /g)).toHaveLength(1)
        expect(tpl.match(/\{\{ end \}\}/g)).toHaveLength(1)
        expect(tpl.match(/\{\{ else if /g)).toHaveLength(AUTH_EMAIL_LANGS.length - 1)
        expect(tpl.split('{{').length).toBe(tpl.split('}}').length)
      }
      expect(authEmailSubject(root, kind)).not.toContain('\n')
    }
  })
})
