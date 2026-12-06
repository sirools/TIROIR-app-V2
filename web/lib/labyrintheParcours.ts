// Parcours d'un joueur du labyrinthe (table labyrinthe_parcours, migration
// 20261206155251) et sa situation d'abonné. Serveur seulement.
//
// Rien ici ne doit empêcher de jouer : sans la table, sans clé de service
// ou en cas d'erreur, le joueur entre, et rien n'est noté.
import { adminSupabase } from './supabase'
import type { Joueur } from './labyrintheJoueur'

/** Note l'entrée (la première fois). Vrai si le lien a été coupé. */
export async function ouvrirParcours(joueur: Joueur): Promise<{ revoque: boolean }> {
  try {
    const db = adminSupabase()
    const { data } = await db.from('labyrinthe_parcours').select('revoque_at').eq('sujet', joueur.sujet).maybeSingle()
    if (data?.revoque_at) return { revoque: true }
    if (!data) {
      await db.from('labyrinthe_parcours')
        .upsert({ sujet: joueur.sujet, compte: joueur.compte }, { onConflict: 'sujet', ignoreDuplicates: true })
    }
  } catch { /* le jeu passe avant la mesure */ }
  return { revoque: false }
}

/** Note la sortie ou l'abandon, une seule fois chacun. */
export async function noterParcours(sujet: string, quoi: 'sortie' | 'abandon'): Promise<void> {
  const colonne = quoi === 'sortie' ? 'sorti_at' : 'abandon_at'
  try {
    await adminSupabase().from('labyrinthe_parcours')
      .update({ [colonne]: new Date().toISOString() }).eq('sujet', sujet).is(colonne, null)
  } catch { /* idem */ }
}

/**
 * Vrai si le compte paie déjà Tiroir (site, app, facture ou organisation) :
 * le code de réduction ne lui servirait à rien. Même règle que le paiement
 * (stripe_subscription_gate). Dans le doute : non, il reçoit le code.
 */
export async function dejaAbonne(compte: string): Promise<boolean> {
  try {
    const { data, error } = await adminSupabase().rpc('stripe_subscription_gate', { p_user_id: compte })
    return !error && (data === 'WEB' || data === 'OTHER')
  } catch {
    return false
  }
}

/**
 * Vrai si le compte a déjà soutenu Tiroir sur Ulule (contribution payée à
 * la même adresse) : le labyrinthe ne lui montre pas les portes vers la
 * collecte. Dans le doute : non.
 */
export async function dejaContributeur(compte: string): Promise<boolean> {
  try {
    const db = adminSupabase()
    const { data } = await db.auth.admin.getUserById(compte)
    const email = data?.user?.email?.trim().toLowerCase()
    if (!email) return false
    const { count } = await db.from('contributions')
      .select('id', { count: 'exact', head: true }).eq('is_paid', true).eq('contributor_email', email)
    return (count ?? 0) > 0
  } catch {
    return false
  }
}
