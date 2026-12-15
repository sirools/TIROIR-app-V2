// Rotation d'affichage d'une photo (object_images.rotation), choisie dans
// l'app. Le rendu est dans styles/photo-rotation.css.

export type PhotoRotation = 0 | 90 | 180 | 270

/** Valeur lue en base ramenée à un quart de tour connu (0 si absente). */
export function photoRotation(value: unknown): PhotoRotation {
  const n = Number(value)
  if (!Number.isFinite(n)) return 0
  return ((((Math.round(n / 90) * 90) % 360) + 360) % 360) as PhotoRotation
}

/** Attribut à poser sur l'<img> : rien quand la photo n'est pas tournée. */
export function rotAttr(value: unknown): { 'data-rot'?: string } {
  const r = photoRotation(value)
  return r ? { 'data-rot': String(r) } : {}
}

type RotRow = { storage_path: string; rotation?: number | null }
type Signed = { path: string | null; signedUrl: string | null }

/**
 * Rotations alignées sur les URL que rend zoomUrls() : une photo sans URL
 * signée est sautée des deux côtés.
 */
export function rotationsFor(rows: RotRow[], signed: Signed[]): number[] {
  const ok = new Set(signed.flatMap(s => (s.path && s.signedUrl ? [s.path] : [])))
  return rows.filter(r => ok.has(r.storage_path)).map(r => photoRotation(r.rotation))
}
