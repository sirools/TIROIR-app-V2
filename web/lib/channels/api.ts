// Vendre ailleurs — garde commune des routes : session vérifiée (getUser,
// jamais getSession), puis drapeau MULTI_CHANNEL_SELLING pour ce compte.
import type { NextApiRequest, NextApiResponse } from 'next'
import { createPagesServerClient } from '@supabase/auth-helpers-nextjs'
import type { User } from '@supabase/supabase-js'
import { adminSupabase } from '../supabase'
import { channelsEnabledFor } from './config'
import type { Ctx } from './server'

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Le compte et son contexte, ou null (la réponse d'erreur est déjà partie). */
export async function channelsGate(req: NextApiRequest, res: NextApiResponse): Promise<{ user: User; ctx: Ctx } | null> {
  res.setHeader('Cache-Control', 'no-store')
  const { data: { user } } = await createPagesServerClient({ req, res }).auth.getUser()
  if (!user) {
    res.status(401).json({ error: 'AUTH_REQUIRED' })
    return null
  }
  if (!channelsEnabledFor(user)) {
    res.status(404).json({ error: 'NOT_FOUND' })
    return null
  }
  return { user, ctx: { admin: adminSupabase(), userId: user.id } }
}

/** Retour vers une page du site seulement (jamais une adresse extérieure). */
export function safeReturn(raw: unknown, fallback = '/mes-collections'): string {
  const s = typeof raw === 'string' ? raw : ''
  return /^\/(?!\/)[\w\-/?=&%.]*$/.test(s) ? s : fallback
}
