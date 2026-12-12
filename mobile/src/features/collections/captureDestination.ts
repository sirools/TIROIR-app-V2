// Où ranger l'objet qu'on s'apprête à photographier.
//
// Le bouton appareil photo de la barre du bas regarde l'écran affiché :
// depuis une collection, ou depuis la fiche d'un objet rangé dans une
// collection, l'objet créé y atterrit sans que la question soit posée.
// Partout ailleurs (accueil, recherche…), rien n'est imposé et le tiroir
// « Où ranger cet objet ? » reste là.
//
// Les fiches objet ne portent que leur identifiant dans l'URL : elles
// notent ici, une fois chargées, la collection où elles sont rangées.

const objectCollections = new Map<string, string | null>()

/** Appelé par la fiche objet une fois l'objet chargé (ou son rangement changé). */
export function rememberObjectCollection(objectId: string, collectionId: string | null): void {
  objectCollections.set(objectId, collectionId)
}

export interface ScreenRoute {
  name: string
  params?: object
}

function param(route: ScreenRoute, key: string): string | null {
  const value = (route.params as Record<string, unknown> | undefined)?.[key]
  return typeof value === 'string' && value.length > 0 ? value : null
}

/**
 * Collection de l'écran affiché, ou `null` hors collection.
 * `collections/[id]` : la collection elle-même. `objects/[id]` : celle de l'objet.
 */
export function collectionForRoute(route: ScreenRoute | undefined): string | null {
  if (!route) return null
  if (route.name === 'collections/[id]') return param(route, 'id')
  if (route.name === 'objects/[id]') {
    const objectId = param(route, 'id')
    return objectId ? objectCollections.get(objectId) ?? null : null
  }
  return null
}
