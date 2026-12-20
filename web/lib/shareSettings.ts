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
import { cleanWelcome } from './shareWelcome'

export { cleanWelcome, WELCOME_MAX } from './shareWelcome'

/** Ce que « Mes partages » affiche d'un partage. Rien d'autre ne sort. */
export interface PublicShareOptions {
  password_protected: boolean
  contact_name: string | null
  contact_email: string | null
  /** Mot d'accueil du propriétaire, montré à tous avant le mot de passe. */
  welcome_message: string | null
  /** « Ce partage est une vente » : « Faire une offre » sur chaque objet (lib/shareSale). */
  sale_mode: boolean
}


type RawOptions = Record<string, unknown> | null | undefined

const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null)

export function publicShareOptions(options: RawOptions): PublicShareOptions {
  const o = options ?? {}
  return {
    password_protected: o.password_protected === true,
    contact_name: text(o.contact_name),
    contact_email: text(o.contact_email),
    welcome_message: cleanWelcome(o.welcome_message),
    sale_mode: o.sale_mode === true,
  }
}

export const MIN_PASSWORD_LENGTH = 4

/** Même empreinte que /api/shares/[token]/verify et create-share-link. */
export function hashSharePassword(password: string) {
  return createHash('sha256').update(password).digest('hex')
}

/**
 * Le mot de passe saisi sur la page du partage correspond-il à l'empreinte ?
 * Les espaces de bord sont retirés, comme à l'enregistrement (app, site).
 * L'empreinte du texte brut reste acceptée : un lien créé par un client qui
 * ne retirait pas les espaces garde son mot de passe.
 */
export function sharePasswordMatches(password: string, hash: string | null | undefined) {
  if (!hash) return false
  const trimmed = password.trim()
  if (!trimmed) return false
  return hashSharePassword(trimmed) === hash || hashSharePassword(password) === hash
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
export function mergeShareOptions(current: RawOptions, input: { isPrivate: boolean; password?: string | null; welcome?: string | null; saleMode?: boolean }): MergeResult {
  const next: Record<string, unknown> = { ...(current ?? {}), password_protected: input.isPrivate }
  // undefined : réglage inchangé (client qui ne le connaît pas).
  if (input.saleMode === true) next.sale_mode = true
  else if (input.saleMode === false) delete next.sale_mode
  // undefined : le mot d'accueil n'est pas touché (client qui ne le connaît pas).
  if (input.welcome !== undefined) {
    const welcome = cleanWelcome(input.welcome)
    if (welcome) next.welcome_message = welcome
    else delete next.welcome_message
  }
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
