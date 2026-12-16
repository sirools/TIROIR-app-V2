import type { NextApiRequest, NextApiResponse } from 'next'
import { LABYRINTHE_COOKIE, labyrintheCookieOk } from '../../../lib/labyrintheCle'
import { JOUEUR_COOKIE, joueurDuJeton } from '../../../lib/labyrintheJoueur'
import { noterParcours } from '../../../lib/labyrintheParcours'

// POST { quoi: 'sortie' | 'abandon' } : le joueur (accès personnel) a trouvé
// la sortie du labyrinthe, ou l'a quitté par la porte de la cagnotte. Le
// joueur est lu dans son cookie signé, jamais dans la requête. Les
// contributeurs entrés avec la clé partagée ne sont pas suivis.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store')
  const quoi = req.body?.quoi
  if (req.method !== 'POST' || (quoi !== 'sortie' && quoi !== 'abandon') || !labyrintheCookieOk(req.cookies[LABYRINTHE_COOKIE])) {
    return res.status(404).end()
  }
  const joueur = joueurDuJeton(req.cookies[JOUEUR_COOKIE])
  if (joueur) await noterParcours(joueur.sujet, quoi)
  return res.status(204).end()
}
