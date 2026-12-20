import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { payoutBank, payoutBankOf } from '../lib/market/stripe'

const read = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8')

describe('RIB du vendeur : banque et 4 derniers chiffres, relus chez Stripe', () => {
  it('prend le compte par défaut, jamais l’IBAN entier', () => {
    const bank = payoutBankOf({ data: [
      { object: 'bank_account', bank_name: 'AUTRE', last4: '1111', default_for_currency: false, status: 'new' },
      { object: 'bank_account', bank_name: 'BANQUE PRO', last4: '4321', country: 'FR', default_for_currency: true, status: 'verified' },
    ] })
    expect(bank).toEqual({ bankName: 'BANQUE PRO', last4: '4321', country: 'FR', status: 'ok' })
  })

  it('signale un versement en échec ; rien sans compte bancaire', () => {
    expect(payoutBankOf({ data: [{ object: 'bank_account', last4: '9876', status: 'errored' }] })).toMatchObject({ bankName: null, status: 'error' })
    expect(payoutBankOf({ data: [{ object: 'card', last4: '4242' }] })).toBeNull()
    expect(payoutBankOf({})).toBeNull()
  })

  it('lit la liste des comptes externes du compte connecté', async () => {
    const calls: unknown[] = []
    const stripe = (async (method: string, path: string, params: unknown) => {
      calls.push([method, path, params])
      return { data: [{ object: 'bank_account', bank_name: 'B', last4: '0001' }] }
    }) as never
    expect((await payoutBank(stripe, 'acct_1'))?.last4).toBe('0001')
    expect(calls[0]).toEqual(['GET', '/v1/accounts/acct_1/external_accounts', { object: 'bank_account', limit: 5 }])
  })

  it('Tiroir n’enregistre pas de RIB : aucune écriture en base', () => {
    const page = read('pages/ventes/index.tsx')
    expect(page).toContain('payoutBank(stripeClient(env), seller.stripe_account_id)')
    expect(read('lib/market/stripe.ts')).not.toMatch(/from\('market_.*'\)\.(insert|upsert|update)\([^)]*last4/)
  })

  it('pas à pas et lecteur d’écran, dans les 4 langues', () => {
    for (const l of ['fr', 'en', 'es', 'de']) {
      const b = JSON.parse(read(`../design/i18n/site/${l}.json`)).auctions.board
      for (const k of ['payStepsTitle', 'payStep1', 'payStep2', 'payStep3', 'payStep4', 'payStepDone', 'payBank', 'payBankEndsWith', 'payBankPrivacy']) expect(b[k], `${l}.${k}`).toBeTruthy()
      expect(b.payStep1).toContain(b.payStart)
    }
  })
})
