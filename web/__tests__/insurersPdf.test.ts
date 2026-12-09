// API assureurs : le PDF du rapport (pdfkit) et les e-mails à l'assuré.
import { describe, expect, test } from 'vitest'
import { body, makeWorld } from './insurersFixture'
import { buildClaimPdf } from '../lib/insurersPdf'
import { renderClaimEmail, renderRevokeEmail } from '../lib/insurersEmails'

// PNG 1×1 valide.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

describe('PDF du rapport', () => {
  test('produit un PDF, avec ou sans photo, sur plusieurs pages', async () => {
    const w = makeWorld()
    const a = w.addKey('a').key
    const consent = w.grant('a', w.user, [w.c1.id])
    const claim = body(await w.call(a, 'POST', `policyholders/${consent.id}/claims`, {
      loss_date: '2026-12-01', loss_type: 'fire', collection_id: w.c1.id, loss_note: 'Incendie de l’atelier',
    }))
    // 40 lignes : le tableau passe sur une deuxième page.
    const many = { ...claim, items: Array.from({ length: 40 }, (_, i) => claim.items[i % claim.items.length]) }
    const pdf = await buildClaimPdf(many, { insurerName: 'Assureur A', policyholderName: 'Camille Martin', policyRef: 'POL-1' },
      async (_item, i) => (i % 2 ? PNG : i % 3 ? Buffer.from('pas une image') : null))
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
    const pages = (pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length
    expect(pages).toBeGreaterThanOrEqual(2)
    expect(pages).toBeLessThanOrEqual(4)
  })
})

describe('e-mails à l’assuré (tutoiement)', () => {
  test('rapport créé', () => {
    const e = renderClaimEmail('fr', { insurer: 'MAIF <test>', lossType: 'water', lossDate: '2026-12-01', count: 3 })
    expect(e.subject).toBe('MAIF <test> a créé un rapport de sinistre')
    expect(e.html).toContain('MAIF &lt;test&gt;')
    expect(e.text).toContain('Dégât des eaux du 01/12/2026, 3 objets')
    expect(e.text).toContain('/mon-compte/assureurs')
  })
  test('coupure, dans chaque langue du site', () => {
    for (const lang of ['fr', 'en', 'es', 'de'] as const) {
      const e = renderRevokeEmail(lang, { insurer: 'Acme' })
      expect(e.subject).toContain('Acme')
      expect(e.html).toContain(`lang="${lang}"`)
    }
    expect(renderRevokeEmail('en', { insurer: 'Acme' }).text).toContain('/en/mon-compte/assureurs')
  })
})
