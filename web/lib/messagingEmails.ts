// Mise en forme des e-mails de la messagerie. Textes : design/i18n/site/
// (section messages.email), dans la langue du destinataire.
//
// Règles :
//   · aucun e-mail ne porte l'adresse de l'autre partie, seulement son pseudo ;
//   · aucun e-mail ne recopie le TEXTE d'un message : il resterait dans la
//     boîte du destinataire et dans l'historique d'envoi, hors de Tiroir.
//     L'e-mail dit qui a écrit, à propos de quoi, et donne le lien ;
//   · tout ce qui vient d'un utilisateur est échappé.
import type { Copy } from '../locales'
import type { RenderedEmail } from './ululeEmails'

type EmailCopy = Copy['messages']['email']

export const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const fill = (text: string, vars: Record<string, string>) =>
  text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? vars[k] : m))

/** Un nom ou un titre dans un objet d'e-mail : une seule ligne. */
const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ').trim()

/**
 * Couleurs de la marque, recopiées de design/tokens.json (un e-mail ne lit
 * pas de variables CSS). Le test messaging.test.ts casse si elles s'en écartent.
 */
export const EMAIL_COLORS = { orange: '#F26900', 'beige-2': '#FFF8EF', ink: '#121212', muted: '#5b5b5b', white: '#FFFFFF' } as const
const C = EMAIL_COLORS

export function layout(lang: string, blocks: string[]): string {
  return `<!doctype html><html lang="${esc(lang)}"><body style="margin:0;padding:24px;background:${C['beige-2']};font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5;color:${C.ink}">`
    + `<div style="max-width:520px;margin:0 auto;background:${C.white};border-radius:14px;padding:24px">${blocks.join('')}</div></body></html>`
}
export const para = (html: string, style = '') => `<p style="margin:0 0 16px;${style}">${html}</p>`
export const button = (url: string, label: string) =>
  `<p style="margin:0 0 16px"><a href="${esc(url)}" style="display:inline-block;padding:12px 20px;border-radius:10px;background:${C.orange};color:${C.white};font-weight:700;text-decoration:none">${esc(label)}</a></p>`
export const small = (html: string) => para(html, `font-size:13px;color:${C.muted}`)

const fallback = (t: EmailCopy, link: string) => small(`${esc(t.linkFallback)}<br><a href="${esc(link)}">${esc(link)}</a>`)

/** À l'invité : « confirme ton adresse pour que ton message parte ». Sans le texte du message. */
export function renderVerify(t: EmailCopy, lang: string, v: { name: string; seller: string; title: string; link: string }): RenderedEmail {
  const vars = { name: v.name, seller: v.seller, title: v.title }
  const html = { name: esc(v.name), seller: esc(v.seller), title: esc(v.title) }
  return {
    subject: oneLine(fill(t.verifySubject, vars)),
    html: layout(lang, [
      para(fill(esc(t.greeting), html)),
      para(fill(esc(t.verifyBody), html)),
      button(v.link, t.verifyButton),
      fallback(t, v.link),
      small(esc(t.personalLink)),
      small(esc(t.verifyIgnore)),
    ]),
    text: [fill(t.greeting, vars), '', fill(t.verifyBody, vars), '', v.link, '', t.personalLink, t.verifyIgnore].join('\n'),
  }
}

/**
 * Au destinataire d'un message : qui écrit, à propos de quoi, et le lien
 * vers le fil. Jamais le texte. `personal` : le lien porte la place d'un
 * invité, il ne doit pas circuler.
 */
export function renderNewMessage(
  t: EmailCopy, lang: string, v: { from: string; title: string; link: string; personal: boolean },
): RenderedEmail {
  const vars = { name: v.from, title: v.title }
  const html = { name: esc(v.from), title: esc(v.title) }
  return {
    subject: oneLine(fill(t.newSubject, vars)),
    html: layout(lang, [
      para(fill(esc(t.newBody), html)),
      button(v.link, t.replyButton),
      fallback(t, v.link),
      small(esc(t.notCopied)),
      ...(v.personal ? [small(esc(t.personalLink))] : []),
      small(esc(t.footer)),
    ]),
    text: [
      fill(t.newBody, vars), '', `${t.replyButton} : ${v.link}`, '', t.notCopied,
      ...(v.personal ? [t.personalLink] : []), '', '--', t.footer,
    ].join('\n'),
  }
}

/** À l'invité qui a bloqué ses anciens liens : le nouveau. */
export function renderNewLink(t: EmailCopy, lang: string, v: { name: string; other: string; title: string; link: string }): RenderedEmail {
  const vars = { name: v.other, title: v.title }
  const html = { name: esc(v.other), title: esc(v.title) }
  return {
    subject: oneLine(fill(t.newLinkSubject, vars)),
    html: layout(lang, [
      para(fill(esc(t.greeting), { name: esc(v.name) })),
      para(fill(esc(t.newLinkBody), html)),
      button(v.link, t.newLinkButton),
      fallback(t, v.link),
      small(esc(t.personalLink)),
    ]),
    text: [fill(t.greeting, { name: v.name }), '', fill(t.newLinkBody, vars), '', v.link, '', t.personalLink].join('\n'),
  }
}

