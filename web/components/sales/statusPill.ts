// Couleur de la pastille d'état (styles/ui.css › .status-pill) : réussi,
// en attente, problème, terminé sans suite. Une seule table pour les
// commandes, les comptes de paiement, les offres et les enchères.
export type PillTone = 'ok' | 'wait' | 'bad' | 'off' | ''

const TONE: Record<string, PillTone> = {
  // Commandes
  en_attente_paiement: 'wait', paye: 'wait', expedie: 'wait', recu: 'ok', fonds_verses: 'ok',
  litige: 'bad', rembourse: 'off', expire: 'off',
  // Compte de paiement du vendeur
  none: 'wait', incomplete: 'wait', review: '', active: 'ok',
  // Offres et enchères
  open: 'ok', won: 'wait', handed: 'wait', cancelled: 'off', unsold: 'off', closed: 'off',
}

export const pillClass = (status: string) => `status-pill ${TONE[status] ?? ''}`.trim()
