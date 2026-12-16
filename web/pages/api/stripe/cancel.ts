// « Résilier mon abonnement », depuis « Mon abonnement » (/abonnement) :
// programme la fin de l'abonnement du site à la fin de la période déjà
// payée, ou annule cette résiliation (« reprendre »). Règles et
// vérifications : lib/stripe/cancel.ts. Rien n'est jamais coupé sur le
// moment ; la page demande confirmation avant d'appeler.
//
// POST { action: 'cancel' | 'resume' } → { cancelAtPeriodEnd, periodEnd, status }
//   409 NOT_WEB : palier gratuit, venu de l'app (→ store) ou d'une facture ;
//   409 NO_SUBSCRIPTION : pas d'abonnement du site en cours.
import type { NextApiRequest, NextApiResponse } from 'next'
import { createServerSupabaseClient } from '@supabase/auth-helpers-nextjs'
import { stripeEnv } from '../../../lib/stripeConfig'
import { stripeClient } from '../../../lib/stripe/api'
import { CANCEL_COLUMNS, CancelError, setCancellation, type CancelAccount } from '../../../lib/stripe/cancel'
import { supabaseSubscriberStore } from '../../../lib/stripe/subscriptions'
import { adminSupabase } from '../../../lib/supabase'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'POST') return res.status(405).json({ error: 'METHOD' })
  const action = req.body?.action
  if (action !== 'cancel' && action !== 'resume') return res.status(400).json({ error: 'ACTION' })

  const env = stripeEnv()
  if (!env) return res.status(503).json({ error: 'PAYMENT_CLOSED' })

  // getUser() : jeton validé par Supabase. Le compte visé est toujours
  // celui de la session, jamais un identifiant reçu dans la requête.
  const { data: { user } } = await createServerSupabaseClient({ req, res }).auth.getUser()
  if (!user) return res.status(401).json({ error: 'AUTH' })

  const db = adminSupabase()
  const { data: profile, error } = await db.from('profiles').select(CANCEL_COLUMNS).eq('id', user.id).maybeSingle()
  if (error || !profile) return res.status(503).json({ error: 'NOT_READY' })

  try {
    const result = await setCancellation(
      { ...(profile as unknown as Omit<CancelAccount, 'userId'>), userId: user.id },
      action === 'cancel',
      { stripe: stripeClient(env), subscribers: supabaseSubscriberStore(db), livemode: env.mode === 'live' },
    )
    return res.status(200).json(result)
  } catch (e) {
    if (e instanceof CancelError) return res.status(409).json({ error: e.code === 'MISMATCH' ? 'NO_SUBSCRIPTION' : e.code })
    console.error('[stripe/cancel]', (e as Error).message)
    return res.status(502).json({ error: 'STRIPE' })
  }
}
