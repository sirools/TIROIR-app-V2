import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import {
  DEFAULT_REGION, VALUE_REGIONS, describeForEstimate, estimateSystemPrompt,
  estimateUserMessage, marketFor, summaryLanguage,
} from '../../supabase/functions/_shared/valueMarket'

const root = join(__dirname, '..', '..')
const read = (p: string) => readFileSync(join(root, p), 'utf8')

describe('marché d’estimation', () => {
  test('les États-Unis : dollars, eBay, rangé en « $ »', () => {
    const m = marketFor('us')
    expect(m.region).toBe('US')
    expect(m.currencyCode).toBe('USD')
    expect(m.stored).toBe('$')
    expect(m.marketplaces).toContain('eBay')
  })

  test('sans région reconnue : la France, comme les anciennes versions de l’app', () => {
    for (const r of [undefined, null, '', 'ZZ', 42]) {
      const m = marketFor(r)
      expect(m.region).toBe(DEFAULT_REGION)
      expect(m.stored).toBe('€')
      expect(m.marketplaces).toContain('leboncoin')
    }
  })

  test('la valeur rangée se relit comme la bonne devise sur le site', () => {
    // web/lib/saleSheet.ts currencyOf : symbole pour €, $, £, code ISO sinon.
    for (const r of VALUE_REGIONS) {
      const m = marketFor(r)
      const back = m.stored === '€' ? 'EUR' : m.stored === '$' ? 'USD' : m.stored === '£' ? 'GBP' : m.stored
      expect(back).toBe(m.currencyCode)
    }
  })

  test('mêmes régions et mêmes devises que le réglage de l’app', () => {
    const src = read('mobile/src/i18n/region.ts')
    const block = src.slice(src.indexOf('REGION_CURRENCY = {'), src.indexOf('} as const'))
    const app = Object.fromEntries([...block.matchAll(/(\w{2}): '(\w{3})'/g)].map(m => [m[1], m[2]]))
    expect(Object.keys(app).sort()).toEqual([...VALUE_REGIONS].sort())
    for (const r of VALUE_REGIONS) expect(marketFor(r).currencyCode).toBe(app[r])
  })

  test('le résumé suit la langue de l’app, le français par défaut', () => {
    expect(summaryLanguage('en')).toBe('English')
    expect(summaryLanguage('pt-BR')).toBe('Brazilian Portuguese')
    expect(summaryLanguage('de-AT')).toBe('German')
    expect(summaryLanguage(undefined)).toBe('French')
  })

  test('la consigne demande la devise et les sites de la région', () => {
    const m = marketFor('GB')
    const sys = estimateSystemPrompt(m, 'English')
    expect(sys).toContain('the United Kingdom')
    expect(sys).toContain('"currency": "GBP"')
    expect(sys).toContain('in English')
    expect(sys).toContain('Gumtree')
    const msg = estimateUserMessage(m, describeForEstimate({ title: 'Leica M6', attributes: { brand: 'Leica', color: '' } }))
    expect(msg).toContain('Object: Leica M6')
    expect(msg).toContain('Brand: Leica')
    expect(msg).not.toContain('Color:')
  })

  test('les fiches en français donnent aussi la marque, la taille et la matière', () => {
    const text = describeForEstimate({ title: 'Pantalon', attributes: { Marque: 'Jacquemus', Taille: 42, 'Matière': 'Laine', tat: 'Très bon', 'Prix d’achat': 900, 'n° série': 'X1' } })
    expect(text.split('\n')).toEqual(['Object: Pantalon', 'Brand: Jacquemus', 'Size: 42', 'Material: Laine', 'Condition: Très bon'])
  })

  test('luxe et collection : les sites spécialisés d’abord, à modèle comparable', () => {
    const sys = estimateSystemPrompt(marketFor('FR'), 'French')
    for (const site of ['Vestiaire Collective', 'Drouot', 'Proantic', 'Chrono24', 'Reverb', 'leboncoin']) expect(sys).toContain(site)
    expect(sys).toContain('Compare like with like')
  })

  test('estimate-value range la devise du marché, pas celle que renvoie le modèle', () => {
    const src = read('supabase/functions/estimate-value/index.ts')
    expect(src).toContain('marketFor(body.region)')
    expect(src).toContain('value_currency: market.stored')
    expect(src).not.toContain("parsed.currency ?? '€'")
  })

  test('l’écran d’un objet envoie la région et la langue', () => {
    const src = read('mobile/app/(app)/objects/[id].tsx')
    expect(src).toContain("body: { object_id: object.id, region: await currentRegion(), locale: i18n.language }")
    expect(src).toContain("import { currentRegion } from '@/i18n/region'")
  })
})
