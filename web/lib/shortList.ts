// lib/shortList.ts — listes courtes de l'onglet Ventes : les premières lignes,
// puis « Voir plus ». Logique pure (tests : __tests__/shortList.test.ts).

/** Lignes visibles avant « Voir plus ». */
export const SHORT_LIST = 5

/** Lignes cachées. Jamais une seule : le bouton prendrait autant de place qu'elle. */
export function hiddenCount(total: number, limit = SHORT_LIST): number {
  return total > limit + 1 ? total - limit : 0
}

/** Les lignes à afficher, selon que la liste est dépliée ou non. */
export function shortList<T>(items: T[], open: boolean, limit = SHORT_LIST): T[] {
  return open || !hiddenCount(items.length, limit) ? items : items.slice(0, limit)
}

/** Ventes en cours : celles qui ont des offres d'abord, puis la fin la plus proche. */
export function liveFirst<T extends { hasBids: boolean; endsAt: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => Number(b.hasBids) - Number(a.hasBids) || Date.parse(a.endsAt) - Date.parse(b.endsAt))
}
