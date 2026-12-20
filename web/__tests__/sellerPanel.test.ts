import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const page = readFileSync(join(__dirname, '../pages/s/[token]/[objectId].tsx'), 'utf8')
const fr = JSON.parse(readFileSync(join(__dirname, '../../design/i18n/site/fr.json'), 'utf8'))

describe('Fiche d’une pièce : le bloc « mode vendeur »', () => {
  it('ne calcule les données du vendeur que pour le propriétaire', () => {
    expect(page).toContain('let seller: SellerPanelData | null = null')
    expect(page).toMatch(/if \(isOwner\) \{\s+const \[likes, bridge\]/)
    expect(page).toContain('{isOwner && seller && (')
  })

  it('n’a plus de lien « prototype »', () => {
    expect(page).not.toContain('salePreview')
    expect(JSON.stringify(fr)).not.toMatch(/prototype\)/i)
    expect(fr.share.object.seller.viewSale).toBe('Voir la fiche de vente')
  })

  it('donne accès aux ponts depuis la fiche, avec la même liste que Mes ventes', () => {
    expect(page).toContain('bridgeRowFor(supabase, link.user_id, object.id)')
  })
})
