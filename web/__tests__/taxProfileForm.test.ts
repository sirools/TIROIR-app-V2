// Mes ventes › Informations fiscales : le formulaire s'affiche dans les
// quatre langues du site, ouvert quand Tiroir a demandé les informations.
import { describe, expect, test, vi } from 'vitest'
import React, { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

// Les composants du site comptent sur le JSX de Next (React implicite).
;(globalThis as { React?: unknown }).React = React
let locale = 'fr'
vi.mock('next/router', () => ({ useRouter: () => ({ locale }) }))
import TaxProfile from '../components/sales/TaxProfile'

const html = (status: 'none' | 'requested' | 'held' | 'complete', sales = 0) =>
  renderToStaticMarkup(createElement(TaxProfile, { summary: { status, kind: null, year: 2026, sales, netCents: sales * 5_700, asked: status !== 'none' } }))

describe('formulaire DAC7', () => {
  test.each(['fr', 'en', 'es', 'de'])('%s : demandé → formulaire ouvert, champs et pays', l => {
    locale = l
    const out = html('requested', 26)
    expect(out).toContain('id="fiscal"')
    expect(out).toMatch(/autocomplete="bday"/i)
    expect(out).toMatch(/<select[^>]*>.*value="FR"/)
    expect(out).not.toMatch(/undefined|\{[a-z]+\}/)
  })

  test('rien demandé : un bouton, pas de formulaire ; fiche complète : mise à jour', () => {
    locale = 'fr'
    expect(html('none')).not.toContain('<form')
    expect(html('none')).toContain('Donner mes informations fiscales')
    expect(html('complete')).toContain('Mettre à jour')
    expect(html('held', 31)).toContain('En 2026 : 31 vente(s) versée(s)')
  })
})
