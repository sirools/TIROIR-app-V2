// Vendre ailleurs — la base : comptes reliés (channel_accounts) et
// diffusions (channel_listings). Serveur uniquement ; chaque appelant a
// vérifié la session (getUser) et le drapeau, tout est borné à `userId`.
import type { SupabaseClient } from '@supabase/supabase-js'
import { EbayApiError, type EbayCategory, type EbayClient, type EbayEnv, type EbayTokens } from './ebayClient'
import { setupSeller, publishOnEbay, type SellerSetup } from './ebayFlow'
import { ebayErrorKey, type EbayErrorKey, type EbayForm } from './ebayMapping'
import { openToken, sealToken } from './tokenCrypto'

export type Ctx = { admin: SupabaseClient; userId: string }

/** Une photo envoyée à eBay doit rester lisible le temps qu'eBay la recopie : 7 jours. */
const PHOTO_URL_TTL = 7 * 24 * 3600
/** On rafraîchit le jeton s'il expire dans moins de 5 minutes. */
const REFRESH_MARGIN_MS = 5 * 60_000

export type ChannelListingView = {
  channel: 'ebay' | 'nextdoor'
  environment: EbayEnv
  format: 'AUCTION' | 'FIXED_PRICE' | 'SHARE'
  status: 'draft' | 'published' | 'error' | 'ended'
  url: string | null
  externalListingId: string | null
  startPrice: number | null
  reservePrice: number | null
  buyNowPrice: number | null
  currency: string
  duration: string | null
  errorKey: EbayErrorKey | null
  updatedAt: string
}

export type ChannelsState = {
  /** Le mode du serveur : mock (faux eBay), sandbox ou production. */
  ebayEnv: EbayEnv
  /** Compte eBay relié dans CE mode (un compte relié en mode test ne vaut pas en production). */
  ebayConnected: boolean
  listings: ChannelListingView[]
}

type AccountRow = {
  id: string
  environment: EbayEnv
  access_token: string
  refresh_token: string
  expires_at: string
  fulfillment_policy_id: string | null
  payment_policy_id: string | null
  return_policy_id: string | null
  merchant_location_key: string | null
}

const tokenContext = (userId: string, kind: 'access' | 'refresh') => `channel_accounts:${userId}:ebay:${kind}`

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v))

/** Le détail gardé dans last_error : les codes et messages d'eBay, jamais de jeton. */
function errorDetail(e: unknown): { text: string; key: EbayErrorKey } {
  if (e instanceof EbayApiError) {
    return {
      key: ebayErrorKey(e.errorIds, e.status),
      text: JSON.stringify({ call: e.call, status: e.status, errors: e.errors.map(x => ({ errorId: x.errorId, message: x.message, longMessage: x.longMessage })) }).slice(0, 4000),
    }
  }
  return { key: 'generic', text: (e instanceof Error ? e.message : String(e)).slice(0, 1000) }
}

const keyFromStored = (lastError: string | null): EbayErrorKey | null => {
  if (!lastError) return null
  try {
    const parsed = JSON.parse(lastError)
    return ebayErrorKey((parsed.errors ?? []).map((x: { errorId: number }) => Number(x.errorId)), parsed.status)
  } catch {
    return 'generic'
  }
}

export async function loadChannels({ admin, userId }: Ctx, objectId: string, env: EbayEnv): Promise<ChannelsState> {
  const [{ data: account }, { data: rows }] = await Promise.all([
    admin.from('channel_accounts').select('environment').eq('user_id', userId).eq('channel', 'ebay').maybeSingle(),
    admin.from('channel_listings')
      .select('channel, environment, format, status, url, external_listing_id, start_price, reserve_price, buy_now_price, currency, duration, last_error, updated_at')
      .eq('user_id', userId).eq('object_id', objectId).in('channel', ['ebay', 'nextdoor']).order('updated_at', { ascending: false }),
  ])
  return {
    ebayEnv: env,
    ebayConnected: account?.environment === env,
    listings: (rows ?? []).map(r => ({
      channel: r.channel,
      environment: r.environment,
      format: r.format,
      status: r.status,
      url: r.url,
      externalListingId: r.external_listing_id,
      startPrice: num(r.start_price),
      reservePrice: num(r.reserve_price),
      buyNowPrice: num(r.buy_now_price),
      currency: r.currency,
      duration: r.duration,
      errorKey: r.status === 'error' ? keyFromStored(r.last_error) : null,
      updatedAt: r.updated_at,
    })),
  }
}

