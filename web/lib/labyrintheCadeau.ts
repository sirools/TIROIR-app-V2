// Le cadeau du labyrinthe Torix 360° : un an de Premium offert à qui
// franchit la porte dorée (décision de Clément, 15/12/2026). Serveur
// seulement.
//
// Un code personnel par compte, PORTE + 8 signes (lib/promoNoel.ts,
// CODE_LABYRINTHE) :
//   - créé dans Stripe comme code promotionnel utilisable une fois
//     (max_redemptions 1), réservé au client Stripe du compte, rattaché au
//     coupon −100 % « une fois » que Clément crée lui-même dans le tableau
//     de bord, limité à Premium à l'année. Son identifiant est lu dans la
//     variable STRIPE_COUPON_LABYRINTHE (une par environnement Vercel : le
//     coupon de test n'est pas celui du mode réel) ; sans elle, pas de
//     cadeau ;
//   - gardé en base (labyrinthe_cadeaux, un par compte) : un même compte
//     retrouve toujours le même code, jamais un second.
//
// Le code se déduit du compte et de LABYRINTHE_CLE (empreinte HMAC) : deux
// demandes en même temps créent le même code, et Stripe, avec la même clé
// d'idempotence, le même objet.
import { createHmac } from 'crypto'
import { PROMO_LABYRINTHE } from './promoNoel'
import type { StripeEnv } from './stripeConfig'
import { StripeApiError, type StripeCall } from './stripe/api'
import { customerFor, type Admin } from './stripe/customer'

/** Variable d'environnement qui porte l'identifiant du coupon (Vercel). */
/** Seul prix accepté avec le code du labyrinthe (le coupon, lui, n'est limité à rien). */
export const PRIX_CADEAU = 'tiroir_web_premium_yearly'

export const COUPON_ENV = 'STRIPE_COUPON_LABYRINTHE'

type Env = Record<string, string | undefined>

/** L'identifiant du coupon du labyrinthe, ou null s'il n'est pas configuré. */
export function couponLabyrinthe(env: Env = process.env): string | null {
  const id = env[COUPON_ENV]?.trim()
  return id ? id : null
}

/** Signes du code : ni 0/O, ni 1/I (CODE_LABYRINTHE). */
const SIGNES = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

/** Le code personnel d'un compte (même compte, même clé, même code), ou null sans clé. */
export function codeDuCompte(compte: string, mode: StripeEnv['mode'], secret: string | undefined = process.env.LABYRINTHE_CLE): string | null {
  const cle = secret?.trim()
  if (!cle || cle.length < 12) return null
  const h = createHmac('sha256', `labyrinthe-cadeau:${cle}`).update(`${mode}:${compte}`).digest()
  let code = PROMO_LABYRINTHE.prefixe
  for (let i = 0; i < 8; i++) code += SIGNES[h[i] % SIGNES.length]
  return code
}

interface Ligne { code: string; promotion_code_id: string; livemode: boolean }

/** Le code déjà donné à ce compte (dans ce mode), ou null. */
async function dejaDonne(db: Admin, compte: string, livemode: boolean): Promise<Ligne | null> {
  const { data, error } = await db.from('labyrinthe_cadeaux')
    .select('code, promotion_code_id, livemode').eq('compte', compte).maybeSingle()
  if (error) throw new Error(`labyrinthe_cadeaux : ${error.message}`)
  if (!data) return null
  if (data.livemode !== livemode) throw new Error('labyrinthe_cadeaux : code d’un autre mode Stripe pour ce compte')
  return data as Ligne
}

export type Cadeau = { code: string; nouveau: boolean }

/**
 * Le code du compte : celui déjà donné, sinon un nouveau, créé dans Stripe
 * puis gardé en base. Lève une erreur si Stripe ou la base refusent.
 */
export async function cadeauPour(
  db: Admin, stripe: StripeCall, env: StripeEnv, coupon: string, user: { id: string; email?: string },
): Promise<Cadeau> {
  const livemode = env.mode === 'live'
  const deja = await dejaDonne(db, user.id, livemode)
  if (deja) return { code: deja.code, nouveau: false }

  const code = codeDuCompte(user.id, env.mode)
  if (!code) throw new Error('LABYRINTHE_CLE manquante : aucun code possible.')
  const customer = await customerFor(db, stripe, env, user)
  let promotion: { id: string }
  try {
    promotion = await stripe<{ id: string }>('POST', '/v1/promotion_codes', {
      coupon,
      code,
      max_redemptions: 1,
      customer,
      expires_at: Math.floor(PROMO_LABYRINTHE.until / 1000),
      metadata: { kind: 'labyrinthe', user_id: user.id },
    }, { idempotencyKey: `tiroir-labyrinthe-cadeau-${env.mode}-${user.id}` })
  } catch (e) {
    // Déjà créé (base pas encore écrite, clé d'idempotence expirée) : on le reprend.
    if (!(e instanceof StripeApiError) || e.status !== 400) throw e
    const found = await stripe<{ data: { id: string }[] }>('GET', '/v1/promotion_codes', { code, limit: 1 })
    if (!found.data[0]) throw e
    promotion = found.data[0]
  }
  const { error } = await db.from('labyrinthe_cadeaux')
    .upsert({ compte: user.id, code, promotion_code_id: promotion.id, livemode }, { onConflict: 'compte', ignoreDuplicates: true })
  if (error) throw new Error(`labyrinthe_cadeaux : ${error.message}`)
  return { code, nouveau: true }
}

/**
 * Au paiement : l'identifiant Stripe du code, s'il appartient bien à ce
 * compte (et à ce mode), sinon null.
 */
export async function promotionDuCadeau(db: Admin, compte: string, code: string, livemode: boolean): Promise<string | null> {
  const { data, error } = await db.from('labyrinthe_cadeaux')
    .select('code, promotion_code_id, livemode').eq('compte', compte).maybeSingle()
  if (error || !data) return null
  return data.code === code && data.livemode === livemode ? data.promotion_code_id : null
}
