// POST /api/sales/pro-buyer — l'acheteur enregistre sa fiche « acheteur
// professionnel » (raison sociale, pays, SIRET ou n° d'entreprise, TVA) :
// la vente Tiroir se fait entre entreprises (lib/proSales.ts). Réponse :
// { ok } ou { error: 'INVALID', fields }.
import type { NextApiRequest, NextApiResponse } from 'next'
import { createServerSupabaseClient } from '@supabase/auth-helpers-nextjs'
import { adminSupabase } from '../../../lib/supabase'
import { saveProBuyer } from '../../../lib/proSalesServer'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'POST') return res.status(405).json({ error: 'METHOD' })
  const { data: { user } } = await createServerSupabaseClient({ req, res }).auth.getUser()
  if (!user) return res.status(401).json({ error: 'LOGIN' })
  try {
    const r = await saveProBuyer(adminSupabase(), user.id, (req.body ?? {}) as Record<string, unknown>)
    return r.ok ? res.status(200).json({ ok: true }) : res.status(400).json({ error: 'INVALID', fields: r.fields })
  } catch (e) {
    console.error('[sales/pro-buyer]', (e as Error).message)
    return res.status(500).json({ error: 'SERVER' })
  }
}
