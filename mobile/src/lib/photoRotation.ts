// Rotation d'affichage d'une photo (colonne object_images.rotation).
// Le fichier n'est jamais réécrit : on tourne l'image à l'écran.
import type { PhotoRotation } from '@/types/database'

/** Valeur lue en base, ramenée à un quart de tour connu (0 par défaut). */
export function photoRotation(value: unknown): PhotoRotation {
  const n = typeof value === 'number' ? value : Number(value)
  const r = ((Math.round(n / 90) * 90) % 360 + 360) % 360
  return (Number.isFinite(r) ? r : 0) as PhotoRotation
}

/** Un appui sur « Pivoter » : un quart de tour dans le sens horaire. */
export function nextRotation(value: unknown): PhotoRotation {
  return photoRotation(photoRotation(value) + 90)
}

/** À 90° et 270°, la largeur et la hauteur de la photo s'échangent. */
export function isQuarterTurn(value: unknown): boolean {
  return photoRotation(value) % 180 !== 0
}
