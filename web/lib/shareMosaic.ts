// Mosaïque des vignettes de partage (/mes-partages) : les photos de
// couverture des premiers objets d'un lien, assemblées façon planche.
// Fonctions pures ; le chargement (base + signature) est dans
// inventoryServer.ts (loadShareMosaics).

/** Photos montrées au plus par partage : une grande et trois petites. */
export const MOSAIC_MAX = 4

/**
 * Objets examinés au plus par partage pour trouver ces photos : quelques-uns
 * de plus que MOSAIC_MAX, car un objet peut n'avoir aucune photo ou avoir été
 * supprimé depuis la création du lien.
 */
export const MOSAIC_SCAN = 12

/** Les identifiants d'objets d'un lien, tels que share_links.object_ids les donne. */
export function shareObjectIds(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string' && x.length > 0) : []
}

/**
 * Les chemins des photos d'un partage, dans l'ordre du lien, sans doublon,
 * au plus `max`. Les objets sans photo de couverture sont sautés.
 */
export function pickMosaic(objectIds: string[], coverByObject: Map<string, string>, max = MOSAIC_MAX): string[] {
  const out: string[] = []
  for (const id of objectIds.slice(0, MOSAIC_SCAN)) {
    const path = coverByObject.get(id)
    if (path && !out.includes(path)) out.push(path)
    if (out.length >= max) break
  }
  return out
}
