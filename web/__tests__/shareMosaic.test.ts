import { describe, expect, test } from 'vitest'
import { MOSAIC_MAX, MOSAIC_SCAN, pickMosaic, shareObjectIds } from '../lib/shareMosaic'

describe('mosaïque des partages', () => {
  test('identifiants : seulement des chaînes non vides, tableau vide sinon', () => {
    expect(shareObjectIds(['a', '', 3, null, 'b'])).toEqual(['a', 'b'])
    expect(shareObjectIds(null)).toEqual([])
    expect(shareObjectIds('a')).toEqual([])
  })

  test('ordre du lien, objets sans photo sautés, au plus MOSAIC_MAX', () => {
    const covers = new Map([['a', 'p/a.jpg'], ['c', 'p/c.jpg'], ['d', 'p/d.jpg'], ['e', 'p/e.jpg'], ['f', 'p/f.jpg']])
    expect(pickMosaic(['a', 'b', 'c'], covers)).toEqual(['p/a.jpg', 'p/c.jpg'])
    expect(pickMosaic(['f', 'e', 'd', 'c', 'a'], covers)).toEqual(['p/f.jpg', 'p/e.jpg', 'p/d.jpg', 'p/c.jpg'])
    expect(pickMosaic(['f', 'e', 'd', 'c', 'a'], covers)).toHaveLength(MOSAIC_MAX)
  })

  test('aucune photo : liste vide (repli sur le pictogramme)', () => {
    expect(pickMosaic(['x', 'y'], new Map())).toEqual([])
  })

  test('une même photo n’apparaît qu’une fois', () => {
    const covers = new Map([['a', 'p/same.jpg'], ['b', 'p/same.jpg'], ['c', 'p/c.jpg']])
    expect(pickMosaic(['a', 'b', 'c'], covers)).toEqual(['p/same.jpg', 'p/c.jpg'])
  })

  test('au-delà de MOSAIC_SCAN objets, on ne cherche plus', () => {
    const ids = Array.from({ length: MOSAIC_SCAN + 1 }, (_, i) => `o${i}`)
    const covers = new Map([[`o${MOSAIC_SCAN}`, 'p/late.jpg']])
    expect(pickMosaic(ids, covers)).toEqual([])
  })
})
