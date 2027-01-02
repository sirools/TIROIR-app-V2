// Gestion des paliers d'abonnement depuis le tableau de bord.
//
// GET  ?plan=free|premium|pro&q=<recherche>&page=0
//        → page de comptes + total + compteurs par palier
// POST { user_id, action: 'set_plan', plan, ... } → bascule du palier
//        Baisser le palier d'un compte qui paie encore n'arrête jamais
//        l'accès sans arrêter le paiement (lib/adminStopPlan.ts) :
//        → 200 { outcome: 'cancel_scheduled', periodEnd } abonnement du site ;
//        → 409 { error, manageUrl, cancelled } abonnement Apple ou Google.
//
// La vérification is_admin porte sur la session de l'appelant ; les requêtes
// elles-mêmes passent par le service role (l'e-mail vit dans auth.users).
import { hasSecondFactor, MFA_REQUIRED } from '../../../lib/adminMfa'
import type { NextApiRequest, NextApiResponse } from 'next'
import { createServerSupabaseClient } from '@supabase/auth-helpers-nextjs'
import { adminSupabase } from '../../../lib/supabase'
import { lowersPlan, STOP_COLUMNS, stopRoute, storeRefusal, type StopProfile } from '../../../lib/adminStopPlan'
import type { StoreRow } from '../../../lib/subscriptionState'
import { stripeEnv } from '../../../lib/stripeConfig'
import { stripeClient } from '../../../lib/stripe/api'
import { CancelError, setCancellation, type CancelAccount } from '../../../lib/stripe/cancel'
import { supabaseSubscriberStore } from '../../../lib/stripe/subscriptions'

