// Conseils de Torix (fonction sale-advice, en flux) : une idée par ligne ;
// jamais de lien inventé — un lieu ne garde son adresse que si la recherche
// web l'a vue, sinon il devient une recherche à son nom sur sa plateforme ;
// une ligne abîmée n'emporte pas les autres ; la partie vendeur ne part
// jamais vers un acheteur.
import { describe, expect, test } from 'vitest'
import {
  addLine, adviceSystem, emptyAdvice, facebookGroupSearch, parseAdvice, parseLine, searchFallback, searchedUrls, splitLines, wasSearched,
} from '../../supabase/functions/_shared/saleAdvice'
import { loadAdvice } from '../lib/saleAdviceServer'

const seen = [
  'https://www.facebook.com/groups/vjequipment/posts/123',
  'https://fr.audiofanzine.com/petites-annonces/',
  'https://www.reddit.com/r/vjing/comments/abc',
]
const L = (o: unknown) => JSON.stringify(o)

describe('liens des lieux de vente', () => {
  test('adresses vues dans les résultats de recherche', () => {
    const content = [
      { type: 'text', text: 'x' },
      { type: 'web_search_tool_result', content: [{ type: 'web_search_result', url: seen[0] }, { type: 'web_search_result', url: seen[1] }] },
    ]
    expect(searchedUrls(content)).toEqual([seen[0], seen[1]])
    expect(searchedUrls('rien')).toEqual([])
  })

  test('vue = même page, ou page sous elle ; sous-domaines courants ignorés', () => {
    expect(wasSearched('https://facebook.com/groups/vjequipment/', seen)).toBe(true)
    expect(wasSearched('https://www.audiofanzine.com/petites-annonces', seen)).toBe(true)
    expect(wasSearched('https://www.reddit.com/r/vjing', seen)).toBe(true)
    expect(wasSearched('https://www.facebook.com/groups/inventé', seen)).toBe(false)
    expect(wasSearched('https://facebook.com', seen)).toBe(false)
    expect(wasSearched('javascript:alert(1)', seen)).toBe(false)
  })

  test('lieu vu : son adresse ; jamais vu : une recherche à son nom, sur sa plateforme', () => {
    const ok = parseLine(L({ t: 'place', platform: 'facebook', name: 'VJ Equipment', url: 'https://www.facebook.com/groups/vjequipment', why: 'Matériel VJ.' }), seen)
    expect(ok).toMatchObject({ t: 'place', place: { verified: true, url: 'https://www.facebook.com/groups/vjequipment' } })
    const fb = parseLine(L({ t: 'place', platform: 'facebook', name: 'VJ France', url: 'https://www.facebook.com/groups/invente' }), seen)
    expect(fb).toMatchObject({ place: { verified: false, url: facebookGroupSearch('VJ France') } })
    const nd = parseLine(L({ t: 'place', platform: 'nextdoor', name: 'Paris 11' }), seen)
    expect(nd).toMatchObject({ place: { verified: false, url: searchFallback('nextdoor', 'Paris 11') } })
    expect(parseLine(L({ t: 'place', platform: 'inconnue', name: 'X' }), seen)).toMatchObject({ place: { platform: 'other' } })
  })
})

describe('une idée par ligne', () => {
  test('lignes abîmées ou bavardes ignorées, les autres gardées', () => {
    const raw = [
      'Je vais chercher les groupes…',
      L({ t: 'place', platform: 'reddit', name: 'r/vjing', url: 'https://www.reddit.com/r/vjing', why: 'Communauté VJ.' }),
      '{"t":"place","name":"cassé"',
      L({ t: 'audience', text: 'Des VJ.' }),
      L({ t: 'check', text: 'Appareil retiré du compte Apple' }),
      L({ t: 'question', text: 'Combien de cycles ?' }),
      L({ t: 'buyer_price', text: 'Cohérent.' }),
    ].join('\n')
    const a = parseAdvice(raw, seen)!
    expect(a.seller.places.map(p => p.name)).toEqual(['r/vjing'])
    expect(a.seller.audience).toBe('Des VJ.')
    expect(a.buyer).toEqual({ checks: ['Appareil retiré du compte Apple'], questions: ['Combien de cycles ?'], price: 'Cohérent.' })
  })

  test('pas deux fois le même lieu ; 8 lieux au plus', () => {
    const a = emptyAdvice()
    const place = (name: string) => parseLine(L({ t: 'place', platform: 'site', name }), seen)!
    expect(addLine(a, place('Audiofanzine'))).toBe(true)
    expect(addLine(a, place('audiofanzine'))).toBe(false)
    for (let i = 0; i < 10; i++) addLine(a, place(`Lieu ${i}`))
    expect(a.seller.places).toHaveLength(8)
  })

  test('flux coupé au milieu d’une ligne : la fin attend la suite', () => {
    expect(splitLines('{"a":1}\n{"b":')).toEqual({ lines: ['{"a":1}'], rest: '{"b":' })
  })

  test('rien d’utile : null', () => {
    expect(parseAdvice('pas de JSON', seen)).toBeNull()
  })

  test('consigne : Torix, plateformes, langue, tutoiement, une ligne par idée', () => {
    const fr = adviceSystem('fr')
    expect(fr).toContain('l\'IA qui fait tourner Tiroir')
    expect(fr).toContain('Nextdoor')
    expect(fr).toContain('tutoyant')
    expect(fr).toContain('une idée par ligne')
    expect(adviceSystem('de')).toContain('Deutsch')
  })
})

describe('qui voit quoi', () => {
  const admin = (row: unknown) => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row }) }) }) }) }) as never
  const row = { seller: { places: [{ name: 'secret' }] }, buyer: { checks: ['a'], questions: [], price: '' }, updated_at: '2026-12-17T08:00:00Z' }
  test('acheteur : partie acheteur seulement', async () => {
    expect((await loadAdvice(admin(row), 'o', false))?.seller).toBeNull()
  })
  test('vendeur : les deux', async () => {
    expect((await loadAdvice(admin(row), 'o', true))?.seller).toEqual(row.seller)
  })
  test('pas encore de conseil', async () => {
    expect(await loadAdvice(admin(null), 'o', true)).toBeNull()
  })
})
