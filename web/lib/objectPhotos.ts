// Photos d'un objet modifiées depuis le site (« Modifier les photos ») :
// règles pures, partagées par l'API et la fenêtre. Les pages de vente
// lisent les photos de l'objet en direct : ce qui change ici change partout.
//
// Chemin d'une photo envoyée du site : <compte>/<objet>/web_<horodatage>_<n>.jpg
// (la règle de stockage n'accepte un envoi que dans le dossier d'un objet du
// compte). Copie HD pour le zoom des abonnés : même chemin, suffixe _hd.
export const PHOTO_EDGE = 1200
export const ZOOM_EDGE = 3200
export const PHOTO_QUALITY = 0.86
export const MAX_FILE_BYTES = 25 * 1024 * 1024
export const MAX_ADD_AT_ONCE = 10

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
export const isUuid = (v: unknown): v is string => typeof v === 'string' && new RegExp(`^${UUID}$`, 'i').test(v)

export const newPhotoPath = (userId: string, objectId: string, at: number, n: number) => `${userId}/${objectId}/web_${at}_${n}.jpg`
export const zoomPathOf = (path: string) => path.replace(/\.jpg$/, '_hd.jpg')

/** Un chemin envoyé par le navigateur : bien dans le dossier de cet objet, au format du site. */
export function isOwnNewPath(path: unknown, userId: string, objectId: string): path is string {
  return typeof path === 'string' && new RegExp(`^${userId}/${objectId}/web_\\d{10,16}_\\d{1,2}\\.jpg$`).test(path)
}

/** Combien de photos on peut encore ajouter (null : illimité, offres payantes). */
export function roomLeft(current: number, limit: number | null): number {
  return limit === null ? MAX_ADD_AT_ONCE : Math.max(0, Math.min(MAX_ADD_AT_ONCE, limit - current))
}

/** Nouvel ordre : exactement les mêmes photos, chacune une fois. */
export function isSameSet(current: string[], order: unknown): order is string[] {
  if (!Array.isArray(order) || order.length !== current.length) return false
  const want = new Set(current)
  return new Set(order).size === order.length && order.every(id => typeof id === 'string' && want.has(id))
}

/** Taille d'une photo réduite à `edge` px sur son grand côté (jamais agrandie). */
export function fitWithin(width: number, height: number, edge: number) {
  const k = Math.min(1, edge / Math.max(width, height))
  return { width: Math.round(width * k), height: Math.round(height * k) }
}
