// E-mails de la salle des ventes (étape 4 du brief du 16/12/2026) :
// nouvelle enchère (au vendeur), enchère dépassée (à l'ancien premier),
// fin de vente (au gagnant, au vendeur ; ou « sans acheteur »).
// Textes : design/i18n/site/ (section auctions.email), dans la langue du
// destinataire. Mêmes règles que la messagerie : jamais l'adresse d'un autre
// participant, seulement son pseudo ; tout ce qui vient d'un utilisateur est
// échappé ; montants formatés par l'appelant.
import type { Copy } from '../locales'
import type { RenderedEmail } from './ululeEmails'
import { button, esc, layout, para, small } from './messagingEmails'

type AuctionCopy = Copy['auctions']
export type AuctionEmailKind = 'newBid' | 'outbid' | 'won' | 'sold' | 'unsold'

const fill = (text: string, vars: Record<string, string>) =>
  text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? vars[k] : m))
const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ').trim()

/** Valeurs d'un e-mail : déjà formatées (montants, date) dans la langue du destinataire. */
export type AuctionEmailVars = {
  title: string
  amount: string
  link: string
  name?: string
  seller?: string
  min?: string
  end?: string
  bids?: string
}

export function renderAuctionEmail(t: AuctionCopy, lang: string, kind: AuctionEmailKind, v: AuctionEmailVars): RenderedEmail {
  const e = t.email
  const [subject, body, label] = {
    newBid: [e.newBidSubject, e.newBidBody, e.viewButton],
    outbid: [e.outbidSubject, e.outbidBody, e.bidAgainButton],
    won: [e.wonSubject, e.wonBody, e.openThread],
    sold: [e.soldSubject, e.soldBody, e.openThread],
    unsold: [e.unsoldSubject, e.unsoldBody, e.viewButton],
  }[kind]
  const raw: Record<string, string> = {
    title: v.title, amount: v.amount, name: v.name ?? '', seller: v.seller ?? '', min: v.min ?? '', end: v.end ?? '', bids: v.bids ?? '',
  }
  const html = Object.fromEntries(Object.entries(raw).map(([k, s]) => [k, esc(s)]))
  const inPerson = kind === 'won' || kind === 'sold'
  return {
    subject: oneLine(fill(subject, raw)),
    html: layout(lang, [
      para(fill(esc(body), html)),
      button(v.link, label),
      small(`<a href="${esc(v.link)}">${esc(v.link)}</a>`),
      ...(inPerson ? [small(esc(t.handInPerson))] : []),
      small(esc(e.footer)),
    ]),
    text: [fill(body, raw), '', `${label} : ${v.link}`, ...(inPerson ? ['', t.handInPerson] : []), '', '--', e.footer].join('\n'),
  }
}
