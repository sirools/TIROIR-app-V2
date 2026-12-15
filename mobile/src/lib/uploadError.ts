// Message clair pour un envoi de photo qui échoue : réseau coupé, fichier
// trop lourd, ou autre. Rend une clé i18n (section object.photo).

function text(err: unknown): string {
  if (err instanceof Error) return err.message
  if (err && typeof err === 'object' && 'message' in err) return String((err as { message: unknown }).message)
  return String(err ?? '')
}

function status(err: unknown): number | null {
  if (!err || typeof err !== 'object') return null
  const raw = (err as { statusCode?: unknown; status?: unknown }).statusCode ?? (err as { status?: unknown }).status
  const n = Number(raw)
  return Number.isFinite(n) ? n : null
}

export function uploadErrorKey(err: unknown): string {
  const message = text(err).toLowerCase()
  if (status(err) === 413 || /too large|maximum allowed size|payload too large|entity too large/.test(message)) {
    return 'object.photo.uploadTooLarge'
  }
  if (/network|fetch failed|failed to fetch|timed? ?out|offline|internet|connection/.test(message)) {
    return 'object.photo.uploadOffline'
  }
  return 'object.photo.uploadFailed'
}
