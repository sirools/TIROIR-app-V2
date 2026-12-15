// Client Stripe d'un compte Tiroir : celui déjà rattaché (même mode), sinon
// un nouveau. Partagé par l'abonnement (/api/stripe/subscription) et le
// cadeau du labyrinthe (lib/labyrintheCadeau.ts). Serveur seulement.
import { consumerInvoiceFooter, type StripeEnv } from '../stripeConfig'
import type { StripeCall } from './api'
import type { adminSupabase } from '../supabase'

export type Admin = ReturnType<typeof adminSupabase>

/** Client Stripe du compte : celui déjà rattaché (même mode), sinon un nouveau. */
export async function customerFor(db: Admin, stripe: StripeCall, env: StripeEnv, user: { id: string; email?: string }): Promise<string> {
  const { data: profile, error } = await db.from('profiles')
    .select('stripe_customer_id, stripe_livemode').eq('id', user.id).maybeSingle()
  if (error) throw new Error(`profiles : ${error.message}`)
  const livemode = env.mode === 'live'
  if (profile?.stripe_customer_id && profile.stripe_livemode === livemode) {
    // Mentions de l'EI tenues à jour (client créé avant la TVA, adresse changée…).
    await stripe('POST', `/v1/customers/${profile.stripe_customer_id}`, { invoice_settings: { footer: consumerInvoiceFooter() } })
      .catch(e => console.warn('[stripe/subscription] pied de facture', (e as Error).message))
    return profile.stripe_customer_id
  }

  const customer = await stripe<{ id: string }>('POST', '/v1/customers', {
    email: user.email,
    metadata: { user_id: user.id },
    // Mentions de l'EI sur toutes les factures du client (échéances comprises).
    invoice_settings: { footer: consumerInvoiceFooter() },
  }, { idempotencyKey: `tiroir-customer-${env.mode}-${user.id}` })
  // Deux onglets en même temps : la base garde le premier client posé.
  const { data: kept, error: setError } = await db.rpc('set_stripe_customer', {
    p_user_id: user.id, p_customer_id: customer.id, p_livemode: livemode,
  })
  if (setError) throw new Error(`set_stripe_customer : ${setError.message}`)
  return String(kept)
}
