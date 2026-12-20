import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { coffreSlots, createCoffre, decryptFile, encryptFile, isSlotId, openCoffre } from '../lib/coffre'

const web = (p: string) => readFileSync(path.resolve(__dirname, '..', p), 'utf8')

describe('coffre du fondateur', () => {
  test('aller-retour : le fichier et son nom reviennent intacts', async () => {
    const { header, key } = await createCoffre('une phrase secrète assez longue')
    const bytes = new Uint8Array([1, 2, 3, 250, 0, 7])
    const blob = await encryptFile(key, { name: 'avis-2026.pdf', type: 'application/pdf', bytes })
    expect(Buffer.from(blob).includes(Buffer.from('avis-2026'))).toBe(false)
    const k2 = await openCoffre('une phrase secrète assez longue', header)
    expect(k2).not.toBeNull()
    const back = await decryptFile(k2!, blob)
    expect(back.name).toBe('avis-2026.pdf')
    expect(back.type).toBe('application/pdf')
    expect([...back.bytes]).toEqual([...bytes])
  }, 30_000)

  test('mauvaise phrase : refusée', async () => {
    const { header } = await createCoffre('la bonne phrase secrète')
    expect(await openCoffre('une autre phrase', header)).toBeNull()
  }, 30_000)

  test('les cases couvrent les avis d’imposition des quatre dernières années', () => {
    const ids = coffreSlots(new Date('2026-12-20')).map(s => s.id)
    expect(ids).toEqual(expect.arrayContaining(['avis-2026', 'avis-2025', 'avis-2024', 'avis-2023']))
    expect(ids.every(isSlotId)).toBe(true)
  })

  test('la route est réservée au propriétaire et ne déchiffre rien', () => {
    const route = web('pages/api/admin/coffre.ts')
    expect(route).toContain('requireTorixOwnerApi')
    expect(route).not.toMatch(/decrypt|deriveKey/)
  })
})
