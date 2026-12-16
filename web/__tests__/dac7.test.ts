// Déclaration fiscale des vendeurs (DAC7) : seuils, trimestres, vérification
// des informations fiscales, chiffrement, calendrier des demandes et
// relances, récapitulatifs de janvier, export.
import { describe, expect, test, vi } from 'vitest'

vi.mock('../lib/market/alerts', () => ({ alertFounder: vi.fn(async () => true) }))

import {
  dac7Csv, isReportable, maskedIdentity, nextTaxStep, parseTaxIdentity, sellerYears, shouldAsk,
  validFrenchTin, validIban, validSiren, type ReleasedOrder,
} from '../lib/market/dac7'
import { dac7Tick, openIdentity, saveTaxProfile, sealIdentity, taxProfileOf } from '../lib/market/dac7Server'
import { alertFounder } from '../lib/market/alerts'
import { fakeDb } from './support/fakeDb'

process.env.SUPABASE_SERVICE_ROLE_KEY ??= 'clé-de-test'
const DAY = 86_400_000
const sale = (over: Partial<ReleasedOrder> & { at: string }): ReleasedOrder & Record<string, unknown> => ({
  seller_id: 's1', status: 'fonds_verses', released_at: over.at, seller_net_cents: 5_700, seller_fee_ht_cents: 250, seller_fee_vat_cents: 50,
  stripe_mode: 'test', ...over,
})
const person = {
  kind: 'individual', firstName: ' Ada ', lastName: 'Lovelace', birthDate: '1990-05-12',
  address: { line1: '12 rue des Lilas', postalCode: '75011', city: 'Paris', country: 'fr' },
  tin: '30 23 217 600 053', tinCountry: 'FR', iban: 'FR76 3000 6000 0112 3456 7890 189',
}

describe('seuils et trimestres', () => {
  test('ventes versées de l’année, par trimestre ; remboursées et autres années à part', () => {
    const [s] = sellerYears([
      sale({ at: '2026-02-10T10:00:00Z' }),
      sale({ at: '2026-05-01T10:00:00Z' }),
      sale({ at: '2026-05-02T10:00:00Z', status: 'rembourse' }),
      sale({ at: '2025-12-31T23:00:00Z' }),
      sale({ at: '2026-12-31T23:59:00Z', seller_net_cents: 1_000 }),
    ], 2026)
    expect([s.sales, s.netCents, s.feeCents]).toEqual([3, 12_400, 900])
    expect(s.quarters.map(q => q.sales)).toEqual([1, 1, 0, 1])
    expect(s.quarters[3].netCents).toBe(1_000)
  })

  test('à déclarer : 30 ventes, ou plus de 2 000 € ; demande un peu avant', () => {
    expect(isReportable({ sales: 29, netCents: 200_000 })).toBe(false)
    expect(isReportable({ sales: 30, netCents: 1 })).toBe(true)
    expect(isReportable({ sales: 1, netCents: 200_001 })).toBe(true)
    expect(shouldAsk({ sales: 24, netCents: 149_999 })).toBe(false)
    expect(shouldAsk({ sales: 25, netCents: 0 })).toBe(true)
    expect(shouldAsk({ sales: 1, netCents: 150_000 })).toBe(true)
  })

  test('demande, deux relances à 30 jours, puis versements retenus', () => {
    const t0 = Date.parse('2026-03-01T00:00:00Z')
    const p = { requested_at: new Date(t0).toISOString(), reminders: 0, last_reminder_at: null, held_at: null, completed_at: null }
    expect(nextTaxStep(null, t0)).toBe('request')
    expect(nextTaxStep(p, t0 + 29 * DAY)).toBeNull()
    expect(nextTaxStep(p, t0 + 30 * DAY)).toBe('remind')
    expect(nextTaxStep({ ...p, reminders: 2, last_reminder_at: new Date(t0 + 60 * DAY).toISOString() }, t0 + 89 * DAY)).toBeNull()
    expect(nextTaxStep({ ...p, reminders: 2, last_reminder_at: new Date(t0 + 60 * DAY).toISOString() }, t0 + 90 * DAY)).toBe('hold')
    expect(nextTaxStep({ ...p, completed_at: new Date(t0).toISOString() }, t0 + 400 * DAY)).toBeNull()
  })
})

describe('informations fiscales', () => {
  test('numéro fiscal français (exemple de l’OCDE), SIREN, IBAN', () => {
    expect(validFrenchTin('3023217600053')).toBe(true)
    expect(validFrenchTin('3023217600054')).toBe(false)
    expect(validFrenchTin('4023217600053')).toBe(false)
    expect(validSiren('732829320')).toBe(true)
    expect(validSiren('732829321')).toBe(false)
    expect(validIban('FR76 3000 6000 0112 3456 7890 189')).toBe(true)
    expect(validIban('FR76 3000 6000 0112 3456 7890 188')).toBe(false)
  })

  test('particulier : normalisé ; champs fautifs nommés ; mineur refusé', () => {
    const ok = parseTaxIdentity(person, Date.parse('2026-12-16'))
    expect(ok).toMatchObject({ ok: true, value: { firstName: 'Ada', tin: '3023217600053', iban: 'FR7630006000011234567890189', address: { country: 'FR' } } })
    const bad = parseTaxIdentity({ ...person, tin: '123', birthDate: '2012-01-01', address: { ...person.address, city: '' } }, Date.parse('2026-12-16'))
    expect(bad).toEqual({ ok: false, fields: ['city', 'birthDate', 'tin'] })
  })

  test('société : raison sociale et SIREN', () => {
    const r = parseTaxIdentity({ kind: 'entity', legalName: 'Atelier SAS', address: person.address, tin: '732 829 320', tinCountry: 'FR', vatNumber: 'FR40732829320' })
    expect(r).toMatchObject({ ok: true, value: { kind: 'entity', tin: '732829320', vatNumber: 'FR40732829320' } })
  })

  test('chiffrées et liées au compte ; jamais remontées en entier', () => {
    const v = (parseTaxIdentity(person) as { ok: true; value: Parameters<typeof sealIdentity>[1] }).value
    const sealed = sealIdentity('u1', v)
    expect(sealed).not.toContain('3023217600053')
    expect(openIdentity('u1', sealed)).toEqual(v)
    expect(openIdentity('u2', sealed)).toBeNull()
    expect(maskedIdentity(v).tin).toBe('•••• 053')
  })
})

