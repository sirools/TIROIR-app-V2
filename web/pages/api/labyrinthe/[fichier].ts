import { readFile } from 'fs/promises'
import { join } from 'path'
import type { NextApiRequest, NextApiResponse } from 'next'
import { LABYRINTHE_COOKIE, labyrintheCookieOk } from '../../../lib/labyrintheCle'
import { labyrintheOuvert } from '../../../lib/labyrintheFermeture'

// Fichiers du labyrinthe Torix 360° (panoramas, textures, styles) : hors de
// public/, servis seulement au navigateur qui a ouvert tiroir.app/labyrinthe
// avec la bonne clé (cookie posé par la page), tant que le labyrinthe est
// ouvert (lib/labyrintheFermeture.ts). Sinon : introuvable.
const DOSSIER = join(process.cwd(), 'labyrinthe')
const TYPES: Record<string, string> = { webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', css: 'text/css; charset=utf-8' }
const NOM = /^[a-zA-Z0-9-]+\.(webp|png|jpg|css)$/

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const nom = typeof req.query.fichier === 'string' ? req.query.fichier : ''
  if (req.method !== 'GET' || !NOM.test(nom) || !labyrintheCookieOk(req.cookies[LABYRINTHE_COOKIE]) || !labyrintheOuvert()) {
    return res.status(404).end()
  }
  const chemin = nom === 'main.css' ? join(DOSSIER, 'jeu', 'main.css') : join(DOSSIER, 'fichiers', nom)
  try {
    const data = await readFile(chemin)
    res.setHeader('Content-Type', TYPES[nom.split('.').pop() as string])
    res.setHeader('Cache-Control', 'private, max-age=86400')
    res.setHeader('X-Robots-Tag', 'noindex, nofollow')
    return res.status(200).send(data)
  } catch {
    return res.status(404).end()
  }
}

// Les panoramas dépassent la limite par défaut des réponses d'API.
export const config = { api: { responseLimit: '4mb' } }
