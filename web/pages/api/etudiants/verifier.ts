// POST /api/etudiants/verifier { code, email } → { status }
//
// Vérifie un code de promotion AVANT d'envoyer le lien de connexion, pour
// répondre clairement (code refusé, promotion pleine…) au lieu d'un e-mail
// qui n'aboutirait pas. Ce n'est pas la protection : le code est revérifié
// par la base au moment où le compte est créé (attach_student_cohort).
import type { NextApiRequest, NextApiResponse } from 'next'
import { adminSupabase } from '../../../lib/supabase'
import { isSignupStatus, normalizeCode, normalizeEmail } from '../../../lib/students'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'POST') return res.status(405).end()

  const email = normalizeEmail(req.body?.email)
  if (!email) return res.status(400).json({ status: 'email' })
  const code = normalizeCode(req.body?.code)
  // Un code mal formé est un code inconnu : même réponse.
  if (!code) return res.status(200).json({ status: 'code' })

  const { data, error } = await adminSupabase().rpc('check_student_signup', { p_code: code, p_email: email })
  if (error) {
    console.error('[etudiants/verifier]', error.message)
    return res.status(503).json({ status: 'indisponible' })
  }
  if (!isSignupStatus(data)) return res.status(503).json({ status: 'indisponible' })
  return res.status(200).json({ status: data, code })
}
