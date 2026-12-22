import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SALE_TARGETS } from '../lib/bridgeAdvice'
import { parseListingLink } from '../lib/listingLinks'

const src = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8')

describe('liens des annonces déposées ailleurs', () => {
  it('reconnaît la plateforme et retire le suivi', () => {
    expect(parseListingLink('https://fr.vestiairecollective.com/vetements-homme/pantalons/jacquemus/p-123.shtml?utm_source=x#a'))
      .toEqual({ platform: 'vestiaire_collective', url: 'https://fr.vestiairecollective.com/vetements-homme/pantalons/jacquemus/p-123.shtml' })
    expect(parseListingLink('Regarde : https://www.vinted.fr/items/42-pantalon')?.platform).toBe('vinted')
    expect(parseListingLink('www.leboncoin.fr/ad/vetements/99')).toEqual({ platform: 'leboncoin', url: 'https://www.leboncoin.fr/ad/vetements/99' })
  })
  it('refuse un sosie, une page d’accueil, un script', () => {
    for (const bad of ['https://vestiairecollective.com.pirate.net/p/1', 'https://fauxvinted.fr/items/1', 'https://www.vinted.fr/', 'https://a:b@www.vinted.fr/items/1', 'javascript:alert(1)', '', null, 42]) {
      expect(parseListingLink(bad), String(bad)).toBeNull()
    }
  })
  it('la base accepte toutes les plateformes proposées', () => {
    const sql = src('../supabase/drafts/liens_annonces.sql')
    for (const p of [...SALE_TARGETS, 'ebay', 'nextdoor']) expect(sql).toContain(`'${p}'`)
  })
  it('« Vendre ailleurs » ne lit que ses propres canaux, et aucun partage ne montre ces liens', () => {
    expect(src('lib/channels/server.ts')).toContain(".in('channel', ['ebay', 'nextdoor'])")
    for (const p of ['pages/s/[token].tsx', 'pages/s/[token]/[objectId].tsx', 'pages/s/[token]/[objectId]/vente.tsx']) expect(src(p)).not.toContain('listingLinks')
  })
})
