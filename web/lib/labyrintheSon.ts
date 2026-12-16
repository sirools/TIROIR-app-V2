// Bande son originale du labyrinthe Torix 360° — © Clément Ougier, tous
// droits réservés (web/labyrinthe/LICENCE.md).
//
// Les pistes vivent dans le bucket privé Supabase « labyrinthe », dossier
// bande-son/ (migration 20261206150000) : jamais dans le dépôt, jamais à une
// adresse publique. Un morceau par monde, plus celui de la sortie, en fondu
// enchaîné (components/labyrinthe/useBandeSon.ts).
//
// Depuis le 07/12/2026 (décision de Clément) : une seule production, « La
// Clé », de l'album Torix, tourne en fond tout au long de l'expérience, quel
// que soit le monde. Déposée sous le nom la-cle.mp3 (ou .m4a), elle remplace
// les pistes des mondes et, sans piste « fin », accompagne aussi la sortie.
import { adminSupabase } from './supabase'

export const SON_BUCKET = 'labyrinthe'
export const SON_DOSSIER = 'bande-son'

/** La piste de fond, jouée dans tous les mondes : « La Clé ». */
export const FOND = 'la-cle'

/** Nom d'une piste : monde-1 … monde-6, fin, ou la piste de fond ; en .m4a ou .mp3. */
export const PISTE = /^(monde-[1-6]|fin|la-cle)\.(m4a|mp3)$/

/** Piste → nom de fichier, pour le navigateur : { 'monde-1': 'monde-1.m4a', fin: 'fin.mp3' }. */
export type Pistes = Record<string, string>

/** Garde les seuls fichiers qui sont des pistes ; .m4a l'emporte sur .mp3. */
export function pistesDe(noms: string[]): Pistes {
  const pistes: Pistes = {}
  for (const nom of [...noms].sort((a, b) => (a.endsWith('.m4a') ? 1 : 0) - (b.endsWith('.m4a') ? 1 : 0))) {
    const m = PISTE.exec(nom)
    if (m) pistes[m[1]] = nom
  }
  return pistes
}

/** Les pistes déposées. Sans bucket, sans clé ou en erreur : aucune (le jeu reste muet). */
export async function pistesDeposees(): Promise<Pistes> {
  try {
    const { data, error } = await adminSupabase().storage.from(SON_BUCKET).list(SON_DOSSIER, { limit: 100 })
    if (error || !data) return {}
    return pistesDe(data.map(f => f.name))
  } catch {
    return {}
  }
}
