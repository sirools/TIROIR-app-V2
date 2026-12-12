import { describe, expect, test } from 'vitest'
import { cleanPrenom } from '../lib/merciNoel'

describe('liens de la page de Noël (scripts/liens-merci-noel.mjs)', () => {
  const CLE = 'cle-des-tests-2026'
  const charger = () => import('../../scripts/liens-merci-noel.mjs')

  test('le prénom du nom Ulule, tel que la page l’accepte', async () => {
    const { prenomDe } = await charger()
    expect(prenomDe('Raphaël Dupont')).toBe('Raphaël')
    expect(prenomDe('  jean-éric  martin')).toBe('Jean-Éric')
    expect(prenomDe('MARIE')).toBe('Marie')
    expect(prenomDe('McDonald Joe')).toBe('McDonald')
    expect(prenomDe('')).toBeNull()
    expect(prenomDe('J.')).toBeNull()
    expect(prenomDe('2pac')).toBeNull()
    for (const nom of ['Raphaël Dupont', 'jean-éric martin', 'Zoë', "d'Artagnan", 'a'.repeat(60)]) {
      const p = prenomDe(nom)
      expect(cleanPrenom(p)).toBe(p)
    }
  })

  test('le lien : prénom encodé, puis la clé', async () => {
    const { lienDe } = await charger()
    const lien = lienDe('Raphaël', CLE)
    expect(lien).toBe(`https://tiroir.app/merci-noel?prenom=Rapha%C3%ABl&cle=${CLE}`)
    const u = new URL(lien)
    expect(cleanPrenom(u.searchParams.get('prenom'))).toBe('Raphaël')
    expect(new URL(lienDe('Anne Sophie', CLE)).searchParams.get('prenom')).toBe('Anne Sophie')
    expect(lienDe(null, CLE)).toBe(`https://tiroir.app/merci-noel?cle=${CLE}`)
  })

  test('une ligne par adresse, contributions dans l’ordre', async () => {
    const { lignes } = await charger()
    const rows = lignes([
      { contributor_name: 'Léa Martin', contributor_email: 'Lea@Ex.fr' },
      { contributor_name: 'Léa M', contributor_email: 'lea@ex.fr' },
      { contributor_name: 'Paul', contributor_email: null },
      { contributor_name: '???', contributor_email: 'x@ex.fr' },
    ], CLE)
    expect(rows.map((r: { email: string }) => r.email)).toEqual(['lea@ex.fr', 'x@ex.fr'])
    expect(rows[0].prenom).toBe('Léa')
    expect(rows[1].prenom).toBe('')
  })
})
