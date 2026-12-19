// GET /api/sales/invoices/<id>/facture.pdf — la facture (ou l'avoir) d'une
// vente, en PDF, pour son vendeur ou son acheteur seulement (404 sinon).
// Le PDF est refait à chaque fois depuis le contenu figé à l'émission.
import type { NextApiRequest, NextApiResponse } from 'next'
import { createServerSupabaseClient } from '@supabase/auth-helpers-nextjs'
import { adminSupabase } from '../../../../../lib/supabase'
import { invoiceFor } from '../../../../../lib/market/saleInvoiceServer'
import { saleInvoicePdf } from '../../../../../lib/market/saleInvoicePdf'

// pdfkit lit ses polices AFM depuis son paquet (next.config.js : outputFileTracingIncludes).
export const config = { runtime: 'nodejs' }

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'GET') return res.status(405).json({ error: 'METHOD' })
  const { data: { user } } = await createServerSupabaseClient({ req, res }).auth.getUser()
  if (!user) return res.status(401).json({ error: 'LOGIN' })
  try {
    const invoice = await invoiceFor(adminSupabase(), String(req.query.id ?? ''), user.id)
    if (!invoice) return res.status(404).json({ error: 'NOT_FOUND' })
    const pdf = await saleInvoicePdf(invoice)
    const name = `${invoice.kind === 'avoir' ? 'avoir' : 'facture'}-${invoice.number}`.replace(/[^A-Za-z0-9_-]/g, '-')
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `inline; filename="${name}.pdf"`)
    res.setHeader('X-Content-Type-Options', 'nosniff')
    return res.status(200).send(pdf)
  } catch (e) {
    console.error('[sales/invoice pdf]', (e as Error).message)
    return res.status(500).json({ error: 'SERVER' })
  }
}
