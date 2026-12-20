import { describe, expect, it } from 'vitest'
import { anonKey, likeable, memberKey, parseAnonId, summarize } from '../lib/likes'

describe('« J\'aime » : règles', () => {
  it('n\'accepte qu\'un identifiant de visiteur tiré par le serveur (UUID v4)', () => {
    expect(parseAnonId('3f2b8c1e-7d4a-4b9e-9c2d-1a2b3c4d5e6f')).toBe('3f2b8c1e-7d4a-4b9e-9c2d-1a2b3c4d5e6f')
    expect(parseAnonId('3F2B8C1E-7D4A-4B9E-9C2D-1A2B3C4D5E6F')).toBe('3f2b8c1e-7d4a-4b9e-9c2d-1a2b3c4d5e6f')
    expect(parseAnonId('nimporte-quoi')).toBeNull()
    expect(parseAnonId(42)).toBeNull()
    expect(parseAnonId(null)).toBeNull()
  })

  it('compte les « j\'aime » par objet et reconnaît ceux du visiteur, sous chacune de ses clés', () => {
    const rows = [
      { object_id: 'a', visitor_key: memberKey('u1') },
      { object_id: 'a', visitor_key: anonKey('h1') },
      { object_id: 'b', visitor_key: anonKey('h2') },
      { object_id: 'z', visitor_key: anonKey('h1') },
    ]
    const out = summarize(rows, [memberKey('u9'), anonKey('h1')], ['a', 'b', 'c'])
    expect(out).toEqual({ a: { count: 2, liked: true }, b: { count: 1, liked: false }, c: { count: 0, liked: false } })
    expect(out.z).toBeUndefined()
  })

  it('montre le cœur sur ce qu\'on peut acheter, jamais sur un objet vendu, donné ou perdu', () => {
    expect(likeable({ status: 'owned' }, true, false)).toBe(true)
    expect(likeable({ status: 'owned' }, false, true)).toBe(true)
    expect(likeable({ status: 'for_sale' }, false, false)).toBe(true)
    expect(likeable({ status: 'owned' }, false, false)).toBe(false)
    expect(likeable({ status: 'sold' }, true, true)).toBe(false)
    expect(likeable({ status: 'given' }, true, false)).toBe(false)
    expect(likeable({ status: 'lost' }, true, false)).toBe(false)
  })
})
