// /api/sandbox/emails — « envoyer » un e-mail depuis le bac à sable
// (pré-prod seulement, lib/sandboxAccessServer.ts).
//
// Rien ne part, jamais : pas d'appel à Resend ni à sendEmail. La route
// applique la règle de tous les envois du site (sandboxDecision,
// lib/emailSandbox.ts) à l'adresse du compte, et écrit ce qu'elle aurait
// décidé dans sandbox_email_log, adresse masquée.
//   GET  ?template=…   le rendu (sujet, HTML, texte)
//   POST { template }  l'« envoi » : la décision, journalisée
import type { NextApiRequest, NextApiResponse } from 'next'
import { adminSupabase } from '../../../lib/supabase'
import { requireSandboxApi } from '../../../lib/sandboxAccessServer'
import { maskAddress, sandboxDecision } from '../../../lib/emailSandbox'
import { sandboxTemplate } from '../../../lib/sandboxEmails'
import { SANDBOX_EMAIL_LOG_MAX } from '../../../lib/sandboxBackoffice'
import { siteUrl } from '../../../lib/stripeConfig'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const user = await requireSandboxApi(req, res)
  if (!user) return
  const key = req.method === 'GET' ? req.query.template : (req.body as { template?: unknown } | undefined)?.template
  const template = sandboxTemplate(key)
  if (!template) return res.status(400).json({ error: 'Gabarit inconnu.' })
  const email = template.render(siteUrl())

  if (req.method === 'GET') return res.status(200).json({ email })
  if (req.method !== 'POST') return res.status(405).end()

  const db = adminSupabase()
  const { count } = await db.from('sandbox_email_log').select('id', { count: 'exact', head: true }).eq('user_id', user.id)
  if ((count ?? 0) >= SANDBOX_EMAIL_LOG_MAX) return res.status(429).json({ error: `Journal plein (${SANDBOX_EMAIL_LOG_MAX} envois).` })

  const to = user.email ?? ''
  const decision = sandboxDecision(to, name => process.env[name])
  const entry = {
    user_id: user.id,
    template: template.key,
    subject: (('subjectPrefix' in decision ? decision.subjectPrefix : '') + email.subject).slice(0, 300),
    recipient_masked: maskAddress(to),
    decision: decision.action,
  }
  console.info(`[email-sandbox] bac à sable, ${template.key} : ${decision.action} (${entry.recipient_masked})`)
  const { data, error } = await db.from('sandbox_email_log').insert(entry).select('id, template, subject, recipient_masked, decision, created_at').single()
  if (error) return res.status(500).json({ error: 'Journal non écrit.' })
  return res.status(200).json({ ok: true, entry: data })
}
