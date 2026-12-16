import { describe, expect, test } from 'vitest'
import { sellerStatus, sellerStateOf } from '../lib/market/stripe'

describe('état du compte vendeur (Mes ventes)', () => {
  const acct = (o: Record<string, unknown>) => sellerStateOf({ details_submitted: false, capabilities: {}, requirements: {}, ...o })
  test('pas de compte → pas activé', () => {
    expect(sellerStatus(null)).toBe('none')
  })
  test('formulaire Stripe pas fini → incomplet', () => {
    expect(sellerStatus(acct({ requirements: { currently_due: ['individual.id_number'] } }))).toBe('incomplete')
  })
  test('tout donné, transferts pas encore actifs → en vérification', () => {
    expect(sellerStatus(acct({ details_submitted: true, capabilities: { transfers: 'pending' } }))).toBe('review')
  })
  test('Stripe redemande une pièce après coup → incomplet', () => {
    expect(sellerStatus(acct({ details_submitted: true, capabilities: { transfers: 'inactive' }, requirements: { past_due: ['individual.verification.document'] } }))).toBe('incomplete')
  })
  test('transferts actifs → actif', () => {
    expect(sellerStatus(acct({ details_submitted: true, capabilities: { transfers: 'active' } }))).toBe('active')
  })
})
