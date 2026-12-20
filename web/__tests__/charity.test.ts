import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CHARITY, donationFor } from '../lib/charity'

const read = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8')

describe('Don à La Cravate Solidaire (prototype)', () => {
  it('paliers en pourcentage du prix, sans don par défaut', () => {
    expect(CHARITY.tiers).toEqual([0, 2, 5, 10])
    expect(CHARITY.defaultTier).toBe(0)
    expect(donationFor(400, 5)).toBe(20)
    expect(donationFor(129, 2)).toBe(2.58)
    expect(donationFor(400, 0)).toBe(0)
    expect(donationFor(0, 10)).toBe(0)
  })

  it('aperçu réservé au vendeur, rien d’encaissé tant que l’accord n’est pas signé', () => {
    expect(CHARITY.liveForBuyers).toBe(false)
    const page = read('pages/s/[token]/[objectId]/vente.tsx')
    expect(page).toContain("(viewer === 'owner' || CHARITY.liveForBuyers)")
    // Le prototype n'appelle aucune API et ne touche pas au paiement.
    const comp = read('components/sales/CharityTips.tsx')
    expect(comp).not.toMatch(/fetch\(|\/api\//)
    expect(read('lib/market/sales.ts')).not.toMatch(/charity|CHARITY/)
  })

  it('textes dans les 4 langues, avec la mention de prototype', () => {
    for (const l of ['fr', 'en', 'es', 'de']) {
      const c = JSON.parse(read(`../design/i18n/site/${l}.json`)).share.sale.charity
      for (const k of ['preview', 'title', 'lead', 'legend', 'none', 'total', 'noGift', 'previewNote']) expect(c[k], `${l}.${k}`).toBeTruthy()
      expect(c.title).toContain('{name}')
    }
  })
})
