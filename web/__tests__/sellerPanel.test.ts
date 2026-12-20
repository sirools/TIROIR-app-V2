import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const page = readFileSync(join(__dirname, '../pages/s/[token]/[objectId].tsx'), 'utf8')
const fr = JSON.parse(readFileSync(join(__dirname, '../../design/i18n/site/fr.json'), 'utf8'))

describe('Fiche d’une pièce : le bloc « mode vendeur »', () => {
  it('ne calcule les données du vendeur que pour le propriétaire', () => {
    expect(page).toContain('let seller: SellerPanelData | null = null')
    expect(page).toMatch(/if \(isOwner\) \{\s+seller = await sellerPanelFor/)
    expect(page).toContain('{isOwner && seller && (')
  })

  it('n’a plus de lien « prototype »', () => {
    expect(page).not.toContain('salePreview')
    expect(JSON.stringify(fr)).not.toMatch(/prototype\)/i)
    expect(fr.share.object.seller.viewSale).toBe('Modifier la fiche de vente')
  })

  it('donne accès aux ponts depuis la fiche, avec la même liste que Mes ventes', () => {
    expect(readFileSync(join(__dirname, '../lib/sellerPanelServer.ts'), 'utf8')).toContain('bridgeRowFor(admin, userId, object.id)')
  })
})
