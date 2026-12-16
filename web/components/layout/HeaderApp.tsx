// En-tête de l'espace connecté (« Mon Tiroir ») : Accueil, Collections,
// Partages, Ventes, Messages (avec sa pastille de non-lus), puis l'avatar et
// son menu (AccountMenu) — Profil, Abonnement, Réglages, Déconnexion, et tout
// en bas un retour discret vers le site et les tarifs. Le site vitrine garde
// son propre en-tête (HeaderTiroirWeb), qui montre « Mon Tiroir » et le même
// avatar à l'utilisateur connecté.
import Link from 'next/link'
import { useRouter } from 'next/router'
import { useEffect, useState } from 'react'
import { useCopy } from '../../locales'
import AccountMenu from './AccountMenu'

/** Onglets, de gauche à droite ; `match` : les adresses qui allument l'onglet. */
const TABS = [
  { key: 'navHome', href: '/accueil', match: ['/accueil'] },
  { key: 'navCollections', href: '/mes-collections', match: ['/mes-collections'] },
  { key: 'navShares', href: '/mes-partages', match: ['/mes-partages'] },
  { key: 'navSales', href: '/ventes', match: ['/ventes'] },
  { key: 'navMessages', href: '/messages', match: ['/messages'] },
] as const

export default function HeaderApp() {
  const router = useRouter()
  const { t: { layout: t } } = useCopy()
  const [unread, setUnread] = useState(0)

  // Pastille de non-lus : relue à chaque changement de page (ouvrir un fil
  // le marque lu) et toutes les minutes tant que l'onglet est visible.
  useEffect(() => {
    let alive = true
    const load = () => {
      if (document.visibilityState !== 'visible') return
      fetch('/api/messages')
        .then(r => (r.ok ? r.json() : null))
        .then(d => { if (alive && d) setUnread(Number(d.unread) || 0) })
        .catch(() => { /* la pastille attendra */ })
    }
    load()
    const poll = setInterval(load, 60_000)
    router.events.on('routeChangeComplete', load)
    return () => {
      alive = false
      clearInterval(poll)
      router.events.off('routeChangeComplete', load)
    }
  }, [router.events])

  const path = router.pathname

  return (
    <header className="app-header">
      <div className="inner">
        <Link href="/accueil" legacyBehavior passHref>
          <a className="logo" aria-label={t.myTiroir}>
            <img src="/icons/app-icon.png" alt="" width={32} height={32} />
            <strong>TiROiR</strong>
          </a>
        </Link>

        <nav className="tabs" aria-label={t.appNav}>
          {TABS.map(tab => {
            const active = tab.match.some(m => path === m || path.startsWith(`${m}/`))
            return (
              <Link key={tab.key} href={tab.href} legacyBehavior passHref>
                <a className={active ? 'tab active' : 'tab'} aria-current={active ? 'page' : undefined}>
                  {t[tab.key]}
                  {tab.key === 'navMessages' && unread > 0 && (
                    <span className="badge" aria-label={t.navUnread.replace('{n}', String(unread))}>{unread > 99 ? '99+' : unread}</span>
                  )}
                </a>
              </Link>
            )
          })}
        </nav>

        <AccountMenu siteLinks />
      </div>

      <style jsx>{`
        * { box-sizing: border-box; }
        .app-header { position: sticky; top: 0; z-index: 50; background: var(--white); border-bottom: 1px solid var(--border-light); font-family: var(--font-body); color: var(--ink); }
        .inner { max-width: 1152px; margin: 0 auto; padding: 0 16px; min-height: 60px; display: flex; align-items: center; gap: 24px; }
        .logo { display: flex; align-items: center; gap: 8px; text-decoration: none; color: inherit; flex-shrink: 0; }
        .logo img { border-radius: 8px; display: block; }
        .logo strong { font-size: 16px; font-weight: 800; letter-spacing: 0.2px; }
        .tabs { display: flex; align-items: stretch; gap: 4px; flex: 1; min-width: 0; overflow-x: auto; scrollbar-width: none; }
        .tabs::-webkit-scrollbar { display: none; }
        .tab { display: flex; align-items: center; min-height: 60px; padding: 0 12px; font-size: 15px; font-weight: 600; color: var(--muted); text-decoration: none; white-space: nowrap; border-bottom: 2px solid transparent; }
        .tab:hover { color: var(--ink); }
        .tab.active { color: var(--ink); border-bottom-color: var(--orange); }
        .badge { margin-left: 6px; min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px; background: var(--orange); color: var(--white); font-size: 12px; font-weight: 700; line-height: 20px; text-align: center; font-variant-numeric: tabular-nums; }
        a:focus-visible, button:focus-visible { outline: 2px solid var(--orange); outline-offset: -2px; border-radius: 8px; }
        @media (max-width: 640px) {
          .inner { flex-wrap: wrap; gap: 0 12px; }
          .logo { min-height: 56px; }
          .logo strong { display: none; }
          .tabs { order: 3; flex-basis: 100%; margin: 0 -16px; padding: 0 8px; border-top: 1px solid var(--border-light); }
          .tab { min-height: 46px; font-size: 14px; padding: 0 8px; }
          .tabs { gap: 0; }
          .badge { margin-left: 4px; }
        }
      `}</style>
    </header>
  )
}
