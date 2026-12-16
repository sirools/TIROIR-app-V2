// Accès personnel au labyrinthe Torix 360° (tiroir.app/labyrinthe?j=…).
// Serveur seulement.
//
// Chaque joueur a son lien : un jeton qui dit QUI il est, signé avec la clé
// du labyrinthe (LABYRINTHE_CLE, variable Vercel). Personne ne peut en
// fabriquer un sans cette clé, et aucun jeton ne la contient. Deux sortes
// de joueurs :
//   u:<id du compte>        un inscrit de Tiroir, invité par e-mail ;
//   i:<id du parrain>:<n>   l'invité n° n (1 à 3) d'un inscrit qui a trouvé
//                           la sortie alors qu'il était déjà abonné.
// La clé partagée (?cle=, lib/labyrintheCle.ts) reste celle des
// contributeurs Ulule.
//
// Le même calcul vit dans scripts/liens-labyrinthe.mjs (le script qui écrit
// les liens) ; web/__tests__/labyrintheJoueur.test.ts vérifie qu'ils
// donnent le même jeton.
import { createHmac, timingSafeEqual } from 'crypto'

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const SUJET = new RegExp(`^(?:u:(${UUID})|i:(${UUID}):([1-3]))$`)
/** Invitations offertes à un inscrit déjà abonné qui trouve la sortie. */
export const INVITATIONS = 3
/** Cookie qui garde le jeton pour /api/labyrinthe/parcours (HttpOnly). */
export const JOUEUR_COOKIE = 'tiroir_labyrinthe_joueur'

export interface Joueur {
  /** Identifiant du parcours : u:<id> ou i:<id>:<n>. */
  sujet: string
  genre: 'inscrit' | 'invite'
  /** Le compte Tiroir : celui du joueur, ou celui de son parrain. */
  compte: string
}

function cleSure(secret: string | undefined): string | null {
  const s = secret?.trim()
  return s && s.length >= 12 ? s : null
}

const signature = (sujet: string, secret: string) =>
  createHmac('sha256', secret).update(`labyrinthe-joueur:${sujet}`).digest('base64url').slice(0, 32)

/** Le jeton d'un sujet, ou null sans clé configurée. */
export function jetonDe(sujet: string, secret: string | undefined = process.env.LABYRINTHE_CLE): string | null {
  const cle = cleSure(secret)
  if (!cle || !SUJET.test(sujet)) return null
  return `${Buffer.from(sujet).toString('base64url')}.${signature(sujet, cle)}`
}

/** Le joueur d'un jeton reçu (?j= ou cookie), ou null s'il n'est pas le nôtre. */
export function joueurDuJeton(raw: unknown, secret: string | undefined = process.env.LABYRINTHE_CLE): Joueur | null {
  const cle = cleSure(secret)
  const value = Array.isArray(raw) ? raw[0] : raw
  if (!cle || typeof value !== 'string' || value.length > 200) return null
  const [corps, signe, ...reste] = value.split('.')
  if (!corps || !signe || reste.length) return null
  const sujet = Buffer.from(corps, 'base64url').toString()
  const m = SUJET.exec(sujet)
  if (!m) return null
  const a = Buffer.from(signe)
  const b = Buffer.from(signature(sujet, cle))
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  return m[1] ? { sujet, genre: 'inscrit', compte: m[1] } : { sujet, genre: 'invite', compte: m[2] }
}

/** Les liens d'invitation d'un inscrit (chemins, sans le domaine). */
export function invitationsDe(compte: string, secret: string | undefined = process.env.LABYRINTHE_CLE): string[] {
  const liens: string[] = []
  for (let n = 1; n <= INVITATIONS; n++) {
    const jeton = jetonDe(`i:${compte}:${n}`, secret)
    if (jeton) liens.push(`/labyrinthe?j=${jeton}`)
  }
  return liens
}
