// Tiroir Market — assemblage des dépendances du moteur (serveur seulement).
import type { SupabaseClient } from '@supabase/supabase-js'
import { stripeClient } from '../stripe/api'
import type { MarketConfig, MarketStripeEnv } from './config'
import type { EngineDeps } from './engine'
import { supabaseMarketStore } from './store'

export function engineDeps(admin: SupabaseClient, env: MarketStripeEnv, cfg: MarketConfig): EngineDeps {
  return { store: supabaseMarketStore(admin), stripe: stripeClient(env), cfg, taxRateId: env.taxRateId }
}
