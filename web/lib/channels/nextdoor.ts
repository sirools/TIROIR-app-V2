// Vendre ailleurs — « Partager sur Nextdoor », par le Share Plugin (ShareKit).
//
// Aucune clé, aucune validation : un lien ouvre le rédacteur de Nextdoor,
// pré-rempli ; le membre, connecté à Nextdoor, publie lui-même.
// Format relu le 15/12/2026 sur developer.nextdoor.com/reference/share-plugin :
//   https://nextdoor.com/sharekit/?source=<source>&body=<texte>
//   - source : obligatoire ; body : obligatoire, 3 500 caractères au plus
//     APRÈS encodage ; une adresse dans body devient un aperçu (la dernière).
//   - Pas de champ titre ni prix : le Share Plugin ne crée pas d'annonce
//     « For Sale & Free » (réservée à la Publish API, sur candidature).
//   - La France n'est pas citée par la doc (serveurs : US, CA, AU, nextdoor.co.uk) :
//     à essayer avec un compte nextdoor.fr avant d'ouvrir aux membres.

export const NEXTDOOR_SHAREKIT = 'https://nextdoor.com/sharekit/'
export const NEXTDOOR_SOURCE = 'tiroir'
export const NEXTDOOR_BODY_MAX = 3500

export type NextdoorShare = {
  title: string
  /** Prix déjà formaté (« 3 000 € »), ou null. */
  price: string | null
  description: string | null
  /** Adresse de l'annonce (eBay) ou de la fiche publique Tiroir : devient l'aperçu du post. */
  url: string | null
  /** Phrase d'appel, dans la langue du membre (« À vendre »). */
  forSaleLabel: string
}

const encodedLength = (s: string) => encodeURIComponent(s).length

/** Le texte du post : « À vendre : titre — prix », la description courte, puis le lien en dernier. */
export function nextdoorBody(share: NextdoorShare): string {
  const head = `${share.forSaleLabel} : ${share.title.trim()}${share.price ? ` — ${share.price}` : ''}`
  const tail = share.url ? `\n\n${share.url}` : ''
  let description = (share.description ?? '').replace(/\s+/g, ' ').trim()
  const fits = (d: string) => encodedLength(`${head}${d ? `\n\n${d}` : ''}${tail}`) <= NEXTDOOR_BODY_MAX
  if (!fits(description)) {
    // Description raccourcie mot à mot jusqu'à tenir dans la limite encodée.
    const words = description.split(' ')
    while (words.length && !fits(`${words.join(' ')}…`)) words.pop()
    description = words.length ? `${words.join(' ')}…` : ''
  }
  return `${head}${description ? `\n\n${description}` : ''}${tail}`
}

export function nextdoorShareUrl(share: NextdoorShare): string {
  const q = new URLSearchParams({ source: NEXTDOOR_SOURCE, body: nextdoorBody(share) })
  return `${NEXTDOOR_SHAREKIT}?${q.toString().replace(/\+/g, '%20')}`
}
