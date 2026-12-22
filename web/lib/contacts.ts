// lib/contacts.ts — les contacts de la messagerie : les membres avec qui le
// compte a déjà échangé, ses favoris en tête, et le fil direct (threads.kind
// = 'direct') pour leur écrire sans passer par une vente.
//
// Un contact est désigné par une conversation que le compte peut lire, jamais
// par l'identifiant de l'autre compte. Pour écrire à quelqu'un de nouveau, il
// faut son pseudo exact : aucune recherche, aucun annuaire des membres. Un
// fil direct vide n'apparaît chez personne tant que rien n'y est écrit.
import type { SupabaseClient } from '@supabase/supabase-js'
import { directKey, parsePseudo, pseudoKey, viewerParticipant } from './messaging'
import { listThreads, loadThread, messagingNames } from './messagingServer'
import { loadAuthors } from './shareSuggestions'
import type { Locale } from './localeRouting'

export type Contact = {
  /** Une conversation avec cette personne : c'est elle qui la désigne. */
  threadId: string
  name: string
  avatarUrl: string | null
  favorite: boolean
}

/** Les membres croisés dans les conversations visibles : favoris d'abord, puis le plus récent. `canFavorite` faux si la table manque. */
export async function listContacts(admin: SupabaseClient, userId: string, visibleThreadIds: string[]): Promise<{ contacts: Contact[]; canFavorite: boolean }> {
  const { data: favs, error } = await admin.from('message_favorites').select('contact_id').eq('user_id', userId)
  const favorites = new Set((favs ?? []).map(f => f.contact_id as string))
  if (!visibleThreadIds.length) return { contacts: [], canFavorite: !error }
  const { data: rows } = await admin.from('thread_participants').select('thread_id, user_id').in('thread_id', visibleThreadIds)
  const threadOf = new Map<string, string>()
  for (const id of visibleThreadIds) {
    const other = (rows ?? []).find(r => r.thread_id === id && r.user_id && r.user_id !== userId)?.user_id as string | undefined
    if (other && !threadOf.has(other)) threadOf.set(other, id)
  }
  const ids = Array.from(threadOf.keys())
  const [names, authors] = await Promise.all([messagingNames(admin, ids), loadAuthors(admin, ids)])
  const contacts = ids.map(id => ({
    threadId: threadOf.get(id)!, name: names.get(id) || '—', avatarUrl: authors.get(id)?.avatarUrl ?? null, favorite: favorites.has(id),
  }))
  return { contacts: [...contacts.filter(c => c.favorite), ...contacts.filter(c => !c.favorite)], canFavorite: !error }
}

/** Le compte de l'autre personne, seulement si cette conversation est visible de celui qui demande. */
async function otherMember(admin: SupabaseClient, userId: string, threadId: string): Promise<string | null> {
  const loaded = await loadThread(admin, threadId)
  if (!loaded || !viewerParticipant(loaded.participants, { userId, guest: null })) return null
  const { items } = await listThreads(admin, userId)
  if (!items.some(i => i.id === threadId)) return null
  return loaded.participants.find(p => p.user_id !== null && p.user_id !== userId)?.user_id ?? null
}

/**
 * Un admin peut écrire à un compte par son identifiant, lu au back-office
 * (/admin/compte) : utile quand la personne n'a pas encore de pseudo. Pour
 * tout autre compte, l'identifiant n'ouvre rien.
 */
async function accountForAdmin(admin: SupabaseClient, userId: string, accountId: string): Promise<string | null> {
  const { data: me } = await admin.from('profiles').select('is_admin').eq('id', userId).maybeSingle()
  if (me?.is_admin !== true) return null
  const { data } = await admin.from('profiles').select('id').eq('id', accountId.toLowerCase()).maybeSingle()
  return (data?.id as string | undefined) ?? null
}

export type DirectResult = { ok: true; threadId: string } | { ok: false; error: 'NOT_FOUND' | 'SELF' | 'DB' }

/** Ouvre (ou retrouve) la conversation directe avec un contact, ou avec le membre qui porte ce pseudo exact. */
export async function openDirect(
  admin: SupabaseClient, userId: string, target: { threadId: string } | { pseudo: string } | { accountId: string }, locale: Locale,
): Promise<DirectResult> {
  let otherId: string | null
  if ('threadId' in target) otherId = await otherMember(admin, userId, target.threadId)
  else if ('accountId' in target) otherId = await accountForAdmin(admin, userId, target.accountId)
  else {
    const pseudo = parsePseudo(target.pseudo)
    if (!pseudo) return { ok: false, error: 'NOT_FOUND' }
    const { data } = await admin.from('profiles').select('id').eq('pseudo_key', pseudoKey(pseudo)).maybeSingle()
    otherId = (data?.id as string | undefined) ?? null
  }
  if (!otherId) return { ok: false, error: 'NOT_FOUND' }
  if (otherId === userId) return { ok: false, error: 'SELF' }

  const key = directKey(userId, otherId)
  const created = await admin.from('threads').upsert({ kind: 'direct', dedupe_key: key }, { onConflict: 'dedupe_key', ignoreDuplicates: true })
  const { data: row, error } = created.error ? { data: null, error: created.error } : await admin.from('threads').select('id').eq('dedupe_key', key).maybeSingle()
  if (!row) { console.error('[contacts] fil direct', error?.message); return { ok: false, error: 'DB' } }
  for (const p of [{ user_id: userId, locale }, { user_id: otherId }]) {
    const added = await admin.from('thread_participants')
      .upsert({ thread_id: row.id, role: 'member', ...p }, { onConflict: 'thread_id,user_id', ignoreDuplicates: true })
    if (added.error) { console.error('[contacts] participant', added.error.message); return { ok: false, error: 'DB' } }
  }
  return { ok: true, threadId: row.id as string }
}

/** Met un contact en favori, ou l'en retire. */
export async function setFavorite(admin: SupabaseClient, userId: string, threadId: string, favorite: boolean): Promise<{ ok: true } | { ok: false; error: 'NOT_FOUND' | 'DB' }> {
  const otherId = await otherMember(admin, userId, threadId)
  if (!otherId) return { ok: false, error: 'NOT_FOUND' }
  const { error } = favorite
    ? await admin.from('message_favorites').upsert({ user_id: userId, contact_id: otherId }, { onConflict: 'user_id,contact_id', ignoreDuplicates: true })
    : await admin.from('message_favorites').delete().eq('user_id', userId).eq('contact_id', otherId)
  if (error) { console.error('[contacts] favori', error.message); return { ok: false, error: 'DB' } }
  return { ok: true }
}
