// La pré-prod se reconnaît à sa base : jamais indexée, et ce test casse si
// le middleware cesse de le vérifier.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { assertPreprod, isPreprodSupabaseUrl } from '../lib/preprod'

describe('reconnaître la pré-prod', () => {
  test('seulement l’hôte exact de la pré-prod', () => {
    expect(isPreprodSupabaseUrl('https://qjcwunmfhgkflebguoxo.supabase.co')).toBe(true)
    expect(isPreprodSupabaseUrl('https://qjcwunmfhgkflebguoxo.supabase.co/')).toBe(true)
    for (const url of [undefined, null, '', 'pas une url', 'https://jsduaelevpwflvwhhhvx.supabase.co',
      'https://qjcwunmfhgkflebguoxo.supabase.co.pirate.com', 'https://pirate.com/qjcwunmfhgkflebguoxo.supabase.co']) {
      expect(isPreprodSupabaseUrl(url)).toBe(false)
    }
  })
  test('assertPreprod refuse la prod en le disant', () => {
    expect(() => assertPreprod('https://jsduaelevpwflvwhhhvx.supabase.co')).toThrow(/PROD/)
    expect(() => assertPreprod('https://qjcwunmfhgkflebguoxo.supabase.co')).not.toThrow()
  })
  test('le middleware met tout le site de pré-prod en noindex', () => {
    const src = readFileSync(join(__dirname, '..', 'middleware.ts'), 'utf8')
    expect(src).toMatch(/isPreprodSupabaseUrl\(process\.env\.NEXT_PUBLIC_SUPABASE_URL\)[\s\S]{0,80}X-Robots-Tag', 'noindex, nofollow'/)
  })
})
