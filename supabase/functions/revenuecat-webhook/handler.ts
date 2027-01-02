// Webhook RevenueCat : la logique, séparée de Deno.serve (index.ts) pour
// être testée côté site (web/__tests__/revenuecatWebhook.test.ts) sans
// réseau ni base. Ordre garanti : méthode, puis secret (401), puis
// seulement le corps et la base.
//
// Produits des stores (packs de crédits, abonnements Premium et Pro) et
// règle du palier : _shared/storeProducts.ts. Un pack arrive en
// NON_RENEWING_PURCHASE ; il crédite le compte et ne touche JAMAIS au plan
// d'abonnement.
import { creditsForProduct, duplicateSubscription, nextPlan, storeSubscriptionRow } from '../_shared/storeProducts.ts'
import { applyTransfer, isAccountId } from '../_shared/storeTransfer.ts'
import { isAuthorizedAny, matchingSecret, MIN_SECRET_LENGTH, secretWeakness } from '../_shared/webhookAuth.ts'

// deno-lint-ignore no-explicit-any
type Db = any

export type WebhookDeps = {
  /** Secrets acceptés : le courant et, pendant une rotation, le suivant. */
  secrets: (string | undefined | null)[]
  /** Client Supabase (clé de service), créé seulement après l'authentification. */
  db: () => Db
}

