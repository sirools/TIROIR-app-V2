// Back-office des assureurs (API assureurs v1) : créer et suspendre un
// assureur, créer, limiter et révoquer ses clés. Réservé au propriétaire
// (docs/PLAN-API-ASSUREURS.md, Q8). La clé en clair n'est renvoyée qu'une
// fois, à sa création ; la base n'en garde que l'empreinte.
import type { NextApiRequest, NextApiResponse } from 'next'
import { requireTorixOwnerApi } from '../../../lib/adminAuth'
import { adminSupabase } from '../../../lib/supabase'
import { generateApiKey } from '../../../lib/insurersAuth'
import { isUuid } from '../../../lib/insurersApi'

const SLUG = /^[a-z0-9][a-z0-9-]{1,62}$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const user = await requireTorixOwnerApi(req, res)
  if (!user) return
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).end() }
  const db = adminSupabase()
  const body = (req.body ?? {}) as Record<string, unknown>
  try {
    switch (body.action) {
      case 'create-insurer': {
        const name = String(body.name ?? '').trim().slice(0, 120)
        const slug = String(body.slug ?? '').trim().toLowerCase()
        const email = String(body.contact_email ?? '').trim()
        if (!name || !SLUG.test(slug) || (email && !EMAIL.test(email))) {
          return res.status(400).json({ error: 'Nom, identifiant (a-z, 0-9, tirets) ou adresse invalides.' })
        }
        const { error } = await db.from('insurers').insert({
          name, slug, contact_email: email || null, is_test: body.is_test === true, created_by: user.id,
        })
        if (error?.code === '23505') return res.status(409).json({ error: 'Cet identifiant existe déjà.' })
        if (error) throw error
        return res.status(200).json({ ok: true })
      }
      case 'set-status': {
        const status = body.status === 'suspended' ? 'suspended' : 'active'
        if (!isUuid(body.insurer_id)) return res.status(400).json({ error: 'Assureur inconnu.' })
        const { error } = await db.from('insurers').update({ status }).eq('id', body.insurer_id)
        if (error) throw error
        return res.status(200).json({ ok: true })
      }
      case 'create-key': {
        if (!isUuid(body.insurer_id)) return res.status(400).json({ error: 'Assureur inconnu.' })
        const { data: insurer } = await db.from('insurers').select('is_test').eq('id', body.insurer_id).maybeSingle()
        if (!insurer) return res.status(404).json({ error: 'Assureur inconnu.' })
        const limit = Math.round(Number(body.rate_limit_per_minute ?? 60))
        if (!(limit >= 1 && limit <= 10000)) return res.status(400).json({ error: 'Limite entre 1 et 10 000 requêtes par minute.' })
        const generated = generateApiKey(insurer.is_test ? 'test' : 'live')
        const { error } = await db.from('insurer_api_keys').insert({
          insurer_id: body.insurer_id,
          prefix: generated.prefix,
          key_hash: generated.hash,
          label: String(body.label ?? '').trim().slice(0, 80) || null,
          rate_limit_per_minute: limit,
          created_by: user.id,
        })
        if (error) throw error
        return res.status(200).json({ ok: true, key: generated.key })
      }
      case 'set-limit': {
        const limit = Math.round(Number(body.rate_limit_per_minute))
        if (!isUuid(body.key_id) || !(limit >= 1 && limit <= 10000)) return res.status(400).json({ error: 'Limite entre 1 et 10 000.' })
        const { error } = await db.from('insurer_api_keys').update({ rate_limit_per_minute: limit }).eq('id', body.key_id).is('revoked_at', null)
        if (error) throw error
        return res.status(200).json({ ok: true })
      }
      case 'revoke-key': {
        if (!isUuid(body.key_id)) return res.status(400).json({ error: 'Clé inconnue.' })
        const { error } = await db.from('insurer_api_keys')
          .update({ revoked_at: new Date().toISOString(), revoked_by: user.id }).eq('id', body.key_id).is('revoked_at', null)
        if (error) throw error
        return res.status(200).json({ ok: true })
      }
      default:
        return res.status(400).json({ error: 'Action inconnue.' })
    }
  } catch (e) {
    console.error('[admin/assureurs]', e)
    return res.status(500).json({ error: 'Erreur serveur.' })
  }
}
