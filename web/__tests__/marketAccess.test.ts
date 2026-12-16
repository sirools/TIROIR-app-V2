// Tiroir Market derrière son drapeau : chaque page et chaque API du Market
// passe par la garde (404 si le Market est éteint ou si le compte n'est pas
// dans market_access), et l'admin du Market par la garde du propriétaire.
// Webhook et cron ont leur propre authentification (signature Stripe,
// CRON_SECRET).
import { readdirSync, readFileSync, statSync } from 'fs'
import { join } from 'path'
import { describe, expect, test } from 'vitest'
import { marketSwitchOn } from '../lib/market/config'
import { LEBONCOIN_DEPOSIT_URL, leboncoinBridge } from '../lib/leboncoin'

const ROOT = join(__dirname, '..')
const walk = (dir: string): string[] => readdirSync(join(ROOT, dir)).flatMap(f => {
  const p = join(dir, f)
  return statSync(join(ROOT, p)).isDirectory() ? walk(p) : [p]
})
const src = (p: string) => readFileSync(join(ROOT, p), 'utf8')

describe('garde du Market', () => {
  test.each(walk('pages/market'))('%s passe par requireMarketPage', file => {
    expect(src(file)).toMatch(/const g = await requireMarketPage\(ctx\)\s+if \(!g\.ok\) return g\.result/)
  })

  const apis = walk('pages/api/market').filter(f => !f.includes('stripe/webhook'))
  test.each(apis)('%s passe par requireMarketApi', file => {
    expect(src(file)).toMatch(/const m = await requireMarketApi\(req, res\)\s+if \(!m\) return/)
  })

  test('le webhook vérifie la signature avant tout', () => {
    const s = src('pages/api/market/stripe/webhook.ts')
    expect(s.indexOf('verifyMarketSignature(')).toBeLessThan(s.indexOf('handleMarketEvent('))
    expect(s).toContain('bodyParser: false')
  })

  test('le cron exige CRON_SECRET', () => {
    expect(src('pages/api/cron/market.ts')).toContain('CRON_SECRET')
  })

  test('admin du Market : propriétaire seul', () => {
    expect(src('pages/admin/market.tsx')).toContain('requireTorixOwnerPage(ctx)')
    expect(src('pages/api/admin/market.ts')).toContain('requireTorixOwnerApi(req, res)')
  })

  test('« Recevoir les paiements en ligne » (Mes ventes) est calculé côté serveur', () => {
    const s = src('pages/ventes/index.tsx')
    expect(s).toContain('await marketAllowed(')
    expect(s).toContain('{payments &&')
  })

  test('interrupteur : éteint par défaut', () => {
    expect(marketSwitchOn({})).toBe(false)
    expect(marketSwitchOn({ MARKET_ENABLED: '0' })).toBe(false)
    expect(marketSwitchOn({ MARKET_ENABLED: '1' })).toBe(true)
  })
})

describe('Leboncoin', () => {
  test('passerelle manuelle : page de dépôt officielle, rien d’automatisé', () => {
    const b = leboncoinBridge()
    expect(b.kind).toBe('manual')
    expect(b.depositUrl()).toBe(LEBONCOIN_DEPOSIT_URL)
    expect(src('components/listing/ListingPanel.tsx')).toContain('leboncoinBridge().depositUrl()')
  })
})
