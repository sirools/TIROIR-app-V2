// Conseils de Torix (fonction sale-advice) : jamais de lien inventé — un
// lieu n'est gardé avec son adresse que si la recherche web l'a vue, sinon
// il devient une recherche de groupes Facebook à son nom. Et la partie
// vendeur ne part jamais vers un acheteur.
import { describe, expect, test } from 'vitest'
import { adviceMessage, adviceSystem, facebookGroupSearch, parseAdvice, searchedUrls, wasSearched } from '../../supabase/functions/_shared/saleAdvice'
import { loadAdvice } from '../lib/saleAdviceServer'

const seen = [
  'https://www.facebook.com/groups/vjequipment/posts/123',
  'https://fr.audiofanzine.com/petites-annonces/',
  'https://www.reddit.com/r/vjing/comments/abc',
]
const answer = (places: unknown[]) => `Voici : ${JSON.stringify({
  seller: { places, audience: 'VJ et artistes immersifs.', timing: 'Avant les fêtes.', price: 'Prix d’appel 2 100 €.', pitch: 'Vision Pro prêt pour la scène.' },
  buyer: { checks: ['Appareil retiré du compte Apple', 'Verres sans rayure'], questions: ['Combien de cycles de batterie ?'], price: 'Cohérent avec le marché.' },
})}`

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

  test('un lieu jamais vu devient une recherche de groupes à son nom', () => {
    const a = parseAdvice(answer([
      { name: 'VJ Equipment', url: 'https://www.facebook.com/groups/vjequipment', why: 'Achat-vente de matériel VJ.' },
      { name: 'VJ France', url: 'https://www.facebook.com/groups/vjfrance-invente', why: 'Inventé ?' },
      { name: 'Sans adresse', why: '' },
    ]), seen)!
    expect(a.seller.places.map(p => [p.name, p.verified])).toEqual([['VJ Equipment', true], ['VJ France', false], ['Sans adresse', false]])
    expect(a.seller.places[1].url).toBe(facebookGroupSearch('VJ France'))
    expect(a.buyer.checks).toHaveLength(2)
  })

  test('réponse inutilisable : null', () => {
    expect(parseAdvice('pas de JSON', seen)).toBeNull()
    expect(parseAdvice('{ "seller": {}, "buyer": {} }', seen)).toBeNull()
  })

  test('consigne : langue, tutoiement, jamais de lieu non vu', () => {
    expect(adviceSystem('de')).toContain('Deutsch')
    expect(adviceSystem('fr')).toContain('tutoyant')
    expect(adviceSystem('fr')).toContain('Ne cite jamais un lieu')
    expect(adviceMessage({ title: 'Apple Vision Pro', price: 2000, currency: 'EUR' })).toContain('Prix demandé : 2000 EUR')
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
