// Boutons partenaires : liens de partage sans suivi ajouté, liens sortants
// sûrs (nouvel onglet, noopener noreferrer), liseret à la couleur du design
// system, bloc « Fais voir ton annonce » dans les quatre langues.
import { describe, expect, test, vi } from 'vitest'
import React, { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'

;(globalThis as { React?: unknown }).React = React
let locale = 'fr'
vi.mock('next/router', () => ({ useRouter: () => ({ locale }) }))
import PartnerButton from '../components/share/PartnerButton'
import ShareOut from '../components/share/ShareOut'
import { facebookShareUrl, whatsappShareUrl, PARTNERS } from '../components/share/partners'

describe('partenaires', () => {
  test('adresses de partage : la page telle quelle, encodée', () => {
    expect(facebookShareUrl('https://tiroir.app/s/a/b/vente')).toBe('https://www.facebook.com/sharer/sharer.php?u=https%3A%2F%2Ftiroir.app%2Fs%2Fa%2Fb%2Fvente')
    expect(whatsappShareUrl('À vendre : lampe', 'https://tiroir.app/x')).toBe('https://wa.me/?text=%C3%80%20vendre%20%3A%20lampe%0Ahttps%3A%2F%2Ftiroir.app%2Fx')
  })

  test('couleurs des liserets : toutes dans le design system', () => {
    const css = readFileSync('styles/tokens.generated.css', 'utf8')
    for (const p of Object.values(PARTNERS)) {
      for (const v of p.stripe.match(/--[a-z-]+/g) ?? []) expect(css).toContain(`${v}:`)
    }
  })

  test('lien sortant : nouvel onglet, sans référent, annoncé ; lien interne : même onglet', () => {
    const out = renderToStaticMarkup(createElement(PartnerButton, { partner: 'facebook', href: 'https://www.facebook.com/x', newWindowLabel: '(nouvelle fenêtre)', children: 'Facebook' }))
    expect(out).toContain('target="_blank"')
    expect(out).toContain('rel="noopener noreferrer"')
    expect(out).toContain('(nouvelle fenêtre)')
    const internal = renderToStaticMarkup(createElement(PartnerButton, { partner: 'leboncoin', internal: true, href: '/mes-collections', children: 'Préparer' }))
    expect(internal).not.toContain('target=')
    expect(internal).toContain('leboncoin')
  })

  test.each(['fr', 'en', 'es', 'de'])('%s : bloc de partage complet', l => {
    locale = l
    const out = renderToStaticMarkup(createElement(ShareOut, { url: 'https://tiroir.app/s/a/b/vente', title: 'Lampe' }))
    expect(out).toContain('facebook.com/sharer')
    expect(out).toContain('wa.me/?text=')
    expect(out).not.toMatch(/undefined|\{[a-z]+\}/)
  })
})
