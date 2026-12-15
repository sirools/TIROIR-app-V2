// lib/shareSettings.ts — réglages d'un partage (share_links.options) vus et
// modifiés depuis « Mes partages ».
//
// L'empreinte du mot de passe (options.password_hash, SHA-256 sans sel) ne
// part jamais dans le navigateur : la page n'en reçoit que ce qu'elle affiche
// (publicShareOptions), et l'enregistrement se fait côté serveur
// (/api/shares/settings), qui fusionne avec les options en base
// (mergeShareOptions) : l'empreinte existante est gardée tant qu'aucun
// nouveau mot de passe n'est saisi.
import { createHash } from 'crypto'

/** Ce que « Mes partages » affiche d'un partage. Rien d'autre ne sort. */
export interface PublicShareOptions {
  password_protected: boolean
  contact_name: string | null
  contact_email: string | null
}

type RawOptions = Record<string, unknown> | null | undefined

const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null)

export function publicShareOptions(options: RawOptions): PublicShareOptions {
  const o = options ?? {}
  return {
    password_protected: o.password_protected === true,
    contact_name: text(o.contact_name),
    contact_email: text(o.contact_email),
  }
}

export const MIN_PASSWORD_LENGTH = 4

/** Même empreinte que /api/shares/[token]/verify et create-share-link. */
export function hashSharePassword(password: string) {
  return createHash('sha256').update(password).digest('hex')
}

export type MergeResult =
  | { ok: true; options: Record<string, unknown> }
  | { ok: false; error: 'PASSWORD_REQUIRED' }

/**
 * Options à écrire en base : celles qui y sont déjà (fields, allow_download,
 * contact…), avec la visibilité demandée. Un mot de passe saisi (au moins
 * MIN_PASSWORD_LENGTH caractères, espaces de bord retirés) remplace
 * l'empreinte ; sinon elle reste telle quelle. Rendre privé un partage qui
 * n'a pas d'empreinte demande un mot de passe.
 */
export function mergeShareOptions(current: RawOptions, input: { isPrivate: boolean; password?: string | null }): MergeResult {
  const next: Record<string, unknown> = { ...(current ?? {}), password_protected: input.isPrivate }
  if (!input.isPrivate) return { ok: true, options: next }

  const trimmed = (input.password ?? '').trim()
  const wasPrivate = current?.password_protected === true
  const hasHash = typeof current?.password_hash === 'string' && current.password_hash !== ''
  if (trimmed.length >= MIN_PASSWORD_LENGTH) {
    next.password_hash = hashSharePassword(trimmed)
  } else if (!wasPrivate || !hasHash) {
    return { ok: false, error: 'PASSWORD_REQUIRED' }
  }
  return { ok: true, options: next }
}
