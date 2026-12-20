import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { computeFinancement, DEFAULT_FINANCEMENT, mensualiteParEuro } from '../lib/financement'

const base = { ...DEFAULT_FINANCEMENT }

describe('simulateur de financement', () => {
  test('mensualité : 200 000 € à 3,5 % sur 20 ans ≈ 1 160 €/mois hors assurance', () => {
    expect(200000 * mensualiteParEuro(3.5, 20, 0)).toBeCloseTo(1160, -1)
  })

  test('salaire CDI et co-emprunteur : capacité au plafond de 35 %', () => {
    const r = computeFinancement({ ...base, salBrut: 70000, tauxNet: 0.77, salCo: 1500 })
    const revenus = (70000 * 0.77) / 12 + 1500
    expect(r.revenusRetenus).toBeCloseTo(revenus, 6)
    expect(r.mensualiteMax).toBeCloseTo(revenus * 0.35, 6)
    expect(r.capacite).toBeGreaterThan(390000)
    expect(r.capacite).toBeLessThan(410000)
  })

  test('sans bilans, les revenus d’entreprise ne comptent pas', () => {
    const r = computeFinancement({ ...base, nPro: 100, poids: 0 })
    expect(r.netEntreprise).toBeGreaterThan(0)
    expect(r.revenusRetenus).toBe(0)
    expect(r.clientsPro).toBeNull()
  })

  test('les crédits en cours réduisent la mensualité possible', () => {
    const a = computeFinancement({ ...base, salBrut: 60000 })
    const b = computeFinancement({ ...base, salBrut: 60000, creditsEnCours: 300 })
    expect(a.mensualiteMax - b.mensualiteMax).toBeCloseTo(300, 6)
  })

  test('le leasing d’un véhicule compte comme une charge', () => {
    const a = computeFinancement({ ...base, salBrut: 70000 })
    const b = computeFinancement({ ...base, salBrut: 70000, leasing: 350 })
    expect(a.mensualiteMax - b.mensualiteMax).toBeCloseTo(350, 6)
    expect(b.capacite).toBeLessThan(a.capacite)
  })

  test('verdict : revenus suffisants mais apport léger', () => {
    const r = computeFinancement({ ...base, salBrut: 70000, salCo: 1500, apportBiens: 10000 })
    expect(r.verdict).toBe('apport')
    const ok = computeFinancement({ ...base, salBrut: 70000, salCo: 1500, apportBiens: 60000 })
    expect(ok.verdict).toBe('ok')
  })

  test('le PERCO ne compte que s’il est débloquable', () => {
    expect(computeFinancement({ ...base, perco: 10000 }).apport).toBe(0)
    expect(computeFinancement({ ...base, perco: 10000, percoOk: true }).apport).toBe(10000)
  })

  test('dépôt public : les valeurs par défaut ne contiennent aucune donnée personnelle', () => {
    expect(DEFAULT_FINANCEMENT.salBrut).toBe(0)
    expect(DEFAULT_FINANCEMENT.salCo).toBe(0)
    expect(DEFAULT_FINANCEMENT.apportBiens).toBe(0)
    const page = readFileSync(path.resolve(__dirname, '..', 'pages/admin/financement.tsx'), 'utf8')
    expect(page).toContain('requireTorixOwnerPage')
  })
})

describe('valeur de la start-up', () => {
  test('ARR × multiple, plus la trésorerie', async () => {
    const { computeValorisation } = await import('../lib/financement')
    const v = computeValorisation({ ...base, nPro: 10, pPro: 50, nEnt: 2, pEnt: 200, nApp: 10, pApp: 10 }, { multipleBas: 3, multipleHaut: 8, tresorerie: 5000 })
    expect(v.mrr).toBe(500 + 600)
    expect(v.arr).toBe(13200)
    expect(v.bas).toBe(13200 * 3 + 5000)
    expect(v.haut).toBe(13200 * 8 + 5000)
  })
})
