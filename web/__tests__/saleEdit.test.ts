import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { editableFields, parseSaleEdit, saleEditPatch } from '../lib/saleEdit'

describe('Fiche de vente modifiable en direct (lib/saleEdit)', () => {
  it('lit un champ et sa valeur', () => {
    expect(parseSaleEdit({ field: 'title', value: '  Veste  ' })).toEqual({ field: 'title', value: 'Veste' })
    expect(parseSaleEdit({ field: 'price', value: '180,50' })).toEqual({ field: 'price', value: 180.5 })
    expect(parseSaleEdit({ field: 'price', value: '' })).toEqual({ field: 'price', value: null })
    expect(parseSaleEdit({ field: 'price', value: '-3' })).toBe('INVALID_PRICE')
    expect(parseSaleEdit({ field: 'title', value: '' })).toBe('EMPTY_TITLE')
    expect(parseSaleEdit({ field: 'purchase_price', value: '10' })).toBe('INVALID_INPUT')
  })

  it('fige le prix et l’état pendant une enchère ou une offre acceptée, tout sur une pièce vendue', () => {
    expect(editableFields({ status: 'for_sale', inAuction: false, reserved: false })).toEqual(['title', 'description', 'price', 'condition'])
    expect(editableFields({ status: 'for_sale', inAuction: true, reserved: false })).toEqual(['title', 'description'])
    expect(editableFields({ status: 'for_sale', inAuction: false, reserved: true })).toEqual(['title', 'description'])
    expect(editableFields({ status: 'sold', inAuction: false, reserved: false })).toEqual([])
  })

  it('écrit le prix de la pièce entière, et le lot quand il y en a plusieurs', () => {
    expect(saleEditPatch({ quantity: 1, attributes: null }, { field: 'price', value: 180 })).toEqual({ sale_price: 180, sale_price_lot: null })
    expect(saleEditPatch({ quantity: 3, attributes: null }, { field: 'price', value: 90 })).toEqual({ sale_price_lot: 90, sale_price: 30 })
    expect(saleEditPatch({ quantity: 1, attributes: null }, { field: 'price', value: null })).toEqual({ sale_price: null, sale_price_lot: null })
  })

  it('range l’état dans l’attribut existant, sans toucher aux autres', () => {
    expect(saleEditPatch({ quantity: 1, attributes: { Marque: 'Sézane', état: 'Bon' } }, { field: 'condition', value: 'Très bon' }))
      .toEqual({ attributes: { Marque: 'Sézane', état: 'Très bon' } })
    expect(saleEditPatch({ quantity: 1, attributes: { Marque: 'Sézane' } }, { field: 'condition', value: 'Neuf' }))
      .toEqual({ attributes: { Marque: 'Sézane', État: 'Neuf' } })
  })

  it('l’API relit l’état côté serveur et ne touche que l’objet du compte', () => {
    const api = readFileSync(join(__dirname, '../pages/api/objects/sale-edit.ts'), 'utf8')
    expect(api).toContain(".eq('user_id', user.id)")
    expect(api).toContain('shareAuctionBadges(admin, user.id, [objectId])')
    expect(api).toContain("res.status(409).json({ error: 'LOCKED' })")
  })
})

describe('Vue acheteur du vendeur : aucun outil de vendeur', () => {
  const page = readFileSync(join(__dirname, '../pages/s/[token]/[objectId]/vente.tsx'), 'utf8')
  it('photos, partage, « Où sont tes acheteurs ? » et actions seulement en vue vendeur', () => {
    expect(page).toContain("const ownerTools = viewer === 'owner' && mode === 'seller'")
    expect(page).toContain('{ownerTools && <div className="photo-tools">')
    expect(page).toContain('(ownerTools || (viewer !== \'owner\' && advice))')
    expect(page).toContain('{!sheet.sold && ownerTools && offersLive && (')
  })
})
