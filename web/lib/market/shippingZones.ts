// Zones d'envoi des ventes de Tiroir : France, Europe, reste du monde. Le
// vendeur fixe un port par zone ; l'acheteur choisit la sienne avant de payer,
// et la page de paiement Stripe n'accepte une adresse que dans les pays de
// cette zone (shipping_address_collection.allowed_countries).

export type ShipZone = 'fr' | 'eu' | 'world'
export const SHIP_ZONES: ShipZone[] = ['fr', 'eu', 'world']

/** France métropolitaine et Monaco (même réseau postal). */
const FRANCE = ['FR', 'MC']

/**
 * Europe : l'Union européenne (hors France), puis le reste du continent
 * (Royaume-Uni, Suisse, Norvège, Balkans…). Hors UE, l'envoi demande une
 * déclaration en douane : c'est au vendeur d'en tenir compte dans son port.
 */
const EUROPE = [
  'AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'GR', 'HR', 'HU', 'IE',
  'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK',
  'AD', 'AL', 'BA', 'CH', 'FO', 'GB', 'GG', 'GI', 'IM', 'IS', 'JE', 'LI', 'MD',
  'ME', 'MK', 'NO', 'RS', 'SM', 'UA', 'VA', 'XK',
]

/**
 * Pays acceptés par Stripe pour une adresse de livraison (liste de l'API
 * Checkout), sans les pays sous sanctions de l'Union européenne (Russie,
 * Biélorussie) ni le code inconnu ZZ. Les outre-mer français sont dans le
 * reste du monde : ils sont hors du territoire douanier de l'Union.
 */
const STRIPE_SHIPPING = [
  'AC', 'AD', 'AE', 'AF', 'AG', 'AI', 'AL', 'AM', 'AO', 'AQ', 'AR', 'AT', 'AU', 'AW', 'AX', 'AZ',
  'BA', 'BB', 'BD', 'BE', 'BF', 'BG', 'BH', 'BI', 'BJ', 'BL', 'BM', 'BN', 'BO', 'BQ', 'BR', 'BS',
  'BT', 'BV', 'BW', 'BZ', 'CA', 'CD', 'CF', 'CG', 'CH', 'CI', 'CK', 'CL', 'CM', 'CN', 'CO',
  'CR', 'CV', 'CW', 'CY', 'CZ', 'DE', 'DJ', 'DK', 'DM', 'DO', 'DZ', 'EC', 'EE', 'EG', 'EH', 'ER',
  'ES', 'ET', 'FI', 'FJ', 'FK', 'FO', 'FR', 'GA', 'GB', 'GD', 'GE', 'GF', 'GG', 'GH', 'GI', 'GL',
  'GM', 'GN', 'GP', 'GQ', 'GR', 'GS', 'GT', 'GU', 'GW', 'GY', 'HK', 'HN', 'HR', 'HT', 'HU', 'ID',
  'IE', 'IL', 'IM', 'IN', 'IO', 'IQ', 'IS', 'IT', 'JE', 'JM', 'JO', 'JP', 'KE', 'KG', 'KH', 'KI',
  'KM', 'KN', 'KR', 'KW', 'KY', 'KZ', 'LA', 'LB', 'LC', 'LI', 'LK', 'LR', 'LS', 'LT', 'LU', 'LV',
  'LY', 'MA', 'MC', 'MD', 'ME', 'MF', 'MG', 'MK', 'ML', 'MM', 'MN', 'MO', 'MQ', 'MR', 'MS', 'MT',
  'MU', 'MV', 'MW', 'MX', 'MY', 'MZ', 'NA', 'NC', 'NE', 'NG', 'NI', 'NL', 'NO', 'NP', 'NR', 'NU',
  'NZ', 'OM', 'PA', 'PE', 'PF', 'PG', 'PH', 'PK', 'PL', 'PM', 'PN', 'PR', 'PS', 'PT', 'PY', 'QA',
  'RE', 'RO', 'RS', 'RW', 'SA', 'SB', 'SC', 'SE', 'SG', 'SH', 'SI', 'SJ', 'SK', 'SL', 'SM',
  'SN', 'SO', 'SR', 'SS', 'ST', 'SV', 'SX', 'SZ', 'TA', 'TC', 'TD', 'TF', 'TG', 'TH', 'TJ', 'TK',
  'TL', 'TM', 'TN', 'TO', 'TR', 'TT', 'TV', 'TW', 'TZ', 'UA', 'UG', 'US', 'UY', 'UZ', 'VA', 'VC',
  'VE', 'VG', 'VN', 'VU', 'WF', 'WS', 'XK', 'YE', 'YT', 'ZA', 'ZM', 'ZW',
]

const inEurope = new Set([...FRANCE, ...EUROPE])

export const ZONE_COUNTRIES: Record<ShipZone, string[]> = {
  fr: FRANCE,
  eu: EUROPE,
  world: STRIPE_SHIPPING.filter(c => !inEurope.has(c)),
}

/** Zone d'un pays (code ISO à deux lettres), ou null si on n'y envoie pas. */
export function zoneOfCountry(country: string): ShipZone | null {
  const c = country.toUpperCase()
  return SHIP_ZONES.find(z => ZONE_COUNTRIES[z].includes(c)) ?? null
}

/** Port fixé par le vendeur, zone par zone (null : pas d'envoi dans la zone). */
export type ShippingRates = Record<ShipZone, number | null>
export const NO_SHIPPING: ShippingRates = { fr: null, eu: null, world: null }

/** Le vendeur envoie-t-il quelque part ? */
export const shipsAnywhere = (r: ShippingRates) => SHIP_ZONES.some(z => r[z] !== null)
