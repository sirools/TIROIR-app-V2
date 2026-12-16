// « Modifier les photos » d'un objet, depuis le site (fiche objet, page de
// vente, enchère). Le navigateur envoie lui-même les fichiers dans le
// dossier de l'objet (règle de stockage : un objet du compte) ; cette route
// lit, enregistre, réordonne et retire, avec le compte vérifié.
//
// GET  ?objectId=…                      → photos, limite, verrou
// POST { objectId, action: 'add', paths: [{ path, zoom }] }
// POST { objectId, action: 'order', ids: [...] }
// POST { objectId, action: 'remove', id }
import type { NextApiRequest, NextApiResponse } from 'next'
import { createPagesServerClient } from '@supabase/auth-helpers-nextjs'
import { adminSupabase } from '../../../lib/supabase'
import { isOwnNewPath, isSameSet, isUuid, roomLeft, zoomPathOf } from '../../../lib/objectPhotos'
import { applyOrder, lockedByBids, ownsObject, photoPlan, photoRows, photoViews } from '../../../lib/objectPhotosServer'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST')
    return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' })
  }
  const body = (req.method === 'POST' ? req.body ?? {} : {}) as Record<string, unknown>
  const objectId = req.method === 'GET' ? req.query.objectId : body.objectId
  if (!isUuid(objectId)) return res.status(400).json({ error: 'INVALID_INPUT' })

  const { data: { user } } = await createPagesServerClient({ req, res }).auth.getUser()
  if (!user) return res.status(401).json({ error: 'AUTH_REQUIRED' })
  const admin = adminSupabase()
  if (!(await ownsObject(admin, user.id, objectId))) return res.status(404).json({ error: 'NOT_FOUND' })

  const state = async () => {
    const [rows, plan, locked] = await Promise.all([photoRows(admin, user.id, objectId), photoPlan(admin, user.id), lockedByBids(admin, objectId)])
    return { rows, plan, locked }
  }
  const reply = async () => {
    const { rows, plan, locked } = await state()
    return res.status(200).json({ photos: await photoViews(admin, rows), limit: plan.limit, zoom: plan.zoom, locked, room: roomLeft(rows.length, plan.limit) })
  }

  try {
    if (req.method === 'GET') return await reply()
    const { rows, plan, locked } = await state()

    if (body.action === 'add') {
      const items = Array.isArray(body.paths) ? body.paths as { path?: unknown; zoom?: unknown }[] : []
      if (!items.length || items.length > roomLeft(rows.length, plan.limit)) return res.status(400).json({ error: items.length ? 'LIMIT' : 'INVALID_INPUT' })
      if (!items.every(i => isOwnNewPath(i.path, user.id, objectId))) return res.status(400).json({ error: 'INVALID_INPUT' })
      const first = rows.length
      const { error } = await admin.from('object_images').insert(items.map((i, n) => ({
        object_id: objectId, user_id: user.id, storage_path: i.path as string,
        // Copie HD : seulement pour les abonnés, et si le navigateur l'a envoyée.
        zoom_path: plan.zoom && i.zoom === true ? zoomPathOf(i.path as string) : null,
        mime_type: 'image/jpeg', position: first + n, is_cover: first + n === 0,
      })))
      if (error) throw new Error(error.message)
      return await reply()
    }

    if (body.action === 'order') {
      if (!isSameSet(rows.map(r => r.id), body.ids)) return res.status(400).json({ error: 'INVALID_INPUT' })
      await applyOrder(admin, user.id, objectId, body.ids)
      return await reply()
    }

    if (body.action === 'remove') {
      const row = rows.find(r => r.id === body.id)
      if (!row) return res.status(404).json({ error: 'NOT_FOUND' })
      if (locked) return res.status(409).json({ error: 'LOCKED' })
      if (rows.length === 1) return res.status(409).json({ error: 'LAST' })
      const { error } = await admin.from('object_images').delete().eq('id', row.id).eq('user_id', user.id)
      if (error) throw new Error(error.message)
      await admin.storage.from('object-images').remove([row.storage_path, ...(row.zoom_path ? [row.zoom_path] : [])])
      await applyOrder(admin, user.id, objectId, rows.filter(r => r.id !== row.id).map(r => r.id))
      return await reply()
    }

    return res.status(400).json({ error: 'INVALID_INPUT' })
  } catch (e) {
    console.error('objects/photos', (e as Error).message)
    return res.status(500).json({ error: 'INTERNAL_ERROR' })
  }
}
