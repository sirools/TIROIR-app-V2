// Mesure du site : chemins envoyés à /api/track (table site_pageviews).
// Sans dépendance, testé à part (__tests__/merciNoel.test.ts).
//
// - Paramètres privés : jamais envoyés à la mesure (le prénom du lien de
//   /merci-noel, par exemple). Retirés avant l'envoi.
// - Clics : un clic sur un bouton suivi est envoyé à /api/track, l'outil
//   déjà en place, sous la forme `<page>?clic=<nom>`. Ces lignes ne sont
//   pas des visites : le back-office les écarte des comptes de visites
//   (isClickPath).

/** Paramètres d'adresse qui ne quittent jamais le navigateur. */
export const PRIVATE_PARAMS: readonly string[] = ['prenom']

export const CLICK_PARAM = 'clic'

/** Chemin tel qu'envoyé à la mesure, sans les paramètres privés. */
export function trackedPath(path: string): string {
  const q = path.indexOf('?')
  if (q < 0) return path
  const hash = path.indexOf('#', q)
  const base = path.slice(0, q)
  const search = new URLSearchParams(path.slice(q + 1, hash < 0 ? undefined : hash))
  for (const p of PRIVATE_PARAMS) search.delete(p)
  const rest = search.toString()
  return rest ? `${base}?${rest}` : base
}

/** Chemin d'un clic : `/merci-noel?clic=copier-lien`. */
export function clickPath(page: string, name: string): string {
  const clean = name.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40)
  return `${page}?${CLICK_PARAM}=${clean}`
}

/** Ligne de site_pageviews qui compte un clic, pas une visite. */
export function isClickPath(path: string | null | undefined): boolean {
  if (!path) return false
  const q = path.indexOf('?')
  return q >= 0 && new URLSearchParams(path.slice(q + 1)).has(CLICK_PARAM)
}

/** Motif SQL (LIKE) des lignes de clic, pour les écarter des comptes de visites. */
export const CLICK_PATH_LIKE = `%?${CLICK_PARAM}=%`
