// Appels faits par le navigateur de l'étudiant, depuis l'atelier : photo
// réduite en JPEG, et Edge Functions d'IA appelées avec sa propre session
// (le jeton part tel quel à Supabase, qui le vérifie). Rien de serveur ici.
import { supabase } from '../../lib/supabase'
import { PHOTO_MAX_SIDE, aiRefusalOf, functionErrorCode, type AiRefusal } from '../../lib/students'

/** Réduit la photo et la passe en JPEG : légère à envoyer, lisible par le modèle. */
export async function toJpeg(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, PHOTO_MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return new Promise((resolve, reject) =>
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('jpeg'))), 'image/jpeg', 0.85))
}

/** Appel d'une Edge Function avec la session de l'étudiant (réponse de forme propre à chaque fonction). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function callFunction(name: string, body: unknown): Promise<{ ok: true; data: any } | { ok: false; refusal: AiRefusal }> {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return { ok: false, refusal: 'error' }
  const r = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/${name}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  }).catch(() => null)
  if (!r) return { ok: false, refusal: 'error' }
  const json = await r.json().catch(() => null)
  if (!r.ok) return { ok: false, refusal: aiRefusalOf(r.status, functionErrorCode(json)) }
  return { ok: true, data: json }
}
