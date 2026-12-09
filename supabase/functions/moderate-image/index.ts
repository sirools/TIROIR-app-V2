// ================================================================
// moderate-image/index.ts
// Vérifie une photo ajoutée à un objet, hors fiche IA.
//
// POST /functions/v1/moderate-image   { table: 'object_images', id: uuid }
//
// Appelée par la base, pas par l'app : le déclencheur
// object_images_moderation_webhook (migration 20261209140000) l'appelle
// pour chaque photo insérée avec le statut « non vérifiée » — ajout manuel,
// photo ajoutée à une fiche existante, fiche express, retouche. Les photos
// d'une fiche IA sont vérifiées par chat-turn, en parallèle de l'analyse,
// et arrivent ici déjà « ok » : le déclencheur ne les envoie pas.
//
// Sans vérification JWT (supabase/config.toml) : la seule barrière est le
// secret partagé MODERATION_WEBHOOK_SECRET, que la base lit dans son coffre
// (vault) sous le nom moderation_webhook_secret.
//
// Règles : _shared/moderation.ts. Appel du modèle et application de la
// décision : _shared/moderationApply.ts. Dossier de l'avocat :
// docs/moderation-conformite.md.
// ================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { loadModerationConfig } from '../_shared/moderation.ts'
import { applyDecision, callModerationModel, resendAlerter, toBase64 } from '../_shared/moderationApply.ts'
import { MODERATION_MODEL } from '../_shared/moderationModel.ts'
import { isAuthorized } from '../_shared/webhookAuth.ts'
import { logAiUsage } from '../_shared/aiUsage.ts'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ ok: false, code: 'METHOD_NOT_ALLOWED' }, 405)
  if (!isAuthorized(req.headers.get('x-moderation-secret'), Deno.env.get('MODERATION_WEBHOOK_SECRET'))) {
    return json({ ok: false, code: 'UNAUTHORIZED' }, 401)
  }

  let body: { table?: unknown; id?: unknown }
  try {
    body = await req.json()
  } catch {
    return json({ ok: false, code: 'INVALID_BODY' }, 400)
  }
  if (body.table !== 'object_images' || typeof body.id !== 'string' || !UUID.test(body.id)) {
    return json({ ok: false, code: 'INVALID_BODY' }, 400)
  }

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })
  const env = Deno.env.toObject()
  const config = loadModerationConfig(env)

  const { data: row, error } = await admin
    .from('object_images')
    .select('id, user_id, storage_path, zoom_path, mime_type, moderation_status, moderation_checked_at')
    .eq('id', body.id)
    .maybeSingle()
  if (error) return json({ ok: false, code: 'INTERNAL_ERROR' }, 500)
  // Déjà vérifiée, ou supprimée entre-temps : rien à faire.
  if (!row || row.moderation_status !== 'unverified' || row.moderation_checked_at) {
    return json({ ok: true, skipped: true })
  }

  const { data: file, error: dlError } = await admin.storage.from('object-images').download(row.storage_path)
  if (dlError || !file) {
    // Fichier pas encore là (envoi en cours) ou disparu : la photo reste
    // « non vérifiée » (privée, ni partageable ni vendable).
    return json({ ok: true, skipped: true, reason: 'file' })
  }

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
  const call = apiKey
    ? await callModerationModel({ base64: toBase64(new Uint8Array(await file.arrayBuffer())), mimeType: row.mime_type }, apiKey)
    : { verdict: { kind: 'unavailable' as const }, usage: {}, durationMs: 0 }

  const result = await applyDecision(
    { admin, config, sendAlert: resendAlerter(env.RESEND_API_KEY, config.alertEmail) },
    'object_images',
    row,
    call.verdict,
  )

  if (apiKey) {
    logAiUsage(admin, {
      userId: row.user_id,
      feature: 'moderation',
      model: MODERATION_MODEL,
      usage: call.usage,
      durationMs: call.durationMs,
      meta: { table: 'object_images', status: result.decision.status },
    })
  }

  return json({ ok: true, status: result.decision.status })
})
