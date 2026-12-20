// Aperçu Facebook d'une fiche de vente : balises lisibles par le robot,
// sans mot de passe ni redirection, jamais le prix d'achat, rien pour un
// partage protégé.
import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { GetServerSidePropsContext } from 'next'
import { isLinkPreviewBot, oneLineDescription, saleImagePath, siteOrigin } from '../lib/linkPreview'
import { fakeDb } from './support/fakeDb'

const SELLER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const OBJECT = '44444444-4444-4444-8444-444444444444'
let db: ReturnType<typeof fakeDb>

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'https://exemple.supabase.co'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= 'cle-publique-de-test'
})
vi.mock('@supabase/supabase-js', () => ({ createClient: () => db.admin }))

beforeEach(() => {
  db = fakeDb({
    share_links: [
      { token: 'partageVision16', user_id: SELLER, object_ids: [OBJECT], options: {}, expires_at: null, is_archived: false },
      { token: 'partageSecret1', user_id: SELLER, object_ids: [OBJECT], options: { password_protected: true, password_hash: 'x' }, expires_at: null, is_archived: false },
    ],
    objects: [{
      id: OBJECT, user_id: SELLER, title: 'Apple Vision Pro', status: 'for_sale', quantity: 1, created_at: '2026-03-01T00:00:00Z',
      purchase_date: null, purchase_price: 3999, description: 'Peu servi', attributes: { 'État': 'Très bon état', Stockage: '256 Go' },
      sale_price: 3000, sale_price_lot: null, user_value: 2500, market_value: null, value_currency: 'EUR', value_sources: null,
    }],
    profiles: [{ id: SELLER, display_name: 'Clément Ougier', plan: 'free', pro_expires_at: null }],
  }, {})
})

const ctx = (token: string, ua = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)') => ({
  params: { token, objectId: OBJECT },
  locale: 'fr',
  req: { headers: { host: 'tiroir.app', 'user-agent': ua, cookie: '' } },
  res: { setHeader: () => {} },
}) as unknown as GetServerSidePropsContext

describe('robots d’aperçu', () => {
  test('Facebook, WhatsApp, Messenger sont reconnus ; un navigateur ou Google non', () => {
    expect(isLinkPreviewBot('facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)')).toBe(true)
    expect(isLinkPreviewBot('WhatsApp/2.23.20.0')).toBe(true)
    expect(isLinkPreviewBot('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1')).toBe(false)
    expect(isLinkPreviewBot('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)')).toBe(false)
    expect(isLinkPreviewBot(null)).toBe(false)
  })

  test('description sur une ligne, 300 caractères au plus', () => {
    expect(oneLineDescription('a\n b   c')).toBe('a b c')
    expect(oneLineDescription('x'.repeat(400))).toHaveLength(300)
  })

  test('adresse absolue : https en ligne, http en local', () => {
    expect(siteOrigin('tiroir.app')).toBe('https://tiroir.app')
    expect(siteOrigin('localhost:3000')).toBe('http://localhost:3000')
  })
})

describe('fiche de vente /s/<jeton>/<objet>/vente', () => {
  test('titre, prix et état dans l’aperçu, image absolue et stable, jamais le prix d’achat', async () => {
    const { getServerSideProps } = await import('../pages/s/[token]/[objectId]/vente')
    const { props } = await getServerSideProps(ctx('partageVision16')) as { props: Record<string, unknown> }
    const preview = props.preview as { url: string; image: string; description: string }
    expect(preview.url).toBe(`https://tiroir.app/s/partageVision16/${OBJECT}/vente`)
    expect(preview.image).toBe(`https://tiroir.app${saleImagePath('partageVision16', OBJECT)}`)
    expect(preview.description).toMatch(/^3\s?000\s?€ · Très bon état\. Faites une offre à Clément sur Tiroir/u)
    expect(JSON.stringify(props)).not.toContain('3999')
    expect(JSON.stringify(props)).not.toMatch(/3\s?999/u)
  })

  test('partage protégé : ni photo ni prix pour le robot', async () => {
    const { getServerSideProps } = await import('../pages/s/[token]/[objectId]/vente')
    const { props } = await getServerSideProps(ctx('partageSecret1')) as { props: Record<string, unknown> }
    expect(props.error).toBe('gated')
    expect(props.preview).toEqual({ url: `https://tiroir.app/s/partageSecret1/${OBJECT}/vente`, image: null, description: null })
  })
})