describe('calendrier', () => {
  const orders = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `o${i}`, ...sale({ at: `2026-03-${String(1 + (i % 28)).padStart(2, '0')}T10:00:00Z` }) }))

  test('près du seuil : demande, relances, retenue ; la fiche donnée lève la retenue', async () => {
    const { admin: db, tables } = fakeDb({ market_orders: orders(25), market_tax_profiles: [], market_notifications: [] }, {})
    const t0 = Date.parse('2026-04-01T08:00:00Z')
    expect(await dac7Tick(db, 'test', new Date(t0))).toMatchObject({ requested: 1 })
    expect(await dac7Tick(db, 'test', new Date(t0 + DAY))).toMatchObject({ requested: 0, reminded: 0 })
    expect(await dac7Tick(db, 'test', new Date(t0 + 30 * DAY))).toMatchObject({ reminded: 1 })
    expect(await dac7Tick(db, 'test', new Date(t0 + 60 * DAY))).toMatchObject({ reminded: 1 })
    expect(await dac7Tick(db, 'test', new Date(t0 + 90 * DAY))).toMatchObject({ held: 1 })
    const kinds = tables.market_notifications.map(n => n.kind)
    expect(kinds).toEqual(['tax_request', 'tax_reminder', 'tax_reminder', 'tax_held'])
    expect((await taxProfileOf(db, 's1'))?.held_at).toBeTruthy()

    expect(await saveTaxProfile(db, 's1', person)).toEqual({ ok: true })
    const p = await taxProfileOf(db, 's1')
    expect([p?.held_at, !!p?.completed_at, p?.kind]).toEqual([null, true, 'individual'])
    expect(await dac7Tick(db, 'test', new Date(t0 + 200 * DAY))).toMatchObject({ requested: 0, reminded: 0, held: 0 })
  })

  test('sous le seuil : rien', async () => {
    const { admin: db } = fakeDb({ market_orders: orders(3), market_tax_profiles: [], market_notifications: [] }, {})
    expect(await dac7Tick(db, 'test', new Date('2026-04-01T08:00:00Z'))).toEqual({ requested: 0, reminded: 0, held: 0, recaps: 0 })
  })

  test('janvier : un récapitulatif par vendeur payé, une seule fois, et l’alerte au fondateur', async () => {
    const { admin: db, tables } = fakeDb({
      market_orders: [...orders(2), { id: 'x', ...sale({ seller_id: 's2', at: '2026-11-03T10:00:00Z' }) }],
      market_tax_profiles: [], market_notifications: [], market_tax_years: [],
    }, {})
    expect(await dac7Tick(db, 'test', new Date('2027-01-01T09:00:00Z'))).toMatchObject({ recaps: 0 })
    expect(await dac7Tick(db, 'test', new Date('2027-01-02T09:00:00Z'))).toMatchObject({ recaps: 2 })
    expect(await dac7Tick(db, 'test', new Date('2027-01-02T10:00:00Z'))).toMatchObject({ recaps: 0 })
    expect(alertFounder).toHaveBeenCalledTimes(1)
    const s1 = (tables.market_notifications as { kind: string; payload: Record<string, string> }[]).find(n => n.kind === 'tax_recap' && n.payload.sales === '2')!
    expect(s1.payload).toMatchObject({ year: '2026', path: '/ventes#fiscal' })
    expect(s1.payload.quarters).toMatch(/^T1 : 2 · /)
  })
})

describe('export', () => {
  test('CSV : identité, totaux et trimestres ; fiche absente signalée', () => {
    const [s] = sellerYears([sale({ at: '2026-02-10T10:00:00Z' })], 2026)
    const v = (parseTaxIdentity(person) as { ok: true; value: never }).value
    const csv = dac7Csv([{ seller: s, identity: v, email: 'ada@test.fr' }, { seller: { ...s, sellerId: 's2' }, identity: null, email: null }])
    const [head, ada, missing] = csv.replace('﻿', '').trim().split('\r\n')
    expect(head.split(';')).toHaveLength(28)
    expect(ada).toContain('particulier;Lovelace;Ada;1990-05-12;12 rue des Lilas;75011;Paris;FR;3023217600053;FR;;FR7630006000011234567890189;ada@test.fr;1;57,00;3,00;1;57,00;3,00;0;0,00;0,00')
    expect(missing.startsWith('à compléter;')).toBe(true)
  })
})
