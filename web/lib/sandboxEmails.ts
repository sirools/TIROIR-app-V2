// Gabarits d'e-mails du bac à sable : les VRAIS gabarits du site
// (messagerie, salle des ventes, campagne), remplis avec des données
// inventées. Ce que l'étudiant lit est exactement ce qu'un membre recevrait.
import { COPIES } from '../locales'
import { renderNewMessage } from './messagingEmails'
import { renderAuctionEmail } from './auctionEmails'
import { renderThanks, type RenderedEmail } from './ululeEmails'

export type SandboxEmailTemplate = { key: string; label: string; when: string; render: (site: string) => RenderedEmail }

const fr = COPIES.fr
const fiche = (site: string) => `${site.replace(/\/+$/, '')}/s/exemple-atelier`

export const SANDBOX_EMAIL_TEMPLATES: SandboxEmailTemplate[] = [
  {
    key: 'nouveau-message',
    label: 'Nouveau message',
    when: 'Un membre écrit au vendeur d’un objet.',
    render: site => renderNewMessage(fr.messages.email, 'fr', { from: 'Camille', title: 'Lampe de bureau en laiton', link: `${site}/messages`, personal: false }),
  },
  {
    key: 'enchere-depassee',
    label: 'Enchère dépassée',
    when: 'Quelqu’un a enchéri plus haut que toi.',
    render: site => renderAuctionEmail(fr.auctions, 'fr', 'outbid', { title: 'Fauteuil années 60', amount: '85 €', link: fiche(site) }),
  },
  {
    key: 'enchere-gagnee',
    label: 'Enchère gagnée',
    when: 'La vente est finie, tu l’emportes.',
    render: site => renderAuctionEmail(fr.auctions, 'fr', 'won', { title: 'Fauteuil années 60', amount: '110 €', link: `${site}/messages`, seller: 'Camille' }),
  },
  {
    key: 'merci-campagne',
    label: 'Merci (campagne)',
    when: 'Après une contribution à la campagne de financement.',
    render: () => renderThanks({ prenom: 'Camille' }),
  },
]

export function sandboxTemplate(key: unknown): SandboxEmailTemplate | null {
  return SANDBOX_EMAIL_TEMPLATES.find(t => t.key === key) ?? null
}
