import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { adviseTargets, objectKind, orderTargets, SALE_TARGETS } from '../lib/bridgeAdvice'
import { bridgeBoard, bridgeRowFor } from '../lib/bridgesServer'
import { PERSONAS, needsBusinessContact } from '../lib/personas'

const advise = (title: string | null, persona: string | null = null, category: string | null = null) => adviseTargets({ category, title, persona })
const src = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8')

describe('Plateforme conseillée : l’objet d’abord, le métier ensuite', () => {
  it('l’objet passe avant le métier', () => {
    for (const persona of [null, ...PERSONAS]) {
      expect(advise('Veste en jean', persona)).toEqual(['vinted', 'vestiaire_collective'])
      expect(advise('Guitare Fender', persona)).toEqual(['reverb', 'leboncoin'])
      expect(advise('Perceuse Bosch', persona)).toEqual(['leboncoin'])
      expect(advise('Roman policier', persona)).toEqual(['vinted', 'leboncoin'])
      expect(advise('Appareil photo Nikon', persona)).toEqual(['leboncoin', 'vinted'])
    }
  })

  it('meubles et décoration : Selency pour les métiers de la déco, Leboncoin pour les autres', () => {
    for (const p of ['brocanteur', 'antiquaire', 'decoratrice']) expect(advise('Fauteuil scandinave', p)).toEqual(['selency', 'leboncoin'])
    for (const p of [null, 'famille', 'particulier', 'costumiere']) expect(advise('Fauteuil scandinave', p)).toEqual(['leboncoin', 'selency'])
  })

  it('type inconnu : le métier décide', () => {
    expect(advise('Lot 12', 'costumiere')[0]).toBe('vinted')
    expect(advise('Lot 12', 'famille')[0]).toBe('vinted')
    expect(advise('Lot 12', 'antiquaire')[0]).toBe('selency')
    expect(advise('Lot 12', 'musicien')[0]).toBe('reverb')
    expect(advise('Lot 12', 'mecano')).toEqual(['leboncoin'])
    for (const p of [null, 'particulier', 'autre', 'profil inconnu']) expect(advise('Lot 12', p)).toEqual(['leboncoin', 'vinted'])
    for (const p of PERSONAS) expect(advise('Lot 12', p).length > 0).toBe(!needsBusinessContact(p))
  })

  it('la catégorie de la fiche l’emporte sur le titre, et le matériel de musique est reconnu', () => {
    expect(objectKind('Vêtements', 'Commode')).toBe('fashion')
    expect(objectKind('Divers', 'Commode')).toBe('home')
    expect(objectKind('Instrument de musique', null)).toBe('music')
    expect(objectKind(null, 'Table de mixage Yamaha')).toBe('music')
    expect(objectKind(null, 'Table basse')).toBe('home')
    expect(objectKind(null, null)).toBeNull()
  })

  it('jamais Vinted pour un instrument, qu’il refuse', () => {
    for (const p of PERSONAS) expect(advise('Violon ancien', p)).not.toContain('vinted')
  })

  it('toutes les rubriques reconnues ont un type', () => {
    const names = Array.from(src('lib/listing.ts').matchAll(/^ {2}\['([^']+)', '/gm), m => m[1])
    expect(names.length).toBeGreaterThan(20)
    const advice = src('lib/bridgeAdvice.ts')
    for (const n of names) expect(advice, n).toContain(`'${n}': '`)
  })

  it('un conseil n’enlève aucune plateforme, et n’en répète aucune', () => {
    for (const advised of [[], advise('Fauteuil', 'brocanteur'), advise('Guitare')]) {
      const all = orderTargets(advised)
      expect(all.slice(0, advised.length)).toEqual(advised)
      expect([...all].sort()).toEqual([...SALE_TARGETS].sort())
    }
  })
})

describe('Le conseil arrive jusqu’à la pièce', () => {
  const object = {
    id: 'o1', title: 'Fauteuil', description: null, attributes: { 'Catégorie': 'Mobilier' }, status: 'owned', listing_platform: null,
    sale_price: 120, sale_price_lot: null, quantity: 1, value_currency: '€',
  }
  /** Base factice : chaque table rend toujours les mêmes lignes. */
  const db = (profile: Record<string, unknown> | null) => ({
    from: (table: string) => {
      const data = table === 'objects' ? [object] : table === 'profiles' ? profile : []
      const q: any = new Proxy({}, { get: (_t, k) => (k === 'then' ? (ok: (v: unknown) => void) => ok({ data, error: null }) : () => q) })
      return q
    },
  }) as never

  it('lit le métier et le palier du compte', async () => {
    const pro = await bridgeRowFor(db({ persona: 'brocanteur', plan: 'pro', pro_expires_at: null }), 'u', 'o1')
    expect(pro?.advised).toEqual(['selency', 'leboncoin'])
    expect(pro?.canPrepareLeboncoin).toBe(true)
    const free = await bridgeRowFor(db({ persona: 'famille', plan: 'free', pro_expires_at: null }), 'u', 'o1')
    expect(free?.advised).toEqual(['leboncoin', 'selency'])
    expect(free?.canPrepareLeboncoin).toBe(false)
  })

  it('reprend le métier choisi à l’inscription tant que le compte n’en a pas', async () => {
    const [row] = await bridgeBoard(db({ persona: null, plan: 'free' }), 'u', 'antiquaire')
    expect(row.advised[0]).toBe('selency')
  })

  it('s’affiche sur Mes ventes et sur la fiche d’inventaire', () => {
    expect(src('pages/ventes/index.tsx')).toContain('<BridgeBoard rows={bridges} />')
    expect(src('pages/mes-collections/objets/[id].tsx')).toContain('<BridgeBoard rows={[bridge]} variant="piece" />')
  })
})
