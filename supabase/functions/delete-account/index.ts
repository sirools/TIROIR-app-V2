import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { removeUserFiles, USER_BUCKETS } from './storage.ts'

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function err(status: number, code: string, message?: string): Response {
  return new Response(JSON.stringify({ ok: false, code, message }), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  })
}

function ok(body: Record<string, unknown> = {}): Response {
  return new Response(JSON.stringify({ ok: true, ...body }), {
    status: 200,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS_HEADERS })
  if (req.method !== 'POST') return err(405, 'METHOD_NOT_ALLOWED')

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const serviceKey  = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const anonKey     = Deno.env.get('SUPABASE_ANON_KEY')!

  const authHeader = req.headers.get('Authorization')
  if (!authHeader?.startsWith('Bearer ')) return err(401, 'AUTH_MISSING')

  // Vérifier l'identité via le token utilisateur (jamais faire confiance au body)
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  })
  const { data: { user }, error: authError } = await userClient.auth.getUser()
  if (authError || !user) return err(401, 'AUTH_INVALID')

  const adminClient = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false },
  })

  console.log(`[delete-account] Début suppression pour user ${user.id}`)

  // 1. Fichiers : tout le dossier du compte, dans les deux buckets (photos,
  //    zooms, brouillons, avatar, couvertures, scènes, documents joints).
  //    Une erreur arrête tout avant de toucher à la base : on peut réessayer.
  try {
    for (const bucket of USER_BUCKETS) {
      const n = await removeUserFiles(adminClient.storage.from(bucket), user.id)
      console.log(`[delete-account] ${bucket} : ${n} fichier(s) supprimé(s)`)
    }
  } catch (e) {
    console.error(`[delete-account] Erreur stockage: ${e instanceof Error ? e.message : String(e)}`)
    return err(500, 'STORAGE_DELETE_FAILED')
  }

  // 2. Supprimer les données dans l'ordre (FK oblige)
  await adminClient.from('share_links').delete().eq('user_id', user.id)
  await adminClient.from('object_images').delete().eq('user_id', user.id)
  await adminClient.from('ai_draft_images').delete().eq('user_id', user.id)
  await adminClient.from('ai_drafts').delete().eq('user_id', user.id)
  await adminClient.from('objects').delete().eq('user_id', user.id)
  await adminClient.from('collections').delete().eq('user_id', user.id)
  await adminClient.from('drawers').delete().eq('user_id', user.id)
  await adminClient.from('profiles').delete().eq('id', user.id)

  // 3. Supprimer le compte Auth (irréversible)
  const { error: deleteError } = await adminClient.auth.admin.deleteUser(user.id)
  if (deleteError) {
    console.error(`[delete-account] Erreur suppression Auth: ${deleteError.message}`)
    return err(500, 'DELETE_FAILED', deleteError.message)
  }

  console.log(`[delete-account] Compte supprimé avec succès: ${user.id}`)
  return ok({ message: 'Compte supprimé' })
})
