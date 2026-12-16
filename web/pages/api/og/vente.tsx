// pages/api/og/vente.tsx — l'image d'aperçu (1200 × 630) d'une page de
// vente, pour Facebook et les messageries : la première photo de l'objet,
// recadrée, avec un bandeau Tiroir.
//
//   ?s=<partage>&o=<objet>   fiche de vente d'un objet partagé
//   ?a=<enchère>             vente aux enchères
//
// Adresse stable (une URL signée de Supabase expire en une heure, et
// Facebook relit l'image plus tard). Mêmes règles que les pages : rien pour
// un lien inconnu, expiré, retiré ou protégé par un mot de passe — une
// image neutre à la place, jamais la photo. Ni prix ni texte du vendeur
// ici : le titre et le prix sont dans les balises de la page.
import { ImageResponse } from 'next/og'
import type { NextRequest } from 'next/server'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { OG_IMAGE } from '../../../lib/linkPreview'

export const config = { runtime: 'edge' }

const ORANGE = '#F26900'
const BEIGE = '#FFF8EF'
const INK = '#121212'

type Admin = SupabaseClient

/** Le chemin de la première photo d'un objet de ce propriétaire, ou null. */
async function firstPhoto(admin: Admin, objectId: string, ownerId: string): Promise<string | null> {
  const { data } = await admin.from('object_images').select('storage_path')
    .eq('object_id', objectId).eq('user_id', ownerId).order('position').limit(1)
  return (data?.[0] as { storage_path?: string } | undefined)?.storage_path ?? null
}

/** Ce qu'on a le droit de montrer : titre et chemin de photo, ou null. */
async function resolve(admin: Admin, params: URLSearchParams): Promise<{ title: string; path: string | null } | null> {
  const now = new Date()
  const auctionToken = params.get('a')
  if (auctionToken) {
    if (!/^[a-z0-9]{6,32}$/.test(auctionToken)) return null
    const { data } = await admin.from('auctions').select('user_id, title, object_ids, password_hash, cancelled_at').eq('token', auctionToken).maybeSingle()
    const a = data as { user_id: string; title: string; object_ids: string[]; password_hash: string | null; cancelled_at: string | null } | null
    if (!a || a.password_hash || a.cancelled_at) return null
    return { title: a.title, path: a.object_ids[0] ? await firstPhoto(admin, a.object_ids[0], a.user_id) : null }
  }
  const share = params.get('s') ?? ''
  const objectId = params.get('o') ?? ''
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(share) || !/^[0-9a-f-]{36}$/i.test(objectId)) return null
  const { data } = await admin.from('share_links').select('user_id, object_ids, options, expires_at, is_archived').eq('token', share).maybeSingle()
  const link = data as { user_id: string; object_ids: string[] | null; options: { password_protected?: boolean } | null; expires_at: string | null; is_archived: boolean } | null
  if (!link || link.is_archived || link.options?.password_protected) return null
  if (link.expires_at && new Date(link.expires_at) < now) return null
  if (!(link.object_ids ?? []).includes(objectId)) return null
  const { data: o } = await admin.from('objects').select('title, user_id').eq('id', objectId).maybeSingle()
  const object = o as { title: string; user_id: string } | null
  if (!object || object.user_id !== link.user_id) return null
  return { title: object.title, path: await firstPhoto(admin, objectId, link.user_id) }
}

function Brand() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', padding: '10px 22px', borderRadius: 999, background: ORANGE, color: '#FFFFFF', fontSize: 30, fontWeight: 700 }}>
      Tiroir
    </div>
  )
}

export default async function handler(req: NextRequest) {
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
  const found = await resolve(admin, new URL(req.url).searchParams).catch(() => null)
  let photo: string | null = null
  if (found?.path) {
    const { data } = await admin.storage.from('object-images').createSignedUrl(found.path, 300)
    photo = data?.signedUrl ?? null
  }
  const headers = {
    // Le CDN garde l'image une heure : Facebook et les messageries la relisent sans refaire la requête.
    'Cache-Control': found ? 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400' : 'public, max-age=300',
    'X-Robots-Tag': 'noindex',
  }

  return new ImageResponse(
    photo ? (
      <div style={{ display: 'flex', width: '100%', height: '100%', position: 'relative', background: INK }}>
        {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
        <img src={photo} width={OG_IMAGE.width} height={OG_IMAGE.height} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        <div style={{ position: 'absolute', left: 36, bottom: 36, display: 'flex' }}><Brand /></div>
      </div>
    ) : (
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: '100%', height: '100%', padding: 72, background: BEIGE, color: INK }}>
        <Brand />
        <div style={{ display: 'flex', fontSize: 64, fontWeight: 800, lineHeight: 1.15 }}>
          {found ? found.title.slice(0, 80) : 'Tiroir'}
        </div>
      </div>
    ),
    { ...OG_IMAGE, headers },
  )
}
