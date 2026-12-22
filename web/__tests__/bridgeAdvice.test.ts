import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { adviseTargets, DEFAULT_TARGETS, highlightLeboncoin, isLuxury, objectKind, offeredTargets, RANKINGS, SALE_TARGETS, sellerCountry, visitCountry } from '../lib/bridgeAdvice'
import { bridgeBoard, bridgeRowFor } from '../lib/bridgesServer'
import { PERSONAS, needsBusinessContact } from '../lib/personas'

const advise = (title: string | null, persona: string | null = null, category: string | null = null, country: string | null = 'FR') => adviseTargets({ category, title, persona, country })
const src = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8')

describe('Plateforme conseillée en France : l’objet d’abord, le métier ensuite', () => {
  it('l’objet passe avant le métier', () => {
    for (const persona of [null, ...PERSONAS]) {
      expect(advise('Veste en jean', persona)).toEqual(['vinted', 'vestiaire_collective'])
      expect(advise('Guitare Fender', persona)).toEqual(['reverb', 'leboncoin'])
      expect(advise('Perceuse Bosch', persona)).toEqual(['leboncoin'])
      expect(advise('Roman policier', persona)).toEqual(['vinted', 'leboncoin'])
      expect(advise('Appareil photo Nikon', persona)).toEqual(['leboncoin', 'vinted'])
    }
  })

  it('mode de luxe : Vestiaire Collective d’abord, par la marque ou le titre', () => {
    const luxe = ['vestiaire_collective', 'vinted']
    for (const persona of [null, ...PERSONAS]) expect(advise('Pantalon Jacquemus L’Année 97', persona)).toEqual(luxe)
    expect(adviseTargets({ category: 'Vêtements', brand: 'Hermès', title: 'Carré', persona: null, country: 'FR' })).toEqual(luxe)
    expect(adviseTargets({ category: null, brand: 'JACQUEMUS', title: 'L’Année 97', persona: 'costumiere', country: 'FR' })).toEqual(luxe)
    // Un livre sur Chanel n'est pas une pièce de mode ; une marque courante reste sur Vinted.
    expect(advise('Livre Chanel')).toEqual(['vinted', 'leboncoin'])
    expect(advise('Pantalon Zara')).toEqual(['vinted', 'vestiaire_collective'])
    expect(isLuxury(null, 'Veste diorama')).toBe(false)
    expect(advise('Pantalon Jacquemus', 'costumiere', null, 'DE')).toEqual([])
  })

  it('le bouton Leboncoin n’est mis en avant que s’il est conseillé, ou sans avis', () => {
    expect(highlightLeboncoin({ advised: advise('Pantalon Jacquemus') })).toBe(false)
    expect(highlightLeboncoin({ advised: advise('Perceuse Bosch') })).toBe(true)
    expect(highlightLeboncoin({ advised: [] })).toBe(true)
    expect(highlightLeboncoin(null)).toBe(true)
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
      const all = offeredTargets('FR', advised)
      expect(all.slice(0, advised.length)).toEqual(advised)
      expect([...all].sort()).toEqual([...SALE_TARGETS].sort())
    }
  })
})

describe('Un classement par pays, la France seule pour l’instant', () => {
  it('seule la France a un classement', () => expect(Object.keys(RANKINGS)).toEqual(['FR']))

  it('ailleurs ou pays inconnu : aucun conseil, et les deux ponts d’avant', () => {
    for (const country of ['ES', 'GB', 'DE', 'BE', null]) {
      for (const title of ['Veste', 'Guitare', 'Fauteuil', 'Lot 12']) {
        for (const p of [null, 'brocanteur', 'musicien']) expect(advise(title, p, null, country)).toEqual([])
      }
      expect(offeredTargets(country, [])).toEqual(['vinted', 'vestiaire_collective'])
    }
    expect(DEFAULT_TARGETS[0]).toBe('vinted')
  })

  it('le pays déclaré passe avant le pays de connexion ; sans les deux, on ne devine pas', () => {
    expect(sellerCountry('FR', 'ES')).toBe('FR')
    expect(sellerCountry('ES', 'FR')).toBe('ES')
    expect(sellerCountry(undefined, 'FR')).toBe('FR')
    expect(sellerCountry('', 'fr')).toBe('FR')
    expect(sellerCountry(null, 'RE')).toBe('FR')
    expect(sellerCountry(null, null)).toBeNull()
    expect(sellerCountry(null, 'France')).toBeNull()
  })

  it('lit le pays posé par Vercel, pas la langue', () => {
    expect(visitCountry({ headers: { 'x-vercel-ip-country': 'DE', 'accept-language': 'fr-FR' } })).toBe('DE')
    expect(visitCountry({ headers: { 'accept-language': 'fr-FR' } })).toBeNull()
  })
})

