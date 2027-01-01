import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, test } from 'vitest'
import { BUYER_MONEY_COLUMNS, buyerAttributes, buyerFields, canOffer, isSaleShare, managesShare, saleHref } from '../lib/shareSale'
import { mergeShareOptions, publicShareOptions } from '../lib/shareSettings'

describe('« Faire une offre » depuis un partage', () => {
  test('partage de vente : tout objet non vendu', () => {
    for (const status of ['owned', 'stored', 'for_sale', null]) expect(canOffer({ status }, true)).toBe(true)
    for (const status of ['sold', 'given', 'lost']) expect(canOffer({ status }, true)).toBe(false)
  })

  test('partage ordinaire : seulement les objets « en vente »', () => {
    expect(canOffer({ status: 'for_sale' }, false)).toBe(true)
    for (const status of ['owned', 'stored', 'sold', null]) expect(canOffer({ status }, false)).toBe(false)
  })

  test('réglage lu strictement', () => {
    expect(isSaleShare({ sale_mode: true })).toBe(true)
    for (const o of [null, undefined, {}, { sale_mode: 'true' }, { sale_mode: 1 }]) expect(isSaleShare(o as never)).toBe(false)
    expect(saleHref('281p2n6r', 'abc')).toBe('/s/281p2n6r/abc/vente')
  })

  test('réglage enregistré, retiré, ou laissé tel quel', () => {
    const on = mergeShareOptions({ password_protected: false }, { isPrivate: false, saleMode: true })
    expect(on.ok && on.options.sale_mode).toBe(true)
    const kept = mergeShareOptions({ sale_mode: true }, { isPrivate: false })
    expect(kept.ok && kept.options.sale_mode).toBe(true)
    const off = mergeShareOptions({ sale_mode: true }, { isPrivate: false, saleMode: false })
    expect(off.ok && 'sale_mode' in off.options).toBe(false)
    expect(publicShareOptions({ sale_mode: true }).sale_mode).toBe(true)
    expect(publicShareOptions(null).sale_mode).toBe(false)
  })

  test('les pages passent par lib/shareSale', () => {
    const share = readFileSync(join(__dirname, '../pages/s/[token].tsx'), 'utf8')
    const object = readFileSync(join(__dirname, '../pages/s/[token]/[objectId].tsx'), 'utf8')
    expect(share).toContain('const saleShare = isSaleShare(link.options)')
    expect(object).toContain('canOffer(object, isSaleShare(link.options))')
  })
})

describe('le lien d’une vente montre la vue acheteur', () => {
  test('le vendeur voit sa vente comme un acheteur, sauf par ?gerer=1', () => {
    expect(managesShare(true, true, undefined)).toBe(false)
    expect(managesShare(true, true, '1')).toBe(true)
  })

  test('?gerer=1 ne donne rien à un autre compte ni à un visiteur', () => {
    for (const sale of [true, false]) expect(managesShare(sale, false, '1')).toBe(false)
  })

  test('partage ordinaire : rien ne change pour son propriétaire', () => {
    expect(managesShare(false, true, undefined)).toBe(true)
  })

  test('un acheteur ne reçoit ni prix d’achat, ni estimation, ni emplacement, ni numéro de série', () => {
    for (const c of ['purchase_price', 'purchase_date', 'market_value', 'user_value', 'deposit_amount']) expect(BUYER_MONEY_COLUMNS).not.toContain(c)
    expect(buyerFields({ values: true, location: true, insurance: true })).toEqual({ values: true, location: false, insurance: false })
    expect(buyerAttributes({ brand: 'X', taille: 'M', serial_number: '1', 'n_srie': '2', estimated_value: 3, "Prix d'achat": 4 })).toEqual({ brand: 'X', taille: 'M' })
    expect(buyerAttributes(null)).toBe(null)
  })
})
