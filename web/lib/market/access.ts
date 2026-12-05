// Tiroir Market — le drapeau `market_enabled`.
//
// Ouvert à un compte seulement si les TROIS conditions tiennent :
//   1. MARKET_ENABLED=1 dans l'environnement du serveur ;
//   2. clés Stripe du Market valides (marketStripeEnv) ;
//   3. le compte est dans la table market_access.
// Sinon, chaque page du Market répond 404 (même par URL directe) et
// chaque route API 404, comme les pages admin : rien ne dit que le Market
// existe. Toute page ou route du Market passe par requireMarketPage /
// requireMarketApi (vérifié par web/__tests__/marketAccess.test.ts).
//
// Le webhook Stripe et le cron n'en dépendent pas : une vente commencée
// doit pouvoir se finir même si le drapeau est éteint entre-temps.
import type { GetServerSidePropsContext, NextApiRequest, NextApiResponse } from 'next'
import type { SupabaseClient, User } from '@supabase/supabase-js'
import { createServerSupabaseClient } from '@supabase/auth-helpers-nextjs'
import { adminSupabase, serverSupabase } from '../supabase'
import { marketConfig, marketStripeEnv, marketSwitchOn, type MarketConfig, type MarketStripeEnv } from './config'

export type MarketContext = { user: User; admin: SupabaseClient; env: MarketStripeEnv; cfg: MarketConfig }

/** Vrai si ce compte voit le Market. */
export async function marketAllowed(admin: SupabaseClient, userId: string | null | undefined): Promise<boolean> {
  if (!userId || !marketSwitchOn() || !marketStripeEnv()) return false
  const { data, error } = await admin.from('market_access').select('user_id').eq('user_id', userId).maybeSingle()
  return !error && !!data
}

/** En tête de getServerSideProps de chaque page du Market. */
export async function requireMarketPage(ctx: GetServerSidePropsContext): Promise<{ ok: true; m: MarketContext } | { ok: false; result: { notFound: true } }> {
  ctx.res.setHeader('Cache-Control', 'private, no-store')
  ctx.res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  const env = marketStripeEnv()
  if (!marketSwitchOn() || !env) return { ok: false, result: { notFound: true } }
  const { data: { user } } = await serverSupabase(ctx).auth.getUser()
  const admin = adminSupabase()
  if (!user || !(await marketAllowed(admin, user.id))) return { ok: false, result: { notFound: true } }
  return { ok: true, m: { user, admin, env, cfg: marketConfig() } }
}

/** Même garde pour une route API. Renvoie null si la réponse (404) est déjà envoyée. */
export async function requireMarketApi(req: NextApiRequest, res: NextApiResponse): Promise<MarketContext | null> {
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  const env = marketStripeEnv()
  if (marketSwitchOn() && env) {
    const { data: { user } } = await createServerSupabaseClient({ req, res }).auth.getUser()
    const admin = adminSupabase()
    if (user && await marketAllowed(admin, user.id)) return { user, admin, env, cfg: marketConfig() }
  }
  res.status(404).json({ error: 'NOT_FOUND' })
  return null
}