/** Relie le compte eBay : jetons chiffrés, politiques et emplacement prêts. */
export async function connectEbay(
  { admin, userId }: Ctx, client: EbayClient, tokens: EbayTokens, where: { city: string; postalCode: string },
): Promise<{ ok: true } | { ok: false; errorKey: EbayErrorKey }> {
  if (!tokens.refreshToken) return { ok: false, errorKey: 'auth' }
  let setup: SellerSetup
  try {
    setup = await setupSeller(client, tokens.accessToken, userId, where)
  } catch (e) {
    const { key, text } = errorDetail(e)
    console.error('channels/connectEbay', text)
    return { ok: false, errorKey: key }
  }
  const { error } = await admin.from('channel_accounts').upsert({
    user_id: userId,
    channel: 'ebay',
    environment: client.env,
    access_token: sealToken(tokenContext(userId, 'access'), tokens.accessToken),
    refresh_token: sealToken(tokenContext(userId, 'refresh'), tokens.refreshToken),
    expires_at: tokens.expiresAt,
    refresh_expires_at: tokens.refreshExpiresAt ?? null,
    marketplace_id: 'EBAY_FR',
    fulfillment_policy_id: setup.policies.fulfillmentPolicyId,
    payment_policy_id: setup.policies.paymentPolicyId,
    return_policy_id: setup.policies.returnPolicyId,
    merchant_location_key: setup.merchantLocationKey,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id,channel' })
  if (error) {
    console.error('channels/connectEbay', error.message)
    return { ok: false, errorKey: 'generic' }
  }
  return { ok: true }
}

/** Déconnexion : la ligne, donc les jetons, est effacée (RGPD). Les diffusions restent dans l'historique. */
export async function disconnectEbay({ admin, userId }: Ctx): Promise<boolean> {
  const { error } = await admin.from('channel_accounts').delete().eq('user_id', userId).eq('channel', 'ebay')
  return !error
}

/** Un jeton d'accès valable, rafraîchi au besoin, et ce qu'il faut pour publier. */
async function sellerSession({ admin, userId }: Ctx, client: EbayClient): Promise<{ accessToken: string; seller: SellerSetup } | null> {
  const { data } = await admin.from('channel_accounts')
    .select('id, environment, access_token, refresh_token, expires_at, fulfillment_policy_id, payment_policy_id, return_policy_id, merchant_location_key')
    .eq('user_id', userId).eq('channel', 'ebay').maybeSingle()
  const row = data as AccountRow | null
  if (!row || row.environment !== client.env || !row.merchant_location_key) return null
  let accessToken = openToken(tokenContext(userId, 'access'), row.access_token)
  if (!accessToken || new Date(row.expires_at).getTime() - Date.now() < REFRESH_MARGIN_MS) {
    const refresh = openToken(tokenContext(userId, 'refresh'), row.refresh_token)
    if (!refresh) return null
    const fresh = await client.refreshToken(refresh)
    accessToken = fresh.accessToken
    await admin.from('channel_accounts').update({
      access_token: sealToken(tokenContext(userId, 'access'), fresh.accessToken),
      ...(fresh.refreshToken ? { refresh_token: sealToken(tokenContext(userId, 'refresh'), fresh.refreshToken) } : {}),
      expires_at: fresh.expiresAt,
      updated_at: new Date().toISOString(),
    }).eq('id', row.id)
  }
  return {
    accessToken,
    seller: {
      policies: {
        fulfillmentPolicyId: row.fulfillment_policy_id,
        paymentPolicyId: row.payment_policy_id,
        returnPolicyId: row.return_policy_id,
      },
      merchantLocationKey: row.merchant_location_key,
    },
  }
}

export async function suggestCategories(client: EbayClient, query: string): Promise<EbayCategory[]> {
  return client.suggestCategory(query.replace(/\s+/g, ' ').trim().slice(0, 350))
}

export type PublishResult =
  | { ok: true; listing: ChannelListingView }
  | { ok: false; error: 'NOT_FOUND' | 'NOT_AVAILABLE' | 'NOT_CONNECTED' | 'NO_PHOTO'; errorKey?: undefined }
  | { ok: false; error: 'EBAY'; errorKey: EbayErrorKey }

export async function publishObjectOnEbay(ctx: Ctx, client: EbayClient, objectId: string, form: EbayForm): Promise<PublishResult> {
  const { admin, userId } = ctx
  const [{ data: object }, { data: images }, { data: previous }] = await Promise.all([
    admin.from('objects').select('id, title, description, attributes, status').eq('id', objectId).eq('user_id', userId).maybeSingle(),
    admin.from('object_images').select('storage_path').eq('object_id', objectId).eq('user_id', userId).order('position'),
    admin.from('channel_listings').select('offer_id, status, environment').eq('object_id', objectId).eq('user_id', userId).eq('channel', 'ebay').maybeSingle(),
  ])
  if (!object) return { ok: false, error: 'NOT_FOUND' }
  if (['sold', 'given', 'lost'].includes(object.status ?? '')) return { ok: false, error: 'NOT_AVAILABLE' }
  if (previous?.status === 'published' && previous.environment === client.env) return { ok: false, error: 'NOT_AVAILABLE' }

  // Réservé, aux enchères ou en cours de paiement dans Tiroir : pas d'annonce eBay par-dessus.
  const { isPromised } = await import('../saleLock')
  const { shareAuctionBadges } = await import('../auctionServer')
  if (client.env !== 'mock' && (await isPromised(admin, objectId) || (await shareAuctionBadges(admin, userId, [objectId]))[objectId])) {
    return { ok: false, error: 'NOT_AVAILABLE' }
  }

  const paths = (images ?? []).map(i => i.storage_path as string).filter(Boolean)
  if (!paths.length) return { ok: false, error: 'NO_PHOTO' }
  const { data: signed } = await admin.storage.from('object-images').createSignedUrls(paths, PHOTO_URL_TTL)
  const photoUrls = (signed ?? []).map(s => s.signedUrl).filter((u): u is string => !!u)
  if (!photoUrls.length) return { ok: false, error: 'NO_PHOTO' }

  let session: Awaited<ReturnType<typeof sellerSession>>
  try {
    session = await sellerSession(ctx, client)
  } catch (e) {
    console.error('channels/publish', errorDetail(e).text)
    return { ok: false, error: 'NOT_CONNECTED' }
  }
  if (!session) return { ok: false, error: 'NOT_CONNECTED' }

  const now = new Date().toISOString()
  const base = {
    object_id: objectId,
    user_id: userId,
    channel: 'ebay',
    environment: client.env,
    format: form.format,
    sku: `tiroir-${objectId}`,
    start_price: form.format === 'AUCTION' ? form.startPrice : form.price,
    reserve_price: form.format === 'AUCTION' ? form.reservePrice : null,
    buy_now_price: form.format === 'AUCTION' ? form.buyNowPrice : null,
    currency: 'EUR',
    duration: form.format === 'AUCTION' ? `DAYS_${form.days}` : 'GTC',
    updated_at: now,
  }
  // Une offre d'un autre mode (test → production) ne se réutilise pas.
  let offerId: string | null = previous?.environment === client.env ? previous?.offer_id ?? null : null
  try {
    const pub = await publishOnEbay(client, session.accessToken, {
      id: objectId, title: object.title, description: object.description, attributes: object.attributes, photoUrls,
    }, form, session.seller, offerId, async id => {
      offerId = id
      await admin.from('channel_listings').upsert({ ...base, offer_id: id, status: 'draft', last_error: null }, { onConflict: 'object_id,channel' })
    })
    const { error } = await admin.from('channel_listings').upsert({
      ...base, offer_id: pub.offerId, external_listing_id: pub.listingId, url: pub.url,
      status: 'published', last_error: null, published_at: now, ended_at: null,
    }, { onConflict: 'object_id,channel' })
    if (error) console.error('channels/publish', error.message)
    // Une vraie annonce met l'objet « En vente » ; une annonce de test, non.
    if (client.env !== 'mock') {
      await admin.from('objects')
        .update({ status: 'for_sale', listing_platform: 'ebay', listed_at: now, sold_at: null, sold_price: null })
        .eq('id', objectId).eq('user_id', userId)
    }
    const state = await loadChannels(ctx, objectId, client.env)
    return { ok: true, listing: state.listings.find(l => l.channel === 'ebay')! }
  } catch (e) {
    const { key, text } = errorDetail(e)
    console.error('channels/publish', text)
    await admin.from('channel_listings').upsert({ ...base, offer_id: offerId, status: 'error', last_error: text }, { onConflict: 'object_id,channel' })
    return { ok: false, error: 'EBAY', errorKey: key }
  }
}

/**
 * Objet vendu, donné ou perdu (vente privée Tiroir comprise) : retirer
 * l'annonce eBay, pour éviter une double vente. Au mieux : une panne
 * d'eBay ne bloque jamais le changement de statut, elle est notée.
 */
export async function withdrawEbayFor(ctx: Ctx, client: EbayClient, objectIds: string[]): Promise<number> {
  if (!objectIds.length) return 0
  const { admin, userId } = ctx
  const { data: rows } = await admin.from('channel_listings')
    .select('id, offer_id, environment')
    .eq('user_id', userId).eq('channel', 'ebay').eq('status', 'published').in('object_id', objectIds)
  const live = (rows ?? []).filter(r => r.offer_id && r.environment === client.env)
  if (!live.length) return 0
  let session: Awaited<ReturnType<typeof sellerSession>> = null
  try {
    session = await sellerSession(ctx, client)
  } catch (e) {
    console.error('channels/withdraw', errorDetail(e).text)
  }
  let done = 0
  for (const r of live) {
    const now = new Date().toISOString()
    try {
      if (!session) throw new Error('NOT_CONNECTED')
      await client.withdrawOffer(session.accessToken, r.offer_id!)
      await admin.from('channel_listings').update({ status: 'ended', ended_at: now, updated_at: now, last_error: null }).eq('id', r.id)
      done++
    } catch (e) {
      const { text } = errorDetail(e)
      console.error('channels/withdraw', text)
      await admin.from('channel_listings').update({ last_error: `withdraw: ${text}`.slice(0, 4000), updated_at: now }).eq('id', r.id)
    }
  }
  return done
}

/** Clic sur « Partager sur Nextdoor » : la diffusion est notée publiée (le membre valide sur Nextdoor). */
export async function recordNextdoorShare({ admin, userId }: Ctx, objectId: string): Promise<boolean> {
  const { data: object } = await admin.from('objects').select('id').eq('id', objectId).eq('user_id', userId).maybeSingle()
  if (!object) return false
  const now = new Date().toISOString()
  const { error } = await admin.from('channel_listings').upsert({
    object_id: objectId, user_id: userId, channel: 'nextdoor', environment: 'production', format: 'SHARE',
    status: 'published', published_at: now, updated_at: now, last_error: null,
  }, { onConflict: 'object_id,channel' })
  return !error
}

/** Statuts qui ferment toute annonce ailleurs. */
export const GONE_STATUSES = ['sold', 'given', 'lost']

/**
 * Retrait après un changement de statut, sans jamais faire échouer
 * l'appelant (client eBay mal réglé, table absente…).
 */
export async function withdrawAfterStatus(ctx: Ctx, objectIds: string[], makeClient: () => EbayClient): Promise<void> {
  try {
    const { data } = await ctx.admin.from('channel_listings').select('object_id')
      .eq('user_id', ctx.userId).eq('channel', 'ebay').eq('status', 'published').in('object_id', objectIds).limit(1)
    if (!data?.length) return
    await withdrawEbayFor(ctx, makeClient(), objectIds)
  } catch (e) {
    console.error('channels/withdrawAfterStatus', e instanceof Error ? e.message : 'failed')
  }
}
