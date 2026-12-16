import type { NextApiRequest, NextApiResponse } from 'next'
import { LABYRINTHE_COOKIE, labyrintheCookieOk } from '../../../../lib/labyrintheCle'
import { labyrintheOuvert } from '../../../../lib/labyrintheFermeture'
import { PISTE, SON_BUCKET, SON_DOSSIER } from '../../../../lib/labyrintheSon'
import { adminSupabase } from '../../../../lib/supabase'

// Une piste de la bande son du labyrinthe Torix 360° (© Clément Ougier).
// Seulement pour le navigateur qui a ouvert le labyrinthe avec la clé
// (cookie), tant qu'il est ouvert (lib/labyrintheFermeture.ts) ; sinon,
// introuvable. Le fichier, trop lourd pour passer par
// une fonction Vercel, est servi par Supabase Storage : une adresse signée
// de 10 minutes, par redirection (le lecteur audio la suit et y reprend la
// lecture par morceaux).
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const nom = typeof req.query.piste === 'string' ? req.query.piste : ''
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  if (req.method !== 'GET' || !PISTE.test(nom) || !labyrintheCookieOk(req.cookies[LABYRINTHE_COOKIE]) || !labyrintheOuvert()) {
    return res.status(404).end()
  }
  try {
    const { data, error } = await adminSupabase().storage.from(SON_BUCKET).createSignedUrl(`${SON_DOSSIER}/${nom}`, 600)
    if (error || !data?.signedUrl) return res.status(404).end()
    res.setHeader('Location', data.signedUrl)
    return res.status(302).end()
  } catch {
    return res.status(404).end()
  }
}
