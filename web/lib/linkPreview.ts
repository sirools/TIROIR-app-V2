// Aperçu d'un lien collé dans Facebook, WhatsApp, Messenger… : balises
// Open Graph des pages de vente (fiche de vente d'un partage, enchère).
//
// Les pages restent en noindex pour les moteurs de recherche ; les robots
// d'aperçu (facebookexternalhit…) ne lisent pas cette consigne et doivent
// pouvoir lire la page sans mot de passe ni redirection. Un partage ou une
// vente protégés par un mot de passe ne livrent ni photo ni prix.
//
// Module sans dépendance serveur : lu aussi par le middleware (Edge).

/** Robots qui fabriquent l'aperçu d'un lien collé (pas des moteurs de recherche). */
const PREVIEW_BOTS = /facebookexternalhit|facebookcatalog|Facebot|meta-externalagent|Twitterbot|WhatsApp|LinkedInBot|Slackbot|TelegramBot|Discordbot|SkypeUriPreview|Pinterest|redditbot|Applebot|iMessage/i

export function isLinkPreviewBot(userAgent: string | null | undefined): boolean {
  return !!userAgent && PREVIEW_BOTS.test(userAgent)
}

/** Ce qu'une page de vente donne aux robots d'aperçu. Pas d'image : lien protégé. */
export type LinkPreview = { url: string; image: string | null; description: string | null }

/** Taille recommandée par Facebook pour summary_large_image / og:image. */
export const OG_IMAGE = { width: 1200, height: 630 } as const

/** Adresse publique de l'image d'aperçu d'une fiche de vente (stable : pas d'URL signée qui expire). */
export const saleImagePath = (shareToken: string, objectId: string) =>
  `/api/og/vente?s=${encodeURIComponent(shareToken)}&o=${encodeURIComponent(objectId)}`

/** Adresse publique de l'image d'aperçu d'une enchère. */
export const auctionImagePath = (auctionToken: string) => `/api/og/vente?a=${encodeURIComponent(auctionToken)}`

/** Une description d'aperçu : une ligne, sans espaces doublés, 300 caractères au plus (Facebook coupe vers 300). */
export function oneLineDescription(text: string, max = 300): string {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line
}

/** Adresse du site vue par le robot : https, sauf en local. */
export function siteOrigin(host: string | undefined): string {
  const h = host || 'www.tiroir.app'
  return `${/^(localhost|127\.|\[::1\]|10\.|192\.168\.)/.test(h) ? 'http' : 'https'}://${h}`
}
