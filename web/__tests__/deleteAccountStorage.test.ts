import { describe, expect, test } from 'vitest'
import { listAllFiles, removeUserFiles, type BucketApi } from '../../supabase/functions/delete-account/storage'

const UID = '0b6f6a3e-1c2d-4e5f-8a9b-0c1d2e3f4a5b'
const OTHER = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'

/** Faux bucket : un arbre de fichiers, listé comme Supabase (dossiers à id null, pagination). */
function fakeBucket(files: string[]) {
  const store = new Set(files)
  const removed: string[][] = []
  const api: BucketApi = {
    async list(prefix, { limit, offset }) {
      const children = new Map<string, boolean>()
      for (const f of store) {
        if (!f.startsWith(prefix + '/')) continue
        const rest = f.slice(prefix.length + 1)
        const [head, ...tail] = rest.split('/')
        children.set(head, children.get(head) || tail.length > 0)
      }
      const entries = [...children].sort().map(([name, isDir]) => ({ name, id: isDir ? null : `id-${name}` }))
      return { data: entries.slice(offset, offset + limit), error: null }
    },
    async remove(paths) {
      removed.push(paths)
      for (const p of paths) store.delete(p)
      return { error: null }
    },
  }
  return { api, store, removed }
}

describe('suppression de compte : fichiers', () => {
  test('tout le dossier du compte part, scènes, couvertures et documents compris', async () => {
    const mine = [
      `${UID}/obj1/photo.jpg`, `${UID}/obj1/photo_zoom.jpg`,
      `${UID}/avatar/a.jpg`, `${UID}/drafts/d1/p.jpg`,
      `${UID}/collections/c1/cover.jpg`,
      `${UID}/scenes/s1.jpg`, `${UID}/scenes/s1/thumb_0.png`,
    ]
    const { api, store } = fakeBucket([...mine, `${OTHER}/obj9/photo.jpg`])
    expect(await removeUserFiles(api, UID)).toBe(mine.length)
    expect([...store]).toEqual([`${OTHER}/obj9/photo.jpg`])
  })

  test('plus de 1000 fichiers : listés page par page, effacés par lots', async () => {
    const many = Array.from({ length: 2500 }, (_, i) => `${UID}/obj/${String(i).padStart(4, '0')}.jpg`)
    const { api, store, removed } = fakeBucket(many)
    expect((await listAllFiles(api, UID)).length).toBe(2500)
    expect(await removeUserFiles(api, UID)).toBe(2500)
    expect(store.size).toBe(0)
    expect(removed.map(r => r.length)).toEqual([1000, 1000, 500])
  })

  test('refuse un identifiant qui ne ressemble pas à un compte', async () => {
    const { api } = fakeBucket([`${UID}/a.jpg`])
    await expect(removeUserFiles(api, '')).rejects.toThrow()
    await expect(removeUserFiles(api, '../x')).rejects.toThrow()
  })

  test('une erreur du stockage remonte au lieu d’être ignorée', async () => {
    const api: BucketApi = {
      async list() { return { data: null, error: { message: 'boom' } } },
      async remove() { return { error: null } },
    }
    await expect(removeUserFiles(api, UID)).rejects.toThrow('boom')
  })
})
