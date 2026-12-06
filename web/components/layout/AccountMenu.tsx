// Avatar du compte et son menu — Profil, Abonnement, Réglages, Déconnexion.
// Le même partout : dans l'espace connecté (HeaderApp) comme sur le site
// vitrine (HeaderTiroirWeb), pour que la déconnexion soit à portée de main
// depuis n'importe quelle page.
//
// Ne s'affiche que s'il y a une session : les en-têtes peuvent le poser
// sans condition.
import Link from 'next/link'
import { useRouter } from 'next/router'
import { useEffect, useRef, useState } from 'react'
import { supabase, signOutEverywhere } from '../../lib/supabase'
import { useCopy } from '../../locales'

type Props = {
  /** Dans l'espace connecté : retour discret vers le site et les tarifs, en bas du menu. */
  siteLinks?: boolean
}

export default function AccountMenu({ siteLinks = false }: Props) {
  const router = useRouter()
  const { t: { layout: t } } = useCopy()
  const [userId, setUserId] = useState<string | null>(null)
  const [name, setName] = useState<string | null>(null)
  const [avatar, setAvatar] = useState<string | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [open, setOpen] = useState(false)
  const menu = useRef<HTMLDivElement>(null)

  // Suit la session : l'avatar apparaît à la connexion, disparaît à la déconnexion.
  useEffect(() => {
    let alive = true
    const sync = (session: { user: { id: string; email?: string } } | null) => {
      if (!alive) return
      setUserId(session?.user.id ?? null)
      if (!session) {
        setName(null)
        setAvatar(null)
        setIsAdmin(false)
        return
      }
      setName(prev => prev ?? session.user.email?.split('@')[0] ?? null)
    }
    supabase.auth.getSession().then(({ data: { session } }) => sync(session))
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => sync(session))
    return () => {
      alive = false
      listener.subscription.unsubscribe()
    }
  }, [])

  // Nom, photo et entrée Admin : lus une fois par compte.
  useEffect(() => {
    if (!userId) return
    let alive = true
    ;(async () => {
      const { data } = await supabase
        .from('profiles').select('display_name, avatar_path, is_admin').eq('id', userId).single()
      if (!alive || !data) return
      if (data.display_name) setName(data.display_name)
      setIsAdmin(!!data.is_admin)
      if (data.avatar_path) {
        const { data: signed } = await supabase.storage.from('object-images').createSignedUrl(data.avatar_path, 3600)
        if (alive && signed?.signedUrl) setAvatar(signed.signedUrl)
      }
    })()
    return () => { alive = false }
  }, [userId])

  // La page profil signale un nouveau nom : la pastille suit.
  useEffect(() => {
    const onProfile = (e: Event) => {
      const next = (e as CustomEvent<{ displayName?: string }>).detail?.displayName
      if (next) setName(next)
    }
    window.addEventListener('tiroir:profile-updated', onProfile)
    return () => window.removeEventListener('tiroir:profile-updated', onProfile)
  }, [])

  // Le menu se ferme au clic ailleurs, à Échap et au changement de page.
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!menu.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    const close = () => setOpen(false)
    document.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    router.events.on('routeChangeStart', close)
    return () => {
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
      router.events.off('routeChangeStart', close)
    }
  }, [open, router.events])

  async function signOut() {
    setOpen(false)
    // Déconnexion robuste, puis rechargement complet pour repartir d'un état propre.
    await signOutEverywhere()
    window.location.assign('/')
  }

  if (!userId) return null

  const initial = (name ?? '?').trim().charAt(0).toUpperCase() || '?'

  return (
    <div className="account" ref={menu}>
      <button
        type="button" className="avatar" aria-haspopup="menu" aria-expanded={open}
        aria-label={name ? `${t.accountMenu} — ${name}` : t.accountMenu} onClick={() => setOpen(v => !v)}
      >
        {avatar ? <img src={avatar} alt="" /> : <span aria-hidden="true">{initial}</span>}
      </button>
      {open && (
        <div className="menu" role="menu">
          {name && <p className="who">{name}</p>}
          {/* Admin en tête : l'entrée la plus ouverte par les rares comptes qui y ont droit. */}
          {isAdmin && <a className="item" href="/admin" role="menuitem">Admin</a>}
          <Link href="/profil" legacyBehavior passHref><a className="item" role="menuitem">{t.menuProfile}</a></Link>
          <Link href="/abonnement" legacyBehavior passHref><a className="item" role="menuitem">{t.menuSubscription}</a></Link>
          <Link href="/mon-compte" legacyBehavior passHref><a className="item" role="menuitem">{t.menuSettings}</a></Link>
          <button type="button" className="item danger" role="menuitem" onClick={signOut}>{t.signOut}</button>
          {siteLinks && (
            <div className="quiet">
              <Link href="/" legacyBehavior passHref><a role="menuitem">{t.backToSite}</a></Link>
              <span aria-hidden="true">·</span>
              <Link href="/pricing" legacyBehavior passHref><a role="menuitem">{t.pricing}</a></Link>
            </div>
          )}
        </div>
      )}

      <style jsx>{`
        * { box-sizing: border-box; }
        .account { position: relative; flex-shrink: 0; font-family: var(--font-body); color: var(--ink); }
        .avatar { width: 40px; height: 40px; padding: 0; border-radius: 999px; border: 1.5px solid var(--border); background: var(--beige); color: var(--ink); font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; overflow: hidden; display: flex; align-items: center; justify-content: center; }
        .avatar img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .menu { position: absolute; right: 0; top: calc(100% + 8px); z-index: 60; min-width: 220px; padding: 6px; background: var(--white); border: 1px solid var(--border-light); border-radius: 14px; box-shadow: 0 12px 32px rgba(0, 0, 0, 0.14); }
        .who { margin: 0; padding: 8px 12px 6px; font-size: 13px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 260px; }
        .item { display: flex; align-items: center; width: 100%; min-height: 40px; padding: 0 12px; border: 0; border-radius: 8px; background: none; font: inherit; font-size: 15px; font-weight: 500; color: var(--ink); text-decoration: none; text-align: left; cursor: pointer; }
        .item:hover { background: var(--beige); }
        .item.danger { color: var(--error); }
        .quiet { display: flex; flex-wrap: wrap; gap: 4px 8px; margin-top: 6px; padding: 10px 12px 6px; border-top: 1px solid var(--border-light); font-size: 13px; color: var(--muted); }
        .quiet a { color: var(--muted); text-decoration: none; }
        .quiet a:hover { text-decoration: underline; }
        a:focus-visible, button:focus-visible { outline: 2px solid var(--orange); outline-offset: -2px; border-radius: 8px; }
        .avatar:focus-visible { outline-offset: 2px; border-radius: 999px; }
        @media (max-width: 640px) {
          .account { margin-left: auto; }
        }
      `}</style>
    </div>
  )
}
