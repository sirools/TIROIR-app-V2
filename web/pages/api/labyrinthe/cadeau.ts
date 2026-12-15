import type { NextApiRequest, NextApiResponse } from 'next'
import { createServerSupabaseClient } from '@supabase/auth-helpers-nextjs'
import { LABYRINTHE_COOKIE, labyrintheCookieOk } from '../../../lib/labyrintheCle'
import { labyrintheOuvert } from '../../../lib/labyrintheFermeture'
import { cadeauPour, couponLabyrinthe } from '../../../lib/labyrintheCadeau'
import { stripeEnv } from '../../../lib/stripeConfig'
import { stripeClient } from '../../../lib/stripe/api'
import { subscribePath } from '../../../lib/subscribeFlow'
import { adminSupabase } from '../../../lib/supabase'

// POST /api/labyrinthe/cadeau : appelé par l'écran final du labyrinthe,
// quand le joueur a franchi la porte dorée. Renvoie le code personnel du
// compte connecté (un an de Premium offert, lib/labyrintheCadeau.ts) et le
// lien pour l'activer.
//
// 404 : pas de cookie du labyrinthe, ou labyrinthe refermé ;
// 401 AUTH : pas connecté (le code est rattaché à un compte) ;
// 503 CADEAU_FERME : Stripe ou le coupon (STRIPE_COUPON_LABYRINTHE) pas configurés.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  if (req.method !== 'POST' || !labyrintheCookieOk(req.cookies[LABYRINTHE_COOKIE]) || !labyrintheOuvert()) {
    return res.status(404).end()
  }
  const env = stripeEnv()
  const coupon = couponLabyrinthe()
  if (!env || !coupon) return res.status(503).json({ error: 'CADEAU_FERME' })

  const { data: { user } } = await createServerSupabaseClient({ req, res }).auth.getUser()
  if (!user) return res.status(401).json({ error: 'AUTH' })

  try {
    const { code } = await cadeauPour(adminSupabase(), stripeClient(env), env, coupon, { id: user.id, email: user.email })
    return res.status(200).json({ code, lien: subscribePath('premium', 'yearly', code) })
  } catch (e) {
    console.error('[labyrinthe/cadeau]', (e as Error).message)
    return res.status(503).json({ error: 'CADEAU_INDISPONIBLE' })
  }
}
