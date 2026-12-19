// POST /api/sales/billing — le vendeur professionnel enregistre sa fiche de
// facturation (raison sociale, adresse, SIRET, TVA, régime, préfixe). Avec
// elle, chaque vente payée en ligne produit une facture à son nom
// (lib/market/saleInvoiceServer.ts). Réponse : { ok } ou { error: 'INVALID', fields }.
import type { NextApiRequest, NextApiResponse } from 'next'
import { createServerSupabaseClient } from '@supabase/auth-helpers-nextjs'
import { adminSupabase } from '../../../lib/supabase'
import { saveBilling } from '../../../lib/market/saleInvoiceServer'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'POST') return res.status(405).json({ error: 'METHOD' })
  const { data: { user } } = await createServerSupabaseClient({ req, res }).auth.getUser()
  if (!user) return res.status(401).json({ error: 'LOGIN' })
  try {
    const r = await saveBilling(adminSupabase(), user.id, (req.body ?? {}) as Record<string, unknown>)
    return r.ok ? res.status(200).json({ ok: true, billing: r.billing }) : res.status(400).json({ error: 'INVALID', fields: r.fields })
  } catch (e) {
    console.error('[sales/billing]', (e as Error).message)
    return res.status(500).json({ error: 'SERVER' })
  }
}
