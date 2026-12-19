// Espace étudiant, côté serveur seulement (clé service) : purge des
// promotions terminées. Appelée chaque nuit par /api/cron/etudiants, ou à la
// main depuis /admin/etudiants.
//
// Ordre, pour chaque promotion dont la date de fin est passée :
//   1. figer ses chiffres (le tableau de bord les garde) ;
//   2. pour chaque compte : supprimer ses photos du stockage, puis le
//      compte (auth). Profil, objets, collections, brouillons, dépenses
//      suivent par ON DELETE CASCADE ; le retour de fin de parcours reste,
//      sans lien avec le compte (ON DELETE SET NULL) ;
//   3. marquer la promotion purgée, seulement s'il ne reste aucun compte.
// Un échec sur un compte n'arrête pas les autres : la nuit suivante reprend.
import { timingSafeEqual } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'

const BUCKET = 'object-images'

export type PurgeReport = {
  cohorts: number
  accountsDeleted: number
  filesDeleted: number
  failures: { userId: string; step: string; message: string }[]
  purged: string[]
}

/** Chemins du stockage d'un compte : ceux que ses lignes connaissent, et ce qui traîne sous son dossier. */
async function storagePathsOf(db: SupabaseClient, userId: string): Promise<string[]> {
  const paths = new Set<string>()
  for (const table of ['object_images', 'ai_draft_images'] as const) {
    const { data } = await db.from(table).select('storage_path, zoom_path').eq('user_id', userId)
    for (const r of (data ?? []) as { storage_path: string; zoom_path: string | null }[]) {
      if (r.storage_path) paths.add(r.storage_path)
      if (r.zoom_path) paths.add(r.zoom_path)
    }
  }
  // Fichiers déposés sans ligne (envoi interrompu) : un niveau de dossiers
  // sous le compte suffit (<compte>/<objet>/…, <compte>/drafts/<brouillon>/…).
  const walk = async (prefix: string, depth: number) => {
    const { data } = await db.storage.from(BUCKET).list(prefix, { limit: 1000 })
    for (const f of data ?? []) {
      const full = `${prefix}/${f.name}`
      if (f.id) paths.add(full)
      else if (depth > 0) await walk(full, depth - 1)
    }
  }
  await walk(userId, 2)
  return [...paths]
}

/**
 * Supprime les photos d'un compte, puis le compte. Renvoie le nombre de
 * fichiers supprimés ; lève une erreur portant `step` (storage / account).
 * Aussi utilisée par scripts/preprod-atelier-comptes.ts (remise à zéro).
 */
export async function deleteAccountWithFiles(db: SupabaseClient, userId: string): Promise<number> {
  const paths = await storagePathsOf(db, userId)
  for (let i = 0; i < paths.length; i += 100) {
    const { error: rmError } = await db.storage.from(BUCKET).remove(paths.slice(i, i + 100))
    if (rmError) throw Object.assign(new Error(rmError.message), { step: 'storage' })
  }
  const { error: delError } = await db.auth.admin.deleteUser(userId)
  if (delError) throw Object.assign(new Error(delError.message), { step: 'account' })
  return paths.length
}

export async function purgeEndedCohorts(db: SupabaseClient): Promise<PurgeReport> {
  const report: PurgeReport = { cohorts: 0, accountsDeleted: 0, filesDeleted: 0, failures: [], purged: [] }
  const { data, error } = await db.rpc('student_cohorts_to_purge')
  if (error) throw new Error(`student_cohorts_to_purge : ${error.message}`)

  for (const row of (data ?? []) as { cohort_id: string; user_ids: string[] }[]) {
    report.cohorts++
    const frozen = await db.rpc('freeze_student_cohort_stats', { p_cohort: row.cohort_id })
    if (frozen.error) {
      report.failures.push({ userId: '-', step: 'freeze', message: frozen.error.message })
      continue
    }
    for (const userId of row.user_ids) {
      try {
        report.filesDeleted += await deleteAccountWithFiles(db, userId)
        report.accountsDeleted++
      } catch (e) {
        report.failures.push({
          userId,
          step: (e as { step?: string }).step ?? 'storage',
          message: e instanceof Error ? e.message : String(e),
        })
      }
    }
    const marked = await db.rpc('mark_student_cohort_purged', { p_cohort: row.cohort_id })
    if (marked.data === true) report.purged.push(row.cohort_id)
  }
  return report
}

/** Appel de Vercel Cron : « Bearer <CRON_SECRET> ». Sans secret, personne. */
export function cronAuthorized(header: string | undefined, secret: string | undefined): boolean {
  if (!secret || !header) return false
  const expected = Buffer.from(`Bearer ${secret}`)
  const given = Buffer.from(header)
  return given.length === expected.length && timingSafeEqual(given, expected)
}
