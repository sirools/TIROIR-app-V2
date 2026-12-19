// /api/sandbox/settings — la copie des réglages d'un compte du bac à sable
// (pré-prod seulement, lib/sandboxAccessServer.ts). Écrit sandbox_settings,
// ligne du compte seulement ; jamais app_settings.
//   POST   { settings }  enregistre la copie (réglages permis, bornés)
//   DELETE               revient aux réglages de la pré-prod
import type { NextApiRequest, NextApiResponse } from 'next'
import { adminSupabase } from '../../../lib/supabase'
import { requireSandboxApi } from '../../../lib/sandboxAccessServer'
import { sandboxSettingsPatch } from '../../../lib/sandboxBackoffice'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const user = await requireSandboxApi(req, res)
  if (!user) return
  const db = adminSupabase()
  if (req.method === 'DELETE') {
    const { error } = await db.from('sandbox_settings').delete().eq('user_id', user.id)
    if (error) return res.status(500).json({ error: 'Réglages non remis à zéro.' })
    return res.status(200).json({ ok: true })
  }
  if (req.method !== 'POST') return res.status(405).end()
  const checked = sandboxSettingsPatch((req.body as { settings?: unknown } | undefined)?.settings)
  if (!checked.ok) return res.status(400).json({ error: checked.error })
  const { error } = await db.from('sandbox_settings')
    .upsert({ user_id: user.id, settings: checked.settings, updated_at: new Date().toISOString() })
  if (error) return res.status(500).json({ error: 'Réglages non enregistrés.' })
  return res.status(200).json({ ok: true, settings: checked.settings })
}
