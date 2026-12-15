// Vendre ailleurs — réglages lus dans l'environnement du serveur.
//
// MULTI_CHANNEL_SELLING : off (défaut) | owner (le fondateur seul) | on (tous les membres).
// EBAY_ENV : mock | sandbox | production. Sans EBAY_CLIENT_ID, c'est mock,
// quoi qu'en dise EBAY_ENV : on ne peut pas parler à eBay sans clé.
// Voir web/.env.example pour la marche à suivre.
import { isTorixOwner } from '../torixOwner'
import type { EbayClient, EbayEnv } from './ebayClient'
import { EbayHttpClient } from './ebayHttp'
import { EbayMockClient, parseMockFail } from './ebayMock'

export type ChannelsFlag = 'off' | 'owner' | 'on'

export function channelsFlag(raw: string | undefined = process.env.MULTI_CHANNEL_SELLING): ChannelsFlag {
  const v = (raw ?? '').trim().toLowerCase()
  return v === 'on' || v === 'owner' ? v : 'off'
}

/**
 * Le bloc « Vendre ailleurs » est-il ouvert à ce compte ? En `owner`, seul le
 * fondateur le voit — même contrôle que Torix (adresse confirmée, lib/torixOwner.ts).
 */
export function channelsEnabledFor(
  user: { email?: string | null; email_confirmed_at?: string | null } | null | undefined,
  flag: ChannelsFlag = channelsFlag(),
): boolean {
  if (flag === 'on') return !!user
  if (flag === 'owner') return isTorixOwner(user)
  return false
}

export function ebayEnv(env: NodeJS.ProcessEnv = process.env): EbayEnv {
  if (!env.EBAY_CLIENT_ID?.trim()) return 'mock'
  const v = (env.EBAY_ENV ?? '').trim().toLowerCase()
  return v === 'production' ? 'production' : v === 'sandbox' ? 'sandbox' : 'mock'
}

/** Le client eBay du serveur, selon l'environnement. */
export function ebayClient(env: NodeJS.ProcessEnv = process.env): EbayClient {
  const mode = ebayEnv(env)
  if (mode === 'mock') return new EbayMockClient({ failOn: parseMockFail(env.EBAY_MOCK_FAIL) })
  const clientSecret = env.EBAY_CLIENT_SECRET?.trim()
  const ruName = env.EBAY_RUNAME?.trim()
  if (!clientSecret || !ruName) throw new Error('EBAY_CLIENT_SECRET ou EBAY_RUNAME manquant')
  return new EbayHttpClient({
    env: mode,
    clientId: env.EBAY_CLIENT_ID!.trim(),
    clientSecret,
    ruName,
    shippingService: env.EBAY_FR_SHIPPING_SERVICE?.trim(),
  })
}
