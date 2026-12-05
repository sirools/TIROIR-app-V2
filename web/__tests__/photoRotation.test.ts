import { describe, expect, test } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { photoRotation, rotAttr, rotationsFor } from '../lib/photoRotation'

const repo = (p: string) => readFileSync(join(__dirname, '..', '..', p), 'utf8')

describe('rotation d’affichage des photos', () => {
  test('ramène toute valeur à un quart de tour connu', () => {
    expect(photoRotation(undefined)).toBe(0)
    expect(photoRotation(null)).toBe(0)
    expect(photoRotation('abc')).toBe(0)
    expect(photoRotation(90)).toBe(90)
    expect(photoRotation(360)).toBe(0)
    expect(photoRotation(450)).toBe(90)
    expect(photoRotation(-90)).toBe(270)
  })

  test("pas d'attribut pour une photo droite", () => {
    expect(rotAttr(0)).toEqual({})
    expect(rotAttr(undefined)).toEqual({})
    expect(rotAttr(270)).toEqual({ 'data-rot': '270' })
  })

  test('les rotations restent alignées sur les photos signées', () => {
    const rows = [
      { storage_path: 'a', rotation: 90 },
      { storage_path: 'b', rotation: 180 },
      { storage_path: 'c' },
    ]
    const signed = [
      { path: 'a', signedUrl: 'https://x/a' },
      { path: 'b', signedUrl: null },
      { path: 'c', signedUrl: 'https://x/c' },
    ]
    expect(rotationsFor(rows, signed)).toEqual([90, 0])
  })

  test('la migration borne la colonne et ne touche pas au fichier', () => {
    const sql = repo('supabase/migrations/20261129100000_photo_rotation.sql')
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS rotation SMALLINT NOT NULL DEFAULT 0')
    expect(sql).toContain('CHECK (rotation IN (0, 90, 180, 270))')
  })

  test('la feuille de style est chargée par le site', () => {
    expect(repo('web/pages/_app.tsx')).toContain("import '../styles/photo-rotation.css'")
  })
})