export async function handleRevenueCatWebhook(req: Request, deps: WebhookDeps): Promise<Response> {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 })
  }

  // Vérification du secret, AVANT toute lecture du corps ou de la base :
  // la fonction est déployée sans vérification JWT (supabase/config.toml).
  // Pendant une rotation, l'ancien et le nouveau secret sont acceptés
  // (REVENUECAT_WEBHOOK_SECRET et REVENUECAT_WEBHOOK_SECRET_NEXT).
  for (const secret of deps.secrets.filter(Boolean)) {
    const weakness = secretWeakness(secret)
    if (weakness) {
      console.error(`[revenuecat-webhook] SECRET FAIBLE (${weakness}) : le remplacer par un secret aléatoire de ${MIN_SECRET_LENGTH} caractères ou plus, le même dans RevenueCat.`)
    }
  }
  if (!isAuthorizedAny(req.headers.get('Authorization'), deps.secrets)) {
    console.warn('[revenuecat-webhook] Unauthorized request')
    return new Response('Unauthorized', { status: 401 })
  }
  // Rotation : dire lequel a servi (jamais sa valeur). secrets[0] est
  // REVENUECAT_WEBHOOK_SECRET, secrets[1] REVENUECAT_WEBHOOK_SECRET_NEXT.
  if (deps.secrets.filter(Boolean).length > 1) {
    const used = matchingSecret(req.headers.get('Authorization'), deps.secrets)
    console.log(`[revenuecat-webhook] secret utilisé : ${used === 0 ? 'principal (REVENUECAT_WEBHOOK_SECRET)' : 'nouveau (REVENUECAT_WEBHOOK_SECRET_NEXT)'}`)
  }

  let body: { event?: Record<string, any> }
  try { body = await req.json() } catch { return new Response('Bad request', { status: 400 }) }
  const event = body.event

  if (!event) {
    return new Response('Bad request', { status: 400 })
  }

  const eventType  = event.type as string
  const appUserId  = event.app_user_id as string  // = user Supabase ID

  console.log(`[revenuecat-webhook] ${eventType} for user ${appUserId}`)

  const admin = deps.db()

  // ── Abonnement passé d'un compte Tiroir à un autre ──
  // Sans app_user_id : à traiter avant tout le reste.
  if (eventType === 'TRANSFER') {
    try {
      console.log(`[revenuecat-webhook] transfert : ${await applyTransfer(admin, event)}`)
      return new Response('OK', { status: 200 })
    } catch (e) {
      console.error('[revenuecat-webhook] transfert', (e as Error).message)
      return new Response('Internal error', { status: 500 })
    }
  }

  // Achat fait avant la connexion (identifiant anonyme de RevenueCat) :
  // aucun compte à mettre à jour, et renvoyer l'événement n'y changerait rien.
  if (!isAccountId(appUserId)) {
    console.warn(`[revenuecat-webhook] ${eventType} sans compte Tiroir : ignoré`)
    return new Response('OK', { status: 200 })
  }

  // ── Pack de crédits : créditer, une seule fois par transaction ──
  const packCredits = creditsForProduct(event.product_id)
  if (packCredits !== null) {
    if (eventType === 'NON_RENEWING_PURCHASE' && appUserId) {
      const ref = String(event.transaction_id ?? event.id ?? '')
      if (!ref) return new Response('Bad request', { status: 400 })
      // grant_ai_credits est idempotent : rejouer le même événement ne
      // crédite rien de plus (référence unique par achat).
      const { error: grantError } = await admin.rpc('grant_ai_credits', {
        p_user_id: appUserId, p_amount: packCredits, p_reason: 'purchase', p_ref: `rc:${ref}`,
      })
      if (grantError) {
        console.error('[revenuecat-webhook] crédits', grantError.message)
        return new Response('Internal error', { status: 500 })
      }
      await admin.from('activity_log').insert({
        user_id: appUserId,
        action: 'purchase.credits',
        payload: { product_id: event.product_id ?? null, credits: packCredits, store: event.store ?? null },
      })
      console.log(`[revenuecat-webhook] +${packCredits} crédits pour ${appUserId}`)
    }
    // Un remboursement de pack (CANCELLATION) ne doit pas rétrograder un
    // abonné : on s'arrête là. Reprise des crédits : manuelle pour l'instant.
    return new Response('OK', { status: 200 })
  }

  // ── Abonnement : Premium ou Pro selon le produit (grille V4) ──
  const { data: profile, error: readError } = await admin
    .from('profiles')
    .select('plan, pro_since, pro_expires_at, plan_source, subscription_status')
    .eq('id', appUserId)
    .maybeSingle()
  if (readError) {
    console.error(`[revenuecat-webhook] Failed to read profile:`, readError.message)
    return new Response('Internal error', { status: 500 })
  }

  const newPlan = profile ? nextPlan(event, profile) : null

  // Double abonnement : achat des stores alors que le compte est déjà payé
  // sur le site ou sur facture. Le palier ne bouge pas (l'autre source le
  // gère) ; on le signale pour rembourser ou prévenir le client.
  const duplicate = profile ? duplicateSubscription(event, profile) : null
  if (duplicate) {
    console.warn(`[revenuecat-webhook] DOUBLE ABONNEMENT (${duplicate}) pour ${appUserId} : ${eventType} ${event.product_id ?? ''}`)
    const { error: dupError } = await admin.from('activity_log').insert({
      user_id: appUserId,
      action: 'purchase.duplicate',
      payload: {
        other_source: duplicate, event_type: eventType, plan: profile?.plan ?? null,
        product_id: event.product_id ?? null, store: event.store ?? null,
      },
    })
    if (dupError) console.warn('[revenuecat-webhook] activity_log duplicate', dupError.message)
  }

  if (profile && newPlan) {
    // Un Pro venu des stores n'a ni date d'entrée ni date de fin : celles-ci
    // sont réservées au Pro sur facture, géré dans le back-office.
    // plan_source : le palier payant vient des stores (un abonné du site
    // n'arrive jamais ici, voir nextPlan).
    const patch: Record<string, unknown> = { plan: newPlan, plan_source: newPlan === 'free' ? null : 'app' }
    if (newPlan === 'pro') Object.assign(patch, { pro_since: null, pro_expires_at: null })

    const { error } = await admin
      .from('profiles')
      .update(patch)
      .eq('id', appUserId)
      .eq('plan', profile.plan) // rien si le palier a changé entre-temps

    if (error) {
      console.error(`[revenuecat-webhook] Failed to update plan:`, error.message)
      return new Response('Internal error', { status: 500 })
    }

    console.log(`[revenuecat-webhook] plan ${profile.plan} → ${newPlan} for ${appUserId}`)
  }

  // Journal des abonnements, toutes sources (public.subscriptions). Une
  // erreur ici ne fait jamais échouer le webhook : le palier est déjà posé.
  const row = appUserId ? storeSubscriptionRow(event) : null
  if (row) {
    const { error: subError } = await admin.rpc('upsert_store_subscription', {
      p_user_id: appUserId, p_source: row.source, p_external_id: row.external_id, p_tier: row.tier,
      p_period: row.period, p_status: row.status, p_period_end: row.period_end, p_cancel_at_period_end: row.cancel_at_period_end,
    })
    if (subError) console.warn('[revenuecat-webhook] subscriptions', subError.message)
  }

  // Funnel : conversion (achat initial) + renouvellements, tracés dans activity_log.
  // Source serveur fiable (le client peut fermer l'app avant de confirmer).
  const purchaseAction =
    eventType === 'INITIAL_PURCHASE' ? 'purchase.completed'
    : eventType === 'RENEWAL'        ? 'purchase.renewed'
    : null
  if (purchaseAction && appUserId) {
    const { error: logError } = await admin
      .from('activity_log')
      .insert({
        user_id: appUserId,
        action: purchaseAction,
        payload: {
          event_type: eventType,
          product_id: event.product_id ?? null,
          period_type: event.period_type ?? null,
          store: event.store ?? null,
        },
      })
    if (logError) {
      // Ne jamais faire échouer le webhook pour un log manqué.
      console.warn(`[revenuecat-webhook] activity_log insert failed:`, logError.message)
    }
  }

  return new Response('OK', { status: 200 })
}
