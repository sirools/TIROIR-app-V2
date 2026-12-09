// API assureurs : les réponses réelles respectent docs/api-assureurs/openapi.yaml.
// js-yaml et ajv viennent des dépendances de dépendances : s'ils manquent,
// le contrôle de schéma est sauté (le contrôle des routes reste).
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { body, makeWorld } from './insurersFixture'
import { DISCLAIMER } from '../lib/insurersApi'

const require = createRequire(import.meta.url)
const source = readFileSync(join(__dirname, '../../docs/api-assureurs/openapi.yaml'), 'utf8')
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let tools: { yaml: any; Ajv: any } | null = null
try { tools = { yaml: require('js-yaml'), Ajv: require('ajv') } } catch { tools = null }

describe('documentation OpenAPI', () => {
  test('les cinq routes, la mention et les codes d’erreur', () => {
    for (const route of ['/policyholders:', '/policyholders/{policyholderId}/inventory:', '/policyholders/{policyholderId}/claims:', '/claims/{claimId}:', '/claims/{claimId}.pdf:']) {
      expect(source).toContain(`\n  ${route}\n`)
    }
    expect(source).toContain(`const: ${DISCLAIMER}`)
    for (const code of ['invalid_request', 'invalid_api_key', 'consent_revoked', 'not_found', 'objects_out_of_scope', 'rate_limited']) {
      expect(source).toContain(code)
    }
  })

  test.skipIf(!tools)('les réponses de l’API respectent les schémas', async () => {
    const doc = tools!.yaml.load(source)
    const ajv = new tools!.Ajv({ allErrors: true, unknownFormats: 'ignore' })
    ajv.addSchema({ components: doc.components }, 'api')
    const check = (schema: string, value: unknown) => {
      const ok = ajv.validate({ $ref: `api#/components/schemas/${schema}` }, value)
      expect(ok ? null : ajv.errorsText(ajv.errors), schema).toBeNull()
    }

    const w = makeWorld()
    const a = w.addKey('a').key
    const consent = w.grant('a', w.user, [w.c1.id], { share_purchase_prices: true })
    const list = body(await w.call(a, 'GET', 'policyholders'))
    list.data.forEach((p: unknown) => check('Policyholder', p))
    const inventory = body(await w.call(a, 'GET', `policyholders/${consent.id}/inventory`))
    inventory.data.forEach((o: unknown) => check('InventoryItem', o))
    check('Disclaimer', inventory.disclaimer)
    const claim = body(await w.call(a, 'POST', `policyholders/${consent.id}/claims`, { loss_date: '2026-12-01', loss_type: 'fire', collection_id: w.c1.id }))
    check('Claim', claim)
    check('Error', body(await w.call(null, 'GET', 'policyholders')))
    check('Error', body(await w.call(a, 'POST', `policyholders/${consent.id}/claims`, { loss_date: 'x' })))
  })
})
