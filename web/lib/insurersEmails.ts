// E-mails du partage avec un assureur, envoyés à l'assuré : un rapport de
// sinistre a été créé, ou il a coupé l'accès. Textes :
// design/i18n/site/<langue>.json, section « assureursCompte.emails »
// (tutoiement). Même mise en page que les e-mails de la messagerie.
import type { SupabaseClient } from '@supabase/supabase-js'
import { ASSUREURS_COMPTE_COPY } from '../locales/assureursCompte'
import { fill, intlLocale } from '../locales'
import { accountLocale } from './accountLocale'
import { localePrefix, type Locale } from './localeRouting'
import { EMAIL_COLORS as C, esc } from './messagingEmails'
import { publicSite, sendEmail } from './ululeServer'
import type { ClaimRecord, Consent, Insurer } from './insurersApi'
import type { RenderedEmail } from './ululeEmails'

export const INSURERS_ACCOUNT_PATH = '/mon-compte/assureurs'

const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ').trim()

function render(lang: Locale, subject: string, lines: string[], cta: string, link: string, signature: string): RenderedEmail {
  const p = (html: string, style = '') => `<p style="margin:0 0 16px;${style}">${html}</p>`
  return {
    subject: oneLine(subject),
    html: `<!doctype html><html lang="${lang}"><body style="margin:0;padding:24px;background:${C['beige-2']};font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5;color:${C.ink}">`
      + `<div style="max-width:520px;margin:0 auto;background:${C.white};border-radius:14px;padding:24px">`
      + lines.map(l => p(esc(l))).join('')
      + `<p style="margin:0 0 16px"><a href="${esc(link)}" style="display:inline-block;padding:12px 20px;border-radius:10px;background:${C.orange};color:${C.white};font-weight:700;text-decoration:none">${esc(cta)}</a></p>`
      + p(esc(signature), `font-size:13px;color:${C.muted}`)
      + '</div></body></html>',
    text: [...lines, '', `${cta} : ${link}`, '', signature].join('\n'),
  }
}

export function renderClaimEmail(lang: Locale, v: { insurer: string; lossType: ClaimRecord['loss_type']; lossDate: string; count: number }): RenderedEmail {
  const t = ASSUREURS_COMPTE_COPY[lang]
  const date = new Date(`${v.lossDate}T12:00:00Z`).toLocaleDateString(intlLocale(lang), { timeZone: 'UTC' })
  const vars = { insurer: v.insurer, type: t.rapports.types[v.lossType], date, n: v.count }
  return render(
    lang,
    fill(t.emails.rapport.subject, vars),
    t.emails.rapport.lines.map(l => fill(l, vars)),
    t.emails.rapport.cta,
    `${publicSite()}${localePrefix(lang)}${INSURERS_ACCOUNT_PATH}`,
    t.emails.signature,
  )
}

export function renderRevokeEmail(lang: Locale, v: { insurer: string }): RenderedEmail {
  const t = ASSUREURS_COMPTE_COPY[lang]
  return render(
    lang,
    fill(t.emails.coupure.subject, v),
    t.emails.coupure.lines.map(l => fill(l, v)),
    t.emails.coupure.cta,
    `${publicSite()}${localePrefix(lang)}${INSURERS_ACCOUNT_PATH}`,
    t.emails.signature,
  )
}

/** Adresse et langue d'un compte (clé service). */
async function recipient(db: SupabaseClient, userId: string): Promise<{ email: string; lang: Locale } | null> {
  const { data } = await db.auth.admin.getUserById(userId)
  const user = data?.user
  // Comptes de démonstration (adresse en .invalid) : aucun envoi.
  if (!user?.email || user.email.endsWith('.invalid')) return null
  return { email: user.email, lang: accountLocale(user.user_metadata?.locale) ?? 'fr' }
}

export async function notifyClaimCreated(db: SupabaseClient, consent: Consent, insurer: Insurer, claim: ClaimRecord) {
  const to = await recipient(db, consent.user_id)
  if (!to) return
  const sent = await sendEmail({
    to: to.email,
    from: 'Tiroir <hello@tiroir.app>',
    email: renderClaimEmail(to.lang, { insurer: insurer.name, lossType: claim.loss_type, lossDate: claim.loss_date, count: claim.items.length }),
    idempotencyKey: `insurer-claim-${claim.id}`,
  })
  if (!sent.ok) console.error('[insurers] e-mail de rapport :', sent.error)
}

export async function notifyRevoked(db: SupabaseClient, userId: string, insurerName: string, consentId: string) {
  const to = await recipient(db, userId)
  if (!to) return
  const sent = await sendEmail({
    to: to.email,
    from: 'Tiroir <hello@tiroir.app>',
    email: renderRevokeEmail(to.lang, { insurer: insurerName }),
    idempotencyKey: `insurer-revoke-${consentId}`,
  })
  if (!sent.ok) console.error('[insurers] e-mail de coupure :', sent.error)
}