describe('Le conseil arrive jusqu’à la pièce', () => {
  const object = {
    id: 'o1', title: 'Fauteuil', description: null, attributes: { 'Catégorie': 'Mobilier' }, status: 'owned', listing_platform: null,
    sale_price: 120, sale_price_lot: null, quantity: 1, value_currency: '€',
  }
  /** Base factice : chaque table rend toujours les mêmes lignes. */
  const db = (profile: Record<string, unknown> | null, billing: { country: string } | null = null) => ({
    from: (table: string) => {
      const data = table === 'objects' ? [object] : table === 'profiles' ? profile : table === 'market_seller_billing' ? billing : []
      const q: any = new Proxy({}, { get: (_t, k) => (k === 'then' ? (ok: (v: unknown) => void) => ok({ data, error: null }) : () => q) })
      return q
    },
  }) as never

  it('lit le métier et le palier du compte', async () => {
    const pro = await bridgeRowFor(db({ persona: 'brocanteur', plan: 'pro', pro_expires_at: null }), 'u', 'o1', { visitCountry: 'FR' })
    expect(pro?.advised).toEqual(['selency', 'leboncoin'])
    expect(pro?.canPrepareLeboncoin).toBe(true)
    const free = await bridgeRowFor(db({ persona: 'famille', plan: 'free', pro_expires_at: null }), 'u', 'o1', { visitCountry: 'FR' })
    expect(free?.advised).toEqual(['leboncoin', 'selency'])
    expect(free?.canPrepareLeboncoin).toBe(false)
  })

  it('reprend le métier choisi à l’inscription tant que le compte n’en a pas', async () => {
    const [row] = await bridgeBoard(db({ persona: null, plan: 'free' }), 'u', { signupPersona: 'antiquaire', visitCountry: 'FR' })
    expect(row.advised[0]).toBe('selency')
  })

  it('suit le pays du vendeur : facturation d’abord, connexion ensuite', async () => {
    const profile = { persona: 'brocanteur', plan: 'free' }
    const abroad = await bridgeRowFor(db(profile, { country: 'FR' }), 'u', 'o1', { visitCountry: 'ES' })
    expect(abroad?.targets[0]).toBe('selency')
    for (const visitCountry of ['ES', 'GB', 'DE', null]) {
      const row = await bridgeRowFor(db(profile), 'u', 'o1', { visitCountry })
      expect(row?.advised).toEqual([])
      expect(row?.targets).toEqual(['vinted', 'vestiaire_collective'])
    }
  })

  it('chaque page transmet le pays de connexion', () => {
    for (const p of ['pages/ventes/index.tsx', 'pages/mes-collections/objets/[id].tsx', 'pages/s/[token]/[objectId].tsx', 'pages/s/[token]/[objectId]/vente.tsx']) {
      expect(src(p), p).toContain('visitCountry(ctx.req)')
    }
  })

  it('s’affiche sur Mes ventes et sur la fiche d’inventaire', () => {
    expect(src('pages/ventes/index.tsx')).toContain('<BridgeBoard rows={bridges} />')
    expect(src('pages/mes-collections/objets/[id].tsx')).toContain('<BridgeBoard rows={[bridge]} variant="piece" />')
  })
})
