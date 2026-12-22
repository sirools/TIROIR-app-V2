// L'app proposait « À vendre » en écrivant `sold` : l'objet ressortait
// « Vendu » sur le site. « En vente » et « Vendu » restent deux statuts,
// avec deux libellés, dans chaque langue et dans les deux sélecteurs.
import { describe, expect, test } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'

const root = join(__dirname, '..', '..')
const read = (p: string) => readFileSync(join(root, p), 'utf8')

describe('statuts de l’app : en vente et vendu', () => {
  test.each(['fr', 'en', 'es', 'de', 'pt-BR'])('%s : deux libellés, les mêmes que ceux des collections', lang => {
    const t = JSON.parse(read(`design/i18n/app/${lang}.json`))
    expect(t.object.statusOptions.for_sale).not.toBe(t.object.statusOptions.sold)
    expect(t.object.statusOptions.sold).toBe(t.status.sold)
  })
  test.each(['mobile/app/(app)/objects/[id].tsx', 'mobile/app/(app)/collections/[id].tsx'])('%s propose les deux', file => {
    const src = read(file)
    expect(src).toContain("{ value: 'for_sale',")
    expect(src).toContain("{ value: 'sold',")
  })
})