// ── Offres (fiche de vente d'un objet partagé) ─────────────────────
// Le montant est dans l'e-mail : c'est l'objet même de la notification,
// pas le texte d'un message. Le mot libre de l'acheteur, lui, n'y est pas.

/** À l'invité : « confirme ton adresse pour que ton offre parte ». Sert aussi de copie de son offre. */
export function renderVerifyOffer(
  t: EmailCopy, lang: string, v: { name: string; seller: string; title: string; amount: string; link: string },
): RenderedEmail {
  const vars = { name: v.name, seller: v.seller, title: v.title, amount: v.amount }
  const html = { name: esc(v.name), seller: esc(v.seller), title: esc(v.title), amount: esc(v.amount) }
  return {
    subject: oneLine(fill(t.verifyOfferSubject, vars)),
    html: layout(lang, [
      para(fill(esc(t.greeting), html)),
      para(fill(esc(t.verifyOfferBody), html)),
      button(v.link, t.verifyOfferButton),
      fallback(t, v.link),
      small(esc(t.handInPerson)),
      small(esc(t.personalLink)),
      small(esc(t.verifyIgnore)),
    ]),
    text: [
      fill(t.greeting, vars), '', fill(t.verifyOfferBody, vars), '', v.link, '', t.handInPerson, t.personalLink, t.verifyIgnore,
    ].join('\n'),
  }
}

/** Au vendeur : qui propose combien, pour quoi, et le lien vers la conversation. */
export function renderNewOffer(
  t: EmailCopy, lang: string, v: { from: string; title: string; amount: string; link: string; personal: boolean },
): RenderedEmail {
  const vars = { name: v.from, title: v.title, amount: v.amount }
  const html = { name: esc(v.from), title: esc(v.title), amount: esc(v.amount) }
  return {
    subject: oneLine(fill(t.offerSubject, vars)),
    html: layout(lang, [
      para(fill(esc(t.offerBody), html)),
      button(v.link, t.offerButton),
      fallback(t, v.link),
      small(esc(t.handInPerson)),
      ...(v.personal ? [small(esc(t.personalLink))] : []),
      small(esc(t.footer)),
    ]),
    text: [
      fill(t.offerBody, vars), '', `${t.offerButton} : ${v.link}`, '', t.handInPerson,
      ...(v.personal ? [t.personalLink] : []), '', '--', t.footer,
    ].join('\n'),
  }
}

/** À l'acheteur connecté : la copie de son offre. */
export function renderOfferCopy(
  t: EmailCopy, lang: string, v: { seller: string; title: string; amount: string; link: string },
): RenderedEmail {
  const vars = { name: v.seller, title: v.title, amount: v.amount }
  const html = { name: esc(v.seller), title: esc(v.title), amount: esc(v.amount) }
  return {
    subject: oneLine(fill(t.offerCopySubject, vars)),
    html: layout(lang, [
      para(fill(esc(t.offerCopyBody), html)),
      button(v.link, t.offerCopyButton),
      fallback(t, v.link),
      small(esc(t.handInPerson)),
      small(esc(t.footer)),
    ]),
    text: [fill(t.offerCopyBody, vars), '', `${t.offerCopyButton} : ${v.link}`, '', t.handInPerson, '', '--', t.footer].join('\n'),
  }
}

export type OfferAnswerKind = 'accepted' | 'declined' | 'countered' | 'released'

/** À l'autre partie : offre acceptée, refusée, ou contre-proposition. Le montant, jamais le texte des messages. */
export function renderOfferAnswer(
  t: EmailCopy, lang: string, v: { kind: OfferAnswerKind; from: string; title: string; amount: string; link: string; personal: boolean },
): RenderedEmail {
  const [subject, body] = v.kind === 'accepted'
    ? [t.acceptedSubject, t.acceptedBody]
    : v.kind === 'declined' ? [t.declinedSubject, t.declinedBody]
      : v.kind === 'released' ? [t.releasedSubject, t.releasedBody] : [t.counterSubject, t.counterBody]
  const vars = { name: v.from, title: v.title, amount: v.amount }
  const html = { name: esc(v.from), title: esc(v.title), amount: esc(v.amount) }
  return {
    subject: oneLine(fill(subject, vars)),
    html: layout(lang, [
      para(fill(esc(body), html)),
      button(v.link, t.offerButton),
      fallback(t, v.link),
      small(esc(t.handInPerson)),
      ...(v.personal ? [small(esc(t.personalLink))] : []),
      small(esc(t.footer)),
    ]),
    text: [
      fill(body, vars), '', `${t.offerButton} : ${v.link}`, '', t.handInPerson,
      ...(v.personal ? [t.personalLink] : []), '', '--', t.footer,
    ].join('\n'),
  }
}