const PAGE_SIZE = 25
const PLANS = ['free', 'premium', 'pro'] as const

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const supabase = createServerSupabaseClient({ req, res })
  // getUser() et non getSession() : getSession() lit le cookie sans vérifier
  // sa signature ; un cookie fabriqué passerait. getUser() fait valider le
  // jeton par Supabase avant toute lecture avec la clé service.
  const { data: { user: verifiedUser } } = await supabase.auth.getUser()
  const session = verifiedUser ? { user: verifiedUser } : null
  if (!session) return res.status(401).json({ error: 'Non authentifié' })

  const admin = adminSupabase()
  const { data: me } = await admin
    .from('profiles')
    .select('is_admin')
    .eq('id', session.user.id)
    .single()

  if (!me?.is_admin) return res.status(403).json({ error: 'Accès refusé' })
  if (!(await hasSecondFactor(supabase, session.user.id))) return res.status(401).json({ error: MFA_REQUIRED })

  if (req.method === 'GET') {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : ''
    const page = Math.max(0, parseInt(String(req.query.page ?? '0'), 10) || 0)
    const planParam = typeof req.query.plan === 'string' ? req.query.plan : ''
    // Une recherche traverse les paliers : chercher quelqu'un sans savoir
    // dans quel forfait il est, c'est le cas le plus fréquent.
    const plan = q.length >= 2 ? null : (PLANS.includes(planParam as typeof PLANS[number]) ? planParam : null)

    const [{ data, error }, { data: counts }] = await Promise.all([
      admin.rpc('admin_list_accounts', {
        p_plan: plan,
        p_query: q || null,
        p_limit: PAGE_SIZE,
        p_offset: page * PAGE_SIZE,
      }),
      admin.rpc('admin_plan_counts'),
    ])

    if (error) return res.status(500).json({ error: error.message })

    const rows = (data ?? []) as { id: string; total_count: number }[]
    // Abonnement Stripe de chaque compte : la page propose de facturer par
    // Stripe un Pro qui n'en a pas encore.
    const ids = rows.map(r => r.id)
    const { data: billing } = ids.length
      ? await admin.from('profiles').select('id, plan_source, stripe_subscription_id, subscription_status, subscription_period_end, subscription_cancel_at_period_end').in('id', ids)
      : { data: [] }
    const byId = new Map(((billing ?? []) as { id: string }[]).map(b => [b.id, b]))
    return res.status(200).json({
      accounts: rows.map(r => ({ ...r, ...byId.get(r.id) })),
      total: rows.length > 0 ? Number(rows[0].total_count) : 0,
      page,
      pageSize: PAGE_SIZE,
      counts: counts ?? {},
    })
  }

  if (req.method === 'POST') {
    const { user_id, action, plan, pro_expires_at, pro_invoice_ref, pro_company } = req.body ?? {}

    if (typeof user_id !== 'string' || !user_id) {
      return res.status(400).json({ error: 'user_id manquant' })
    }

    // `grant`/`revoke` restent acceptés : ils s'expriment simplement en
    // termes de palier cible, et l'ancien appel continue de fonctionner.
    const target: string | null =
      action === 'grant' ? 'pro'
      : action === 'revoke' ? 'free'
      : action === 'set_plan' && PLANS.includes(plan) ? plan
      : null

    if (!target) return res.status(400).json({ error: 'Palier cible invalide' })

    // Qui encaisse encore ? Lu avant toute écriture ; une lecture ratée
    // bloque le changement plutôt que de laisser courir un paiement.
    const [{ data: paying, error: payingError }, { data: storeRows, error: storeError }] = await Promise.all([
      admin.from('profiles').select(STOP_COLUMNS).eq('id', user_id).maybeSingle(),
      admin.from('subscriptions').select('source, status, current_period_end, cancel_at_period_end')
        .eq('user_id', user_id).in('source', ['apple', 'google']),
    ])
    if (payingError || storeError) return res.status(500).json({ error: (payingError ?? storeError)!.message })
    if (!paying) return res.status(404).json({ error: 'Compte introuvable' })
    const account = paying as unknown as StopProfile & Omit<CancelAccount, 'userId'>

    if (lowersPlan(account.plan, target)) {
      const route = stopRoute(account, (storeRows ?? []) as StoreRow[])
      if (route.kind === 'store') {
        return res.status(409).json({ error: storeRefusal(route), manageUrl: route.manageUrl, cancelled: route.cancelled })
      }
      if (route.kind === 'stripe') {
        if (target !== 'free') {
          return res.status(409).json({ error: 'Palier inchangé : ce compte paie son abonnement Pro sur le site. Il peut changer d’offre depuis « Mon abonnement » ; « Gratuit » programme la fin de l’abonnement.' })
        }
        const env = stripeEnv()
        if (!env) return res.status(503).json({ error: 'Stripe non configuré : palier inchangé.' })
        try {
          const result = await setCancellation({ ...account, userId: user_id }, true, {
            stripe: stripeClient(env), subscribers: supabaseSubscriberStore(admin), livemode: env.mode === 'live',
          })
          await admin.from('activity_log').insert({
            user_id, action: 'admin.subscription_stop', payload: { by: session.user.id, store: 'stripe', period_end: result.periodEnd },
          })
          return res.status(200).json({ ok: true, outcome: 'cancel_scheduled', periodEnd: result.periodEnd })
        } catch (e) {
          if (e instanceof CancelError) {
            return res.status(409).json({ error: 'Palier inchangé : l’abonnement enregistré ne correspond pas à un abonnement en cours chez Stripe. À vérifier dans Stripe.' })
          }
          console.error('[pro-accounts] stop', (e as Error).message)
          return res.status(502).json({ error: 'Stripe n’a pas répondu : palier inchangé, réessayer.' })
        }
      }
    }

    const now = new Date().toISOString()
    const today = now.slice(0, 10)

    const patch: Record<string, unknown> = { plan: target, updated_at: now }

    if (target === 'pro') {
      // Champs date/texte nullables : une chaîne vide casserait le cast Postgres.
      patch.pro_expires_at = pro_expires_at || null
      patch.pro_invoice_ref = pro_invoice_ref || null
      patch.pro_company = pro_company || null

      // Sur un renouvellement, on ne réécrit pas la date d'entrée dans le forfait.
      const { data: current } = await admin
        .from('profiles').select('pro_since').eq('id', user_id).single()
      patch.pro_since = current?.pro_since ?? today
    } else {
      // Quitter le palier Pro ferme sa période plutôt que d'effacer son
      // historique : on veut pouvoir dire quand le client l'a quitté.
      const { data: current } = await admin
        .from('profiles').select('plan, pro_expires_at').eq('id', user_id).single()
      if (current?.plan === 'pro' && !current.pro_expires_at) {
        patch.pro_expires_at = today
      }
    }

    const { error } = await admin.from('profiles').update(patch).eq('id', user_id)
    if (error) return res.status(500).json({ error: error.message })

    return res.status(200).json({ ok: true })
  }

  return res.status(405).end()
}
