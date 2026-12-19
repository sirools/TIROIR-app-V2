import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, test } from 'vitest'
import { canOffer, isSaleShare, saleHref } from '../lib/shareSale'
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
    expect(share).toContain('saleShare: isSaleShare(link.options)')
    expect(object).toContain('canOffer(object, isSaleShare(link.options))')
  })
})
