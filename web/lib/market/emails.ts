// Tiroir Market — e-mails : mise en forme et envoi de la file
// market_notifications (une ligne par e-mail, clé unique : jamais deux
// fois le même). Textes : design/i18n/site/ (section market.email), dans
// la langue du destinataire.
//
// Règles (comme la messagerie) : aucune adresse e-mail ni postale de
// l'autre partie, aucun montant de l'autre partie ; le titre de la vente
// et un lien vers Tiroir.
import type { SupabaseClient } from '@supabase/supabase-js'
import { COPIES, fill } from '../../locales'
import type { Copy } from '../../locales/fr'
import { accountLocale } from '../accountLocale'
import { localePrefix, type Locale } from '../localeRouting'
import { esc, EMAIL_COLORS as C } from '../messagingEmails'
import type { RenderedEmail } from '../ululeEmails'
import { sendEmail } from '../ululeServer'
import type { MarketConfig } from './config'
import type { NotificationKind } from './engine'

export const MARKET_FROM = 'Tiroir Market <hello@tiroir.app>'
type MarketCopy = Copy['market']

export function renderMarketEmail(t: MarketCopy, lang: Locale, kind: NotificationKind, v: { title: string; link: string; hours: number; days: number; extra?: Record<string, string> }): RenderedEmail {
  const e = t.email[kind]
  const vars = { ...v.extra, title: v.title.replace(/[\r\n]+/g, ' ').trim(), hours: String(v.hours), days: String(v.days) }
  const subject = fill(e.subject, vars)
  const body = fill(e.body, vars)
  const p = (html: string, style = '') => `<p style="margin:0 0 16px;${style}">${html}</p>`
  const html = `<!doctype html><html lang="${esc(lang)}"><body style="margin:0;padding:24px;background:${C['beige-2']};font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5;color:${C.ink}">`
    + `<div style="max-width:520px;margin:0 auto;background:${C.white};border-radius:14px;padding:24px">`
    + p(esc(t.email.hello)) + p(esc(body))
    + `<p style="margin:0 0 16px"><a href="${esc(v.link)}" style="display:inline-block;padding:12px 20px;border-radius:10px;background:${C.orange};color:${C.white};font-weight:700;text-decoration:none">${esc(t.email.open)}</a></p>`
    + p(`<a href="${esc(v.link)}">${esc(v.link)}</a>`, `font-size:13px;color:${C.muted}`)
    + p(esc(t.email.footer), `font-size:13px;color:${C.muted}`)
    + `</div></body></html>`
  const text = `${t.email.hello}\n\n${body}\n\n${t.email.open} : ${v.link}\n\n${t.email.footer}`
  return { subject, html, text }
}

/** Lien de l'e-mail : la commande si elle existe, sinon l'annonce. Vente de Tiroir : /achats/<commande>. */
function linkFor(origin: string, locale: Locale, payload: Record<string, unknown>, sale: boolean): string {
  if (typeof payload.path === 'string' && payload.path.startsWith('/')) return `${origin}${localePrefix(locale)}${payload.path}`
  const base = `${origin}${localePrefix(locale)}/market`
  if (typeof payload.orderId === 'string') return sale ? `${origin}${localePrefix(locale)}/achats/${payload.orderId}` : `${base}/commandes/${payload.orderId}`
  if (typeof payload.listingId === 'string') return `${base}/${payload.listingId}`
  return base
}

async function titleFor(admin: SupabaseClient, payload: Record<string, unknown>): Promise<{ title: string; sale: boolean }> {
  let listingId = typeof payload.listingId === 'string' ? payload.listingId : null
  if (!listingId && typeof payload.orderId === 'string') {
    const { data } = await admin.from('market_orders').select('listing_id, source, title').eq('id', payload.orderId).maybeSingle()
    if (data && data.source !== 'market') return { title: (data.title as string | null) ?? 'Tiroir', sale: true }
    listingId = (data?.listing_id as string | undefined) ?? null
  }
  if (!listingId) return { title: 'Tiroir Market', sale: false }
  const { data } = await admin.from('market_listings').select('title').eq('id', listingId).maybeSingle()
  return { title: (data?.title as string | undefined) ?? 'Tiroir Market', sale: false }
}

/** Envoie les e-mails en attente (au plus `limit` par passage). */
export async function flushNotifications(admin: SupabaseClient, origin: string, cfg: MarketConfig, limit = 50): Promise<{ sent: number; failed: number }> {
  const { data: rows } = await admin.from('market_notifications')
    .select('id, user_id, kind, payload, attempts').is('sent_at', null).lt('attempts', 5).order('created_at').limit(limit)
  let sent = 0, failed = 0
  for (const row of (rows ?? []) as { id: number; user_id: string; kind: NotificationKind; payload: Record<string, unknown>; attempts: number }[]) {
    try {
      const { data } = await admin.auth.admin.getUserById(row.user_id)
      const email = data?.user?.email
      if (!email) throw new Error('adresse absente')
      const locale = accountLocale(data.user?.user_metadata?.locale) ?? 'fr'
      const t = COPIES[locale].market
      if (!t.email[row.kind]) throw new Error(`type inconnu ${row.kind}`)
      const about = await titleFor(admin, row.payload ?? {})
      const rendered = renderMarketEmail(t, locale, row.kind, {
        title: about.title, link: linkFor(origin, locale, row.payload ?? {}, about.sale),
        hours: cfg.paymentHours, days: cfg.shipDays,
        // Récapitulatif DAC7 : année, nombre de ventes, montants (déjà mis en forme).
        extra: Object.fromEntries(Object.entries(row.payload ?? {}).filter((e): e is [string, string] => typeof e[1] === 'string' && e[0] !== 'path')),
      })
      const result = await sendEmail({ to: email, from: MARKET_FROM, email: rendered, idempotencyKey: `market-notification-${row.id}` })
      if (!result.ok) throw new Error(result.error ?? 'envoi')
      await admin.from('market_notifications').update({ sent_at: new Date().toISOString(), attempts: row.attempts + 1, error: null }).eq('id', row.id)
      sent++
    } catch (e) {
      failed++
      await admin.from('market_notifications').update({ attempts: row.attempts + 1, error: (e as Error).message.slice(0, 300) }).eq('id', row.id)
    }
  }
  return { sent, failed }
}
