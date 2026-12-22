// Conditions des ventes (pages/conditions-ventes.tsx) : les chiffres viennent
// du code qui les applique, chaque langue les affiche tous, et la page est
// reliée depuis le paiement, la page de commande et le pied de page.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { SALES_TERMS } from '../components/legal/ventes/terms'
import { marketConfig } from '../lib/market/config'
import { isTranslated, LOCALE_PATHS, LOCALES } from '../lib/localeRouting'

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8')

describe('conditions des ventes', () => {
  test('les chiffres sont ceux du code : 5 %, 20 € à 5 000 €, 48 h, 7 jours', () => {
    expect(SALES_TERMS).toMatchObject({ feePercent: 5, minEuros: 20, maxEuros: 5000, payHours: 48, fixedPayHours: 1, handDays: 14 })
    const cfg = marketConfig({})
    expect(SALES_TERMS.releaseDays).toBe(cfg.releaseDays)
    expect(SALES_TERMS.shipDays).toBe(cfg.shipDays)
  })

  test.each(['Fr', 'En', 'Es', 'De'])('%sBody affiche chaque chiffre et les sections obligatoires', lang => {
    const src = read(`components/legal/ventes/${lang}Body.tsx`)
    for (const key of Object.keys(SALES_TERMS)) expect(src, key).toContain(`T.${key}`)
    expect(src).toContain('150 UA')        // plus-values sur meubles
    expect(src).toContain('242 bis')       // information fiscale à chaque vente
    expect(src).toContain('1649 ter A')    // DAC7
    expect(src).toContain('MEDIATOR')      // médiation de la consommation
    expect(src).toContain('/privacy')
    expect((src.match(/<LegalSection /g) ?? []).length).toBe(15)
  })

  test('confidentialité : la section des ventes payées en ligne existe dans chaque langue', () => {
    for (const lang of ['Fr', 'En', 'Es', 'De']) {
      const src = read(`components/legal/privacy/${lang}Body.tsx`)
      expect(src, lang).toContain('/conditions-ventes')
      expect(src, lang).toContain('Stripe')
      expect(src, lang).toContain('DAC7')
    }
  })

  test('reliée depuis le paiement, la commande (vendeur), Mes ventes et le pied de page ; traduite', () => {
    for (const p of ['components/sales/PayBox.tsx', 'pages/achats/[id].tsx', 'pages/ventes/index.tsx', 'components/layout/FooterTiroirWeb.tsx']) {
      expect(read(p), p).toContain('href="/conditions-ventes"')
    }
    // Portugais : homepage seule (LOCALE_PATHS), la page renvoie vers l'anglais.
    for (const l of LOCALES) expect(isTranslated(l, '/conditions-ventes')).toBe(!LOCALE_PATHS[l])
  })
})

describe('Deux sortes de ventes (décision du 20/12/2026)', () => {
  const langs = ['Fr', 'En', 'Es', 'De'] as const
  const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8')

  test('les conditions des ventes décrivent les ventes entre professionnels, dans chaque langue', () => {
    const words = { Fr: 'entre professionnels', En: 'between businesses', Es: 'entre profesionales', De: 'zwischen Unternehmen' }
    for (const l of langs) {
      const src = read(`components/legal/ventes/${l}Body.tsx`)
      expect(src, l).toContain(words[l])
      // Plus de phrase qui réserve les paiements aux particuliers.
      expect(src, l).not.toMatch(/réservés aux ventes|reserved for sales between|reservados a las ventas|vorbehalten.*Privatpersonen/)
    }
  })

  test('la politique de confidentialité décrit les fiches entreprise et le RIB relu chez Stripe', () => {
    for (const l of langs) {
      const src = read(`components/legal/privacy/${l}Body.tsx`)
      expect(src, l).toMatch(/10 ter\.|10b\./)
      expect(src, l).toContain('SIRET')
      expect(src, l).toContain('IBAN')
    }
  })
})
