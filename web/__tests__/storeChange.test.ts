import { describe, expect, test } from 'vitest'
import { storeChange } from '../../mobile/src/lib/storeChange'

// Premium → Pro dans l'app : jamais deux abonnements payés en même temps.
describe('storeChange', () => {
  const apple = { productIdentifier: 'tiroir_premium_monthly', store: 'APP_STORE' }
  const google = { productIdentifier: 'premiummensuel:premiummensuel', store: 'PLAY_STORE' }
  test('iPhone : Apple remplace seul, dans le même groupe', () => {
    expect(storeChange('ios', [apple])).toEqual({ kind: 'buy' })
  })
  test('Android : l’ancien produit est nommé, sans sa formule', () => {
    expect(storeChange('android', [google])).toEqual({ kind: 'replace', oldProductId: 'premiummensuel' })
  })
  test('abonné dans l’autre store : pas d’achat ici', () => {
    expect(storeChange('android', [apple])).toEqual({ kind: 'other_store' })
    expect(storeChange('ios', [google])).toEqual({ kind: 'other_store' })
  })
  test('rien en cours dans un store : achat simple', () => {
    expect(storeChange('android', [])).toEqual({ kind: 'buy' })
    expect(storeChange('android', [{ productIdentifier: 'x', store: 'PROMOTIONAL' }])).toEqual({ kind: 'buy' })
  })
})
