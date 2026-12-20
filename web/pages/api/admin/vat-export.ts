// Export CSV des factures payées dans un mois et de la TVA collectée.
// GET /api/admin/vat-export?month=2026-11 → fichier CSV (tableur français).
// Réservé aux admins (is_admin relu avec la clé service).
import { hasSecondFactor, MFA_REQUIRED } from '../../../lib/adminMfa'
import type { NextApiRequest, NextApiResponse } from 'next'
import { createServerSupabaseClient } from '@supabase/auth-helpers-nextjs'
import { adminSupabase } from '../../../lib/supabase'
import { stripeEnv } from '../../../lib/stripeConfig'
import { stripeClient } from '../../../lib/stripe/api'
import { monthRange, vatCsv, vatRows } from '../../../lib/stripe/vatExport'
import { fetchCreditNotes, fetchPaidInvoices } from '../../../lib/stripe/vatLoad'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'GET') return res.status(405).end()
  const supabase = createServerSupabaseClient({ req, res })
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return res.status(401).json({ error: 'Non authentifié' })
  const { data: me } = await adminSupabase().from('profiles').select('is_admin').eq('id', user.id).single()
  if (!me?.is_admin) return res.status(403).json({ error: 'Accès refusé' })
  if (!(await hasSecondFactor(supabase, user.id))) return res.status(401).json({ error: MFA_REQUIRED })

  const month = typeof req.query.month === 'string' ? req.query.month : ''
  const range = monthRange(month)
  if (!range) return res.status(400).json({ error: 'Mois attendu au format AAAA-MM' })
  const env = stripeEnv()
  if (!env) return res.status(503).json({ error: 'Stripe non configuré' })

  let invoices: unknown[]
  let creditNotes: unknown[]
  try {
    invoices = await fetchPaidInvoices(stripeClient(env), range.start, range.end)
    creditNotes = await fetchCreditNotes(stripeClient(env), range.start)
  } catch (e) {
    console.error('[vat-export]', (e as Error).message)
    return res.status(502).json({ error: 'Stripe' })
  }

  const csv = vatCsv(vatRows(invoices, range, creditNotes))
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="tiroir-tva-${month}${env.mode === 'test' ? '-test' : ''}.csv"`)
  return res.status(200).send(csv)
}
