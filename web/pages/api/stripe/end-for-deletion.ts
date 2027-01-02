// Arrête les abonnements du site d'un compte en cours de suppression.
// Appelé par la fonction Supabase delete-account avec le jeton de
// l'utilisateur (Authorization: Bearer …) : on n'agit que sur SON compte,
// jamais sur un identifiant reçu. Logique : lib/stripe/accountDeletion.ts.
//
// POST → 200 { ended: n } ; 401 jeton absent ou invalide ;
//        502 / 503 : arrêt non confirmé, le compte ne doit pas être supprimé.
import type { NextApiRequest, NextApiResponse } from 'next'
import { DELETION_COLUMNS, endForDeletion, type DeletionAccount } from '../../../lib/stripe/accountDeletion'
import { stripeClient } from '../../../lib/stripe/api'
import { stripeEnv } from '../../../lib/stripeConfig'
import { adminSupabase } from '../../../lib/supabase'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'POST') return res.status(405).json({ error: 'METHOD' })
  const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1]
  if (!token) return res.status(401).json({ error: 'AUTH' })

  const db = adminSupabase()
  const { data: { user } } = await db.auth.getUser(token)
  if (!user) return res.status(401).json({ error: 'AUTH' })

  const { data, error } = await db.from('profiles').select(DELETION_COLUMNS).eq('id', user.id).maybeSingle()
  if (error) return res.status(503).json({ error: 'NOT_READY' })
  const account = data as unknown as Omit<DeletionAccount, 'userId'> | null
  if (!account?.stripe_customer_id) return res.status(200).json({ ended: 0 })

  const env = stripeEnv()
  if (!env) return res.status(503).json({ error: 'STRIPE' })
  try {
    const ended = await endForDeletion({ ...account, userId: user.id }, { stripe: stripeClient(env), livemode: env.mode === 'live' })
    if (ended.length) console.log(`[stripe/end-for-deletion] ${ended.join(', ')} arrêté(s), compte ${user.id} supprimé`)
    return res.status(200).json({ ended: ended.length })
  } catch (e) {
    console.error('[stripe/end-for-deletion]', (e as Error).message)
    return res.status(502).json({ error: 'STRIPE' })
  }
}
