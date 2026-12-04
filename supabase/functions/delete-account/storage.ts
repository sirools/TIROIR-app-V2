// Effacement des fichiers d'un compte, sans dépendance à Deno ni à
// supabase-js (testé depuis web/__tests__/deleteAccountStorage.test.ts).
//
// Tout ce qu'un compte dépose vit sous `<user_id>/` dans deux buckets :
// - object-images : objets, zooms, brouillons, avatar, couvertures de
//   collections (`collections/`), photos et vignettes de scènes (`scenes/`) ;
// - object-documents : factures, notices, assurances.
// On parcourt donc tout le dossier, plutôt que de partir des lignes en base :
// les fichiers sans ligne (scènes, couvertures, orphelins) partent aussi.

export const USER_BUCKETS = ['object-images', 'object-documents'] as const

const PAGE = 1000

type Entry = { name: string; id: string | null }

/** Le strict nécessaire de `supabase.storage.from(bucket)`. */
export interface BucketApi {
  list(prefix: string, options: { limit: number; offset: number }): Promise<{ data: Entry[] | null; error: unknown }>
  remove(paths: string[]): Promise<{ error: unknown }>
}

/** Tous les fichiers sous `prefix`, sous-dossiers compris (un dossier a `id: null`). */
export async function listAllFiles(bucket: BucketApi, prefix: string): Promise<string[]> {
  const files: string[] = []
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await bucket.list(prefix, { limit: PAGE, offset })
    if (error) throw new Error(`list ${prefix}: ${String((error as { message?: string }).message ?? error)}`)
    const entries = data ?? []
    for (const e of entries) {
      const path = `${prefix}/${e.name}`
      if (e.id === null) files.push(...await listAllFiles(bucket, path))
      else files.push(path)
    }
    if (entries.length < PAGE) return files
  }
}

/** Efface tous les fichiers du compte dans un bucket ; renvoie leur nombre. */
export async function removeUserFiles(bucket: BucketApi, userId: string): Promise<number> {
  if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new Error('identifiant de compte invalide')
  const paths = await listAllFiles(bucket, userId)
  for (let i = 0; i < paths.length; i += PAGE) {
    const { error } = await bucket.remove(paths.slice(i, i + PAGE))
    if (error) throw new Error(`remove: ${String((error as { message?: string }).message ?? error)}`)
  }
  return paths.length
}
