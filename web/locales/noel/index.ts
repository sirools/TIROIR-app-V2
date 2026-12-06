// Textes de la page de remerciement de Noël (/merci-noel) : français
// seulement, quelle que soit la langue de la requête — les contributeurs
// de la cagnotte Ulule reçoivent le lien de Clément, en français.
import fr, { type NoelCopy } from './fr'

export function useNoelCopy(): { t: NoelCopy } {
  return { t: fr }
}

export type { NoelCopy }
