// Abonnement des stores qui change de compte Tiroir (RevenueCat, TRANSFER).
//
// Un abonnement Apple ou Google appartient au compte du store, pas au
// compte Tiroir : si la même personne se connecte dans l'app avec un autre
// compte et achète ou restaure, RevenueCat déplace l'abonnement vers ce
// compte et l'annonce par TRANSFER. Cet événement ne porte ni app_user_id
// ni product_id, seulement transferred_from et transferred_to : le palier
// se lit dans notre journal (public.subscriptions).
//
// Ordre voulu, pour qu'un événement rejoué après une panne finisse le
// travail : compte d'arrivée, journal, puis comptes de départ. Un événement
// plus ancien que la dernière nouvelle de l'abonnement est ignoré (les
// renvois de RevenueCat peuvent arriver dans le désordre).
import { nextPlan, type CurrentProfile } from './storeProducts.ts'

// deno-lint-ignore no-explicit-any
type Db = any

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isAccountId = (id: unknown): id is string => typeof id === 'string' && UUID.test(id)
const accounts = (v: unknown): string[] => (Array.isArray(v) ? v.filter(isAccountId) : [])

const STORES = ['apple', 'google']
const LIVE = ['active', 'past_due']
type Row = { user_id: string; source: string; external_id: string; tier: 'premium' | 'pro'; updated_at: string }

const check = (error: { message: string } | null | undefined, what: string) => {
  if (error) throw new Error(`${what} : ${error.message}`)
}

export type TransferEvent = { transferred_from?: unknown; transferred_to?: unknown; event_timestamp_ms?: unknown }

/** Applique un TRANSFER. Lève une erreur si la base échoue (RevenueCat renverra). */
export async function applyTransfer(db: Db, event: TransferEvent, today?: string): Promise<string> {
  const to = accounts(event.transferred_to)[0]
  const from = accounts(event.transferred_from).filter(id => id !== to)
  if (!to || from.length === 0) return 'ignoré (pas de compte Tiroir des deux côtés)'
  const at = new Date(typeof event.event_timestamp_ms === 'number' ? event.event_timestamp_ms : Date.now()).toISOString()

  const { data, error } = await db.from('subscriptions')
    .select('user_id, source, external_id, tier, updated_at')
    .in('user_id', [...from, to]).in('source', STORES).in('status', LIVE)
  check(error, 'lecture du journal')
  const rows = (data ?? []) as Row[]
  const moving = rows.filter(r => r.user_id !== to && new Date(r.updated_at) <= new Date(at))
  const staying = rows.filter(r => r.user_id !== to && !moving.includes(r))

  if (moving.length > 0) {
    const { data: profile, error: readError } = await db.from('profiles')
      .select('plan, pro_since, pro_expires_at, plan_source, subscription_status').eq('id', to).maybeSingle()
    check(readError, 'lecture du compte')
    if (!profile) return 'ignoré (compte d’arrivée inconnu)'
    // Le meilleur palier, s'il en a déjà un à lui.
    const tiers = [...moving, ...rows.filter(r => r.user_id === to)].map(r => r.tier)
    const tier = tiers.includes('pro') ? 'pro' : 'premium'
    const plan = nextPlan({ type: 'RENEWAL', product_id: `tiroir_${tier}_monthly` }, profile as CurrentProfile, today)
    if (plan) {
      const { error: e } = await db.from('profiles')
        .update({ plan, plan_source: 'app', ...(plan === 'pro' ? { pro_since: null, pro_expires_at: null } : {}) }).eq('id', to)
      check(e, 'compte d’arrivée')
    }
    for (const row of moving) {
      const { error: e } = await db.from('subscriptions')
        .update({ user_id: to, updated_at: at }).eq('source', row.source).eq('external_id', row.external_id)
      check(e, 'journal')
    }
  }

  // Comptes de départ : gratuits, sauf palier payé autrement ou autre
  // abonnement des stores encore en cours.
  const freed = from.filter(id => !staying.some(r => r.user_id === id))
  if (freed.length > 0) {
    const { error: e } = await db.from('profiles').update({ plan: 'free', plan_source: null }).in('id', freed).eq('plan_source', 'app')
    check(e, 'comptes de départ')
  }
  return `${moving.length} abonnement(s) vers ${to}, ${freed.length} compte(s) libéré(s)`
}
