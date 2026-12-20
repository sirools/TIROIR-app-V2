import { describe, expect, it } from 'vitest'
import { onVinted, parseVintedPrice, vintedAllowed, vintedStateOf, vintedText } from '../lib/vinted'
import { canOffer } from '../lib/shareSale'
import { likeable } from '../lib/likes'
import { planShareAuctions } from '../lib/shareAuctions'

const forSale = (platform: string | null) => ({ status: 'for_sale', listing_platform: platform })

describe('Surveillance Vinted : jamais deux ventes à la fois', () => {
  it('bloque Vinted tant que la pièce est aux enchères ou adjugée', () => {
    expect(vintedStateOf(forSale('tiroir_encheres'), { sold: false })).toBe('auction')
    expect(vintedStateOf(forSale('tiroir_encheres'), {})).toBe('auction')
    expect(vintedStateOf(forSale('tiroir_encheres'), { sold: true })).toBe('awarded')
    expect(vintedAllowed('auction', 'list')).toBe(false)
    expect(vintedAllowed('awarded', 'list')).toBe(false)
  })

  it('ouvre Vinted aux invendues, et seulement à elles', () => {
    expect(vintedStateOf(forSale('tiroir_encheres'), null)).toBe('ready')
    expect(vintedAllowed('ready', 'list')).toBe(true)
    expect(vintedAllowed('ready', 'sold')).toBe(false)
    expect(vintedAllowed('ready', 'withdraw')).toBe(false)
  })

  it('une pièce sur Vinted se déclare vendue ou se retire, sans repartir en ligne', () => {
    expect(vintedStateOf(forSale('vinted'), null)).toBe('listed')
    expect(vintedAllowed('listed', 'sold')).toBe(true)
    expect(vintedAllowed('listed', 'withdraw')).toBe(true)
    expect(vintedAllowed('listed', 'list')).toBe(false)
  })

  it('une pièce vendue, donnée ou perdue sort de la surveillance', () => {
    for (const status of ['sold', 'given', 'lost']) {
      const state = vintedStateOf({ status, listing_platform: 'vinted' }, null)
      expect(state).toBe('gone')
      expect(vintedAllowed(state, 'list')).toBe(false)
      expect(vintedAllowed(state, 'sold')).toBe(false)
    }
  })

  it('sur Vinted : plus d’offre, plus de « j’aime », plus d’enchère dans Tiroir', () => {
    const v = { id: 'a', title: 'Veste', quantity: 1, sale_price: 80, sale_price_lot: null, ...forSale('vinted') }
    expect(onVinted(v)).toBe(true)
    expect(canOffer(v, true)).toBe(false)
    expect(likeable(v, true, false)).toBe(false)
    const plan = planShareAuctions([v], new Set(), { percent: 70, reserveAtSalePrice: false, fallbackStart: null, days: 7, endsAt: null } as never)
    expect(plan.create).toHaveLength(0)
    expect(plan.skipped).toEqual([{ id: 'a', reason: 'unavailable' }])
    // Une annonce Leboncoin préparée ne change rien : seul Vinted est surveillé ici.
    expect(canOffer(forSale('leboncoin'), true)).toBe(true)
  })

  it('lit un prix fixe raisonnable', () => {
    expect(parseVintedPrice('45')).toBe(45)
    expect(parseVintedPrice('45,50 €')).toBe(45.5)
    expect(parseVintedPrice(120)).toBe(120)
    expect(parseVintedPrice('0')).toBeNull()
    expect(parseVintedPrice('abc')).toBeNull()
    expect(parseVintedPrice('100001')).toBeNull()
  })

  it('prépare le texte de l’annonce : titre, description, détails, prix', () => {
    expect(vintedText({
      title: ' Veste North Face ', description: 'Coupe-vent léger.', details: ['Marque : The North Face', ' ', 'Taille : M'], priceLine: 'Prix : 60 €',
    })).toBe('Veste North Face\n\nCoupe-vent léger.\n\nMarque : The North Face\nTaille : M\n\nPrix : 60 €')
    expect(vintedText({ title: 'Veste', description: null, details: [], priceLine: null })).toBe('Veste')
  })
})
