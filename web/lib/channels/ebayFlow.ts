// Vendre ailleurs — les parcours eBay, sans base de données : ce que Tiroir
// demande à eBay, dans l'ordre. Testés de bout en bout sur le faux eBay
// (web/__tests__/channelsEbay.test.ts) ; la base est l'affaire de server.ts.
import type { EbayClient, EbayLocation, EbayPolicies } from './ebayClient'
import { locationKeyFor, skuFor, toInventoryItem, toOffer, type EbayForm, type ObjectForEbay } from './ebayMapping'

export type SellerSetup = { policies: EbayPolicies; merchantLocationKey: string }

/** Ville et code postal de l'emplacement d'inventaire (France métropolitaine et DOM). */
export function parseLocation(city: unknown, postalCode: unknown): { city: string; postalCode: string } | null {
  const c = typeof city === 'string' ? city.replace(/\s+/g, ' ').trim() : ''
  const p = typeof postalCode === 'string' ? postalCode.replace(/\s/g, '') : ''
  if (!c || c.length > 80 || !/^\d{5}$/.test(p)) return null
  return { city: c, postalCode: p }
}

/**
 * Après la connexion : lire les politiques du vendeur sur EBAY_FR, créer
 * celles qui manquent, puis l'emplacement d'inventaire.
 */
export async function setupSeller(
  client: EbayClient, accessToken: string, userId: string, where: { city: string; postalCode: string },
): Promise<SellerSetup> {
  const found = await client.getPolicies(accessToken)
  const complete = found.fulfillmentPolicyId && found.paymentPolicyId && found.returnPolicyId
  const policies = complete ? found : await client.createPolicies(accessToken, found)
  const merchantLocationKey = locationKeyFor(userId)
  const location: EbayLocation = {
    location: { address: { city: where.city, postalCode: where.postalCode, country: 'FR' } },
    locationTypes: ['WAREHOUSE'],
    merchantLocationStatus: 'ENABLED',
    name: `Tiroir — ${where.city}`,
  }
  await client.createInventoryLocation(accessToken, merchantLocationKey, location)
  return { policies, merchantLocationKey }
}

export type Publication = { sku: string; offerId: string; listingId: string; url: string }

/**
 * Publier : inventory item, offre (créée, ou mise à jour si elle existe
 * déjà pour ce sku), puis publishOffer. `onOffer` reçoit l'offre dès sa
 * création, pour qu'une publication refusée garde son offer_id.
 */
export async function publishOnEbay(
  client: EbayClient,
  accessToken: string,
  object: ObjectForEbay,
  form: EbayForm,
  seller: SellerSetup,
  existingOfferId: string | null,
  onOffer?: (offerId: string) => Promise<void> | void,
): Promise<Publication> {
  const sku = skuFor(object.id)
  await client.upsertInventoryItem(accessToken, sku, toInventoryItem(object, form))
  const offer = toOffer(object, form, seller)
  let offerId = existingOfferId
  if (offerId) await client.updateOffer(accessToken, offerId, offer)
  else offerId = (await client.createOffer(accessToken, offer)).offerId
  await onOffer?.(offerId)
  const { listingId } = await client.publishOffer(accessToken, offerId)
  return { sku, offerId, listingId, url: client.listingUrl(listingId) }
}
