import { describe, expect, test } from 'vitest'
import { MIN_PASSWORD_LENGTH, isLongEnough, passwordStrength } from '../lib/password'

describe('mots de passe', () => {
  test('12 caractères au moins, seule règle bloquante', () => {
    expect(MIN_PASSWORD_LENGTH).toBe(12)
    expect(isLongEnough('a'.repeat(11))).toBe(false)
    expect(isLongEnough('a'.repeat(12))).toBe(true)
    expect(passwordStrength('Xk9!vR2#qL7')).toBe('tooShort')
  })

  test('mots et suites connus : faible, même longs', () => {
    expect(passwordStrength('motdepasse2026')).toBe('weak')
    expect(passwordStrength('Tiroir2026!!')).toBe('weak')
    expect(passwordStrength('azertyuiop12')).toBe('weak')
    expect(passwordStrength('123456789012')).toBe('weak')
    expect(passwordStrength('aaaaaaaaaaaaaaaa')).toBe('weak')
    expect(passwordStrength('MotDePasse!2026')).toBe('weak')
  })

  test('variété et longueur font la robustesse', () => {
    expect(passwordStrength('lampebleuevg')).toBe('weak')
    expect(passwordStrength('Lampebleue7g')).toBe('fair')
    expect(passwordStrength('Lampe-bleue7g')).toBe('strong')
    // Une phrase de quelques mots, sans majuscule ni chiffre : solide.
    expect(passwordStrength('la lampe bleue du grenier')).toBe('strong')
  })
})
