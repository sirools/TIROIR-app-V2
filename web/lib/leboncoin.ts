// Passerelle vers Leboncoin. Leboncoin n'offre pas d'API publique de dépôt
// d'annonce : la seule voie autorisée aujourd'hui est manuelle — Tiroir
// prépare le texte et les photos, le membre ouvre la page de dépôt et
// colle. Interdits : scraping, automatisation de navigateur, appels à une
// API non officielle.
//
// L'interface permet de brancher un jour une intégration officielle
// (partenariat, API publiée) sans toucher aux écrans : seule
// l'implémentation renvoyée par leboncoinBridge() changera.
export interface LeboncoinBridge {
  /** 'manual' : le membre dépose lui-même ; 'api' : publication par Tiroir. */
  readonly kind: 'manual' | 'api'
  /** Page où déposer l'annonce (ouverte dans un nouvel onglet). */
  depositUrl(): string
}

export const LEBONCOIN_DEPOSIT_URL = 'https://www.leboncoin.fr/deposer-une-annonce'

export class ManualLeboncoinBridge implements LeboncoinBridge {
  readonly kind = 'manual' as const
  depositUrl(): string {
    return LEBONCOIN_DEPOSIT_URL
  }
}

export function leboncoinBridge(): LeboncoinBridge {
  return new ManualLeboncoinBridge()
}
