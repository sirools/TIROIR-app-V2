import { describe, expect, it } from 'vitest'
import {
  BRIDGES, BRIDGE_URLS, bridgeAllowed, bridgeOf, bridgeStateOf, isBridge, listingText, onOtherPlatform, parseBridgePrice,
} from '../lib/bridges'
import { canOffer } from '../lib/shareSale'
import { likeable } from '../lib/likes'
import { planShareAuctions } from '../lib/shareAuctions'

const forSale = (platform: string | null) => ({ status: 'for_sale', listing_platform: platform })

describe('Ponts vers les autres plateformes : jamais deux ventes à la fois', () => {
  it('connaît les quatre plateformes, et elles respectent le format de listing_platform', () => {
    expect(BRIDGES).toEqual(['vinted', 'vestiaire_collective', 'selency', 'reverb'])
    for (const b of BRIDGES) {
      expect(b).toMatch(/^[a-z0-9_]{2,32}$/)
      expect(BRIDGE_URLS[b]).toMatch(/^https:\/\//)
    }
    expect(isBridge('vinted')).toBe(true)
    expect(isBridge('leboncoin')).toBe(false)
    expect(isBridge(null)).toBe(false)
  })

  it('bloque les ponts tant que la pièce est aux enchères ou adjugée', () => {
    expect(bridgeStateOf(forSale('tiroir_encheres'), { sold: false })).toBe('auction')
    expect(bridgeStateOf(forSale('tiroir_encheres'), {})).toBe('auction')
    expect(bridgeStateOf(forSale('tiroir_encheres'), { sold: true })).toBe('awarded')
    expect(bridgeAllowed('auction', 'list')).toBe(false)
    expect(bridgeAllowed('awarded', 'list')).toBe(false)
  })

  it('ouvre les ponts aux invendues, et seulement à elles', () => {
    expect(bridgeStateOf(forSale('tiroir_encheres'), null)).toBe('ready')
    expect(bridgeAllowed('ready', 'list')).toBe(true)
    expect(bridgeAllowed('ready', 'sold')).toBe(false)
    expect(bridgeAllowed('ready', 'withdraw')).toBe(false)
  })

  it('une pièce en ligne ailleurs se déclare vendue ou se retire, sans repartir sur une autre plateforme', () => {
    for (const b of BRIDGES) {
      expect(bridgeOf(forSale(b))).toBe(b)
      expect(bridgeStateOf(forSale(b), null)).toBe('listed')
    }
    expect(bridgeAllowed('listed', 'sold')).toBe(true)
    expect(bridgeAllowed('listed', 'withdraw')).toBe(true)
    expect(bridgeAllowed('listed', 'list')).toBe(false)
  })

  it('une pièce vendue, donnée ou perdue sort de la surveillance', () => {
    for (const status of ['sold', 'given', 'lost']) {
      const state = bridgeStateOf({ status, listing_platform: 'vestiaire_collective' }, null)
      expect(state).toBe('gone')
      expect(bridgeOf({ status, listing_platform: 'vinted' })).toBeNull()
      expect(bridgeAllowed(state, 'list')).toBe(false)
      expect(bridgeAllowed(state, 'sold')).toBe(false)
    }
  })

  it('en vente ailleurs : plus d’offre, plus de « j’aime », plus d’enchère dans Tiroir', () => {
    for (const b of BRIDGES) {
      const v = { id: 'a', title: 'Veste', quantity: 1, sale_price: 80, sale_price_lot: null, ...forSale(b) }
      expect(onOtherPlatform(v)).toBe(true)
      expect(canOffer(v, true)).toBe(false)
      expect(likeable(v, true, false)).toBe(false)
      const plan = planShareAuctions([v], new Set(), { percent: 70, reserveAtSalePrice: false, fallbackStart: null, days: 7, endsAt: null } as never)
      expect(plan.create).toHaveLength(0)
      expect(plan.skipped).toEqual([{ id: 'a', reason: 'unavailable' }])
    }
    // Une annonce Leboncoin préparée ne change rien : seuls les ponts sont surveillés ici.
    expect(canOffer(forSale('leboncoin'), true)).toBe(true)
  })

  it('lit un prix fixe raisonnable', () => {
    expect(parseBridgePrice('45')).toBe(45)
    expect(parseBridgePrice('45,50 €')).toBe(45.5)
    expect(parseBridgePrice(120)).toBe(120)
    expect(parseBridgePrice('0')).toBeNull()
    expect(parseBridgePrice('abc')).toBeNull()
    expect(parseBridgePrice('100001')).toBeNull()
  })

  it('prépare le texte de l’annonce : titre, description, détails, prix', () => {
    expect(listingText({
      title: ' Veste North Face ', description: 'Coupe-vent léger.', details: ['Marque : The North Face', ' ', 'Taille : M'], priceLine: 'Prix : 60 €',
    })).toBe('Veste North Face\n\nCoupe-vent léger.\n\nMarque : The North Face\nTaille : M\n\nPrix : 60 €')
    expect(listingText({ title: 'Veste', description: null, details: [], priceLine: null })).toBe('Veste')
  })
})
