// Parcours de vente et d'achat : pastilles d'état d'une seule table, classes
// communes définies avec les jetons du design system, section Marketplace
// de l'accueil dans les quatre langues.
import { describe, expect, test, vi } from 'vitest'
import React, { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'

;(globalThis as { React?: unknown }).React = React
let locale = 'fr'
vi.mock('next/router', () => ({ useRouter: () => ({ locale }) }))
import { pillClass } from '../components/sales/statusPill'
import Market from '../components/home/Market'

describe('motifs UI communs', () => {
  test('pastilles : réussi, en attente, problème, terminé', () => {
    expect(pillClass('fonds_verses')).toBe('status-pill ok')
    expect(pillClass('paye')).toBe('status-pill wait')
    expect(pillClass('litige')).toBe('status-pill bad')
    expect(pillClass('rembourse')).toBe('status-pill off')
    expect(pillClass('inconnu')).toBe('status-pill')
  })

  test('ui.css : seulement des jetons du design system', () => {
    const ui = readFileSync('styles/ui.css', 'utf8')
    const tokens = readFileSync('styles/tokens.generated.css', 'utf8')
    expect(ui).not.toMatch(/#[0-9a-f]{3,6}\b|rgba?\(/i)
    for (const v of new Set(ui.match(/var\(--[a-z0-9-]+/g) ?? [])) expect(tokens).toContain(`${v.slice(4)}:`)
  })

  test('fenêtre « Écrire au fondateur » : fermée tant qu’on ne l’ouvre pas, croix de fermeture', () => {
    const css = readFileSync('components/home/home.module.css', 'utf8')
    expect(css).toMatch(/\.contactDialog:not\(\[open\]\)\s*\{\s*display:\s*none;/)
    locale = 'fr'
    const out = renderToStaticMarkup(createElement(Market))
    expect(out).not.toMatch(/<dialog[^>]*\sopen/)
    expect(out).toContain('aria-label="Fermer"')
  })

  test.each(['fr', 'en', 'es', 'de'])('%s : section Marketplace complète', l => {
    locale = l
    const out = renderToStaticMarkup(createElement(Market))
    expect(out).toContain('id="market-title"')
    expect(out).toContain('role="img"')
    expect(out).toContain('aria-haspopup="dialog"')
    expect(out).toContain('<dialog')
    expect(out).not.toMatch(/undefined|\{[a-z]+\}/)
  })
})
