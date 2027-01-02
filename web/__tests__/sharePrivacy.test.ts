import { describe, expect, it } from 'vitest'
import { sharedFields, visibleFields } from '../lib/sharePrivacy'

// Anti-vol : où un objet est rangé, et son assurance, ne sortent jamais d'un
// lien ouvert, même si le lien a été créé quand l'app cochait tout d'office.
const all = { values: true, location: true, attributes: true, description: true, insurance: true }

describe('ce qu’un lien montre à un visiteur', () => {
  it('lien ouvert : ni emplacement ni assurance, même cochés', () => {
    expect(visibleFields({ fields: all }, false)).toEqual({ ...all, location: false, insurance: false })
    expect(visibleFields({ fields: all, password_protected: false }, false).location).toBe(false)
    expect(visibleFields(null, false).location).toBe(false)
  })
  it('lien protégé par mot de passe : seulement ce qui est coché', () => {
    expect(visibleFields({ fields: all, password_protected: true }, false)).toEqual(all)
    expect(visibleFields({ fields: {}, password_protected: true }, false).location).toBe(false)
  })
  it('vente : jamais, même avec un mot de passe', () => {
    const f = visibleFields({ fields: all, password_protected: true, sale_mode: true }, false)
    expect([f.location, f.insurance]).toEqual([false, false])
  })
  it('le propriétaire voit tout chez lui', () => {
    expect(visibleFields({ fields: { location: false }, sale_mode: true }, true).location).toBe(true)
  })
  it('un réglage absent ne montre rien de privé', () => {
    expect(sharedFields({})).toEqual({ ...all, location: false, insurance: false })
  })
})
