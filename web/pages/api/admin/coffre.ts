// /api/admin/coffre — coffre des pièces justificatives du fondateur (page
// Financement). Réservé au propriétaire de Torix (requireTorixOwnerApi) ;
// tout autre appelant reçoit un 404.
//
// Le serveur ne voit jamais un document lisible : les fichiers sont chiffrés
// dans le navigateur (lib/coffre.ts) puis envoyés directement au seau privé
// par une adresse d'envoi signée, valable une fois. Ici, on ne fait que
// signer des adresses et tenir l'index (case, taille, date).
//
// GET                              → { installe, coffre, documents }
// POST { action: 'creer', salt, checkIv, checkCt, iterations }
// POST { action: 'depot', slot, size }      → { path, signedUrl }
// POST { action: 'enregistrer', slot, path, size }
// POST { action: 'lien', id }               → { url } (60 s)
// POST { action: 'supprimer', id }
import type { NextApiRequest, NextApiResponse } from 'next'
import { randomUUID } from 'node:crypto'
import { requireTorixOwnerApi } from '../../../lib/adminAuth'
import { adminSupabase } from '../../../lib/supabase'
import { isSlotId } from '../../../lib/coffre'

const BUCKET = 'coffre-fondateur'
const MAX = 50 * 1024 * 1024
const isUuid = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f-]{36}$/i.test(s)
const isB64 = (s: unknown, max: number): s is string => typeof s === 'string' && s.length <= max && /^[A-Za-z0-9+/=]+$/.test(s)

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const user = await requireTorixOwnerApi(req, res)
  if (!user) return
  const db = adminSupabase()

  if (req.method === 'GET') {
    const [coffre, docs] = await Promise.all([
      db.from('coffre_fondateur').select('salt, check_iv, check_ct, iterations').eq('id', 1).maybeSingle(),
      db.from('coffre_documents').select('id, slot, size, created_at').order('created_at', { ascending: false }).limit(500),
    ])
    // Tables absentes : migration pas encore appliquée (supabase/drafts/coffre_fondateur.sql).
    if (coffre.error || docs.error) return res.status(200).json({ installe: false, coffre: null, documents: [] })
    const c = coffre.data
    return res.status(200).json({
      installe: true,
      coffre: c ? { salt: c.salt, checkIv: c.check_iv, checkCt: c.check_ct, iterations: c.iterations } : null,
      documents: docs.data ?? [],
    })
  }

  if (req.method !== 'POST') return res.status(405).json({ error: 'METHOD' })
  const b = (req.body ?? {}) as Record<string, unknown>

  switch (b.action) {
    case 'creer': {
      if (!isB64(b.salt, 64) || !isB64(b.checkIv, 64) || !isB64(b.checkCt, 256)) return res.status(400).json({ error: 'INPUT' })
      const iterations = typeof b.iterations === 'number' && b.iterations >= 100_000 && b.iterations <= 10_000_000 ? Math.round(b.iterations) : null
      if (!iterations) return res.status(400).json({ error: 'INPUT' })
      // Jamais d'écrasement : changer de phrase rendrait les pièces illisibles.
      const { error } = await db.from('coffre_fondateur').insert({ id: 1, salt: b.salt, check_iv: b.checkIv, check_ct: b.checkCt, iterations })
      if (error) return res.status(409).json({ error: 'EXISTS' })
      return res.status(200).json({ ok: true })
    }
    case 'depot': {
      const size = typeof b.size === 'number' ? b.size : 0
      if (!isSlotId(b.slot) || size <= 0 || size > MAX) return res.status(400).json({ error: 'INPUT' })
      const path = `${b.slot}/${randomUUID()}.bin`
      const { data, error } = await db.storage.from(BUCKET).createSignedUploadUrl(path)
      if (error || !data) return res.status(502).json({ error: 'STORAGE' })
      return res.status(200).json({ path, signedUrl: data.signedUrl })
    }
    case 'enregistrer': {
      const size = typeof b.size === 'number' ? Math.round(b.size) : 0
      if (!isSlotId(b.slot) || typeof b.path !== 'string' || size <= 0 || size > MAX) return res.status(400).json({ error: 'INPUT' })
      if (!new RegExp(`^${b.slot}/[0-9a-f-]{36}\\.bin$`).test(b.path)) return res.status(400).json({ error: 'INPUT' })
      const { data, error } = await db.from('coffre_documents').insert({ slot: b.slot, path: b.path, size }).select('id, slot, size, created_at').single()
      if (error) return res.status(502).json({ error: 'DB' })
      return res.status(200).json({ document: data })
    }
    case 'lien': {
      if (!isUuid(b.id)) return res.status(400).json({ error: 'INPUT' })
      const { data: doc } = await db.from('coffre_documents').select('path').eq('id', b.id).maybeSingle()
      if (!doc) return res.status(404).json({ error: 'NOT_FOUND' })
      const { data, error } = await db.storage.from(BUCKET).createSignedUrl(doc.path, 60)
      if (error || !data) return res.status(502).json({ error: 'STORAGE' })
      return res.status(200).json({ url: data.signedUrl })
    }
    case 'supprimer': {
      if (!isUuid(b.id)) return res.status(400).json({ error: 'INPUT' })
      const { data: doc } = await db.from('coffre_documents').select('path').eq('id', b.id).maybeSingle()
      if (!doc) return res.status(404).json({ error: 'NOT_FOUND' })
      await db.storage.from(BUCKET).remove([doc.path])
      await db.from('coffre_documents').delete().eq('id', b.id)
      return res.status(200).json({ ok: true })
    }
    default:
      return res.status(400).json({ error: 'ACTION' })
  }
}
