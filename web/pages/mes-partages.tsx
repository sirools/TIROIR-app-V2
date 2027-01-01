import type { GetServerSideProps } from 'next'
import ProSaleNotice from '../components/sales/ProSaleNotice'
import { sellerIsPro } from '../lib/proSalesServer'
import Head from 'next/head'
import { useState } from 'react'
import { serverSupabase, adminSupabase } from '../lib/supabase'
import HeaderApp from '../components/layout/HeaderApp'
import FooterTiroirWeb from '../components/layout/FooterTiroirWeb'
import { asLocale, localePrefix } from '../lib/localeRouting'
import { fill, intlLocale, useCopy } from '../locales'
import ShareMosaic from '../components/share/ShareMosaic'
import { loadShareMosaics } from '../lib/inventoryServer'
import { publicShareOptions, type PublicShareOptions } from '../lib/shareSettings'
import { WELCOME_MAX } from '../lib/shareWelcome'

/** Jamais l'empreinte du mot de passe : seulement ce qui s'affiche (lib/shareSettings). */
type ShareOptions = PublicShareOptions

interface ShareLinkCard {
  id: string
  token: string
  /** null : partage sans titre (libellé traduit à l'affichage). */
  title: string | null
  objectCount: number
  createdAt: string
  expiresAt: string | null
  options: ShareOptions
  isArchived: boolean
  /** Ouvertures du lien (share_links.view_count). */
  views: number
  /** Photos de la vignette (adresses signées une heure), vide si aucun objet n'a de photo. */
  photos: string[]
}

interface Props {
  shares: ShareLinkCard[]
  /** Fiche de facturation remplie : ses ventes se font sur facture, entre professionnels (lib/proSales.ts). */
  sellerPro?: boolean
}

// ── Modale de paramètres ────────────────────────────────────────────────────────

function ShareSettingsModal({
  share,
  sellerPro,
  onClose,
  onSaved,
}: {
  share: ShareLinkCard
  sellerPro: boolean
  onClose: () => void
  onSaved: (updated: { isArchived: boolean; options: ShareOptions }) => void
}) {
  const { t: { account: { myShares: t } } } = useCopy()
  const [isPrivate, setIsPrivate] = useState(!!share.options.password_protected)
  const [isArchived, setIsArchived] = useState(share.isArchived)
  const [password, setPassword] = useState('')
  const [welcome, setWelcome] = useState(share.options.welcome_message ?? '')
  const [saleMode, setSaleMode] = useState(!!share.options.sale_mode)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<'passwordRequired' | 'saveError' | null>(null)

  async function handleSave() {
    setError(null)

    const wasPrivate = !!share.options.password_protected
    const trimmed = password.trim()

    if (isPrivate && !wasPrivate && trimmed.length < 4) {
      setError('passwordRequired')
      return
    }

    setSaving(true)
    try {
      // Enregistré côté serveur : il garde l'empreinte existante si aucun
      // nouveau mot de passe n'est saisi (lib/shareSettings, mergeShareOptions).
      const res = await fetch('/api/shares/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: share.id, isPrivate, isArchived, password: isPrivate && trimmed ? trimmed : null, welcome, saleMode }),
      }).catch(() => null)
      const data = res ? await res.json().catch(() => null) : null

      if (!res?.ok || !data?.options) {
        setError(data?.error === 'PASSWORD_REQUIRED' ? 'passwordRequired' : 'saveError')
        return
      }

      onSaved({ isArchived: !!data.isArchived, options: data.options as ShareOptions })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <h2 className="modal-title">{t.settings}</h2>
        <p className="modal-sub">{share.title ?? t.untitled}</p>

        <div className="field">
          <span className="field-label">{t.visibility}</span>
          <div className="segmented">
            <button
              type="button"
              className={`segment ${!isPrivate ? 'active' : ''}`}
              onClick={() => setIsPrivate(false)}
            >
              {t.public}
            </button>
            <button
              type="button"
              className={`segment ${isPrivate ? 'active' : ''}`}
              onClick={() => setIsPrivate(true)}
            >
              {t.private}
            </button>
          </div>
          {isPrivate && (
            <input
              type="password"
              className="password-input"
              placeholder={share.options.password_protected ? t.keepPassword : t.passwordPlaceholder}
              value={password}
              onChange={e => setPassword(e.target.value)}
            />
          )}
          {isPrivate && (
            <label className="welcome-field">
              <span className="field-label">{t.welcomeLabel}</span>
              <textarea
                className="welcome-input"
                rows={4}
                maxLength={WELCOME_MAX}
                placeholder={t.welcomePlaceholder}
                value={welcome}
                onChange={e => setWelcome(e.target.value)}
              />
              <span className="welcome-hint">{t.welcomeHint} · {welcome.length}/{WELCOME_MAX}</span>
            </label>
          )}
        </div>

        <div className="field">
          <span className="field-label">{t.saleLabel}</span>
          <div className="segmented">
            <button type="button" className={`segment ${!saleMode ? 'active' : ''}`} onClick={() => setSaleMode(false)}>
              {t.saleOff}
            </button>
            <button type="button" className={`segment ${saleMode ? 'active' : ''}`} onClick={() => setSaleMode(true)}>
              {t.saleOn}
            </button>
          </div>
          <p className="welcome-hint">{saleMode ? t.saleOnHint : t.saleOffHint}</p>
          {saleMode && sellerPro && <ProSaleNotice />}
        </div>

        <div className="field">
          <span className="field-label">{t.status}</span>
          <div className="segmented">
            <button
              type="button"
              className={`segment ${!isArchived ? 'active' : ''}`}
              onClick={() => setIsArchived(false)}
            >
              {t.active}
            </button>
            <button
              type="button"
              className={`segment ${isArchived ? 'active' : ''}`}
              onClick={() => setIsArchived(true)}
            >
              {t.archived}
            </button>
          </div>
          {isArchived && (
            <p className="field-hint">{t.archivedHint}</p>
          )}
        </div>

        {error && <p className="modal-error">{t[error]}</p>}

        <div className="modal-actions">
          <button type="button" className="btn-ghost" onClick={onClose} disabled={saving}>{t.cancel}</button>
          <button type="button" className="btn-primary" onClick={handleSave} disabled={saving}>
            {saving ? t.saving : t.save}
          </button>
        </div>
      </div>

      <style jsx>{`
        .modal-overlay {
          position: fixed; inset: 0; background: rgba(26, 22, 18, 0.45);
          display: flex; align-items: center; justify-content: center;
          padding: 20px; z-index: 100;
        }
        .modal {
          background: #fff; border-radius: 20px; padding: 28px;
          width: 100%; max-width: 380px; box-shadow: 0 20px 60px rgba(0,0,0,0.2);
        }
        .modal-title { font-size: 19px; font-weight: 800; color: var(--ink); }
        .modal-sub { font-size: 13px; color: var(--text-tertiary); margin-top: 4px; margin-bottom: 20px; }
        .field { margin-bottom: 20px; }
        .field-label {
          display: block; font-size: 12px; font-weight: 700; color: var(--muted);
          text-transform: uppercase; letter-spacing: 0.4px; margin-bottom: 8px;
        }
        .segmented { display: flex; gap: 4px; padding: 4px; background: var(--border-light); border-radius: 12px; }
        .segment {
          flex: 1; padding: 9px 12px; border-radius: 9px; border: 0; background: transparent;
          color: var(--muted); font-size: 13px; font-weight: 600; cursor: pointer;
          transition: background 0.15s, color 0.15s;
        }
        .segment.active { background: #fff; color: var(--ink); box-shadow: 0 1px 4px rgba(0,0,0,0.08); }
        .password-input {
          width: 100%; margin-top: 10px; padding: 11px 14px; border-radius: 12px;
          border: 1px solid rgba(0,0,0,0.12); font-size: 14px; box-sizing: border-box;
        }
        .welcome-field { display: block; margin-top: 16px; }
        .welcome-input {
          width: 100%; padding: 11px 14px; border-radius: 12px; resize: vertical;
          border: 1px solid rgba(0,0,0,0.12); font: inherit; font-size: 14px; line-height: 1.45; box-sizing: border-box;
        }
        .welcome-hint { display: block; font-size: 12px; color: var(--muted); margin-top: 6px; line-height: 1.4; }
        .field-hint { font-size: 12px; color: #C0392B; margin-top: 8px; line-height: 1.4; }
        .modal-error { font-size: 13px; color: #C0392B; font-weight: 600; margin-bottom: 12px; }
        .modal-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 8px; }
        .btn-ghost {
          padding: 10px 16px; border-radius: 12px; border: 1px solid rgba(0,0,0,0.12);
          background: transparent; color: var(--muted); font-size: 14px; font-weight: 600; cursor: pointer;
        }
        .btn-primary {
          padding: 10px 18px; border-radius: 12px; border: 0;
          background: #F26900; color: #fff; font-size: 14px; font-weight: 700; cursor: pointer;
        }
        .btn-primary:disabled, .btn-ghost:disabled { opacity: 0.6; cursor: default; }
      `}</style>
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function MesPartages({ shares: initialShares, sellerPro = false }: Props) {
  const { t: { account: { myShares: t } }, locale } = useCopy()
  const now = Date.now()
  const [sortAsc, setSortAsc] = useState(false)
  const [shares, setShares] = useState(initialShares)
  const [editingToken, setEditingToken] = useState<string | null>(null)
  /** Actifs d'abord ; l'historique (archivés, expirés) reste consultable et réactivable. */
  const [filter, setFilter] = useState<'active' | 'history'>('active')
  const [copiedToken, setCopiedToken] = useState<string | null>(null)

  const isOver = (s: ShareLinkCard) => s.isArchived || (s.expiresAt ? new Date(s.expiresAt).getTime() < now : false)
  const activeCount = shares.filter(s => !isOver(s)).length
  const historyCount = shares.length - activeCount
  const day = (iso: string) => new Date(iso).toLocaleDateString(intlLocale(locale), { day: 'numeric', month: 'long', year: 'numeric' })

  async function copyLink(token: string) {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${localePrefix(locale)}/s/${token}`)
      setCopiedToken(token)
      setTimeout(() => setCopiedToken(c => (c === token ? null : c)), 1800)
    } catch { /* presse-papiers refusé : le lien s'ouvre toujours d'un clic */ }
  }

  const sorted = shares.filter(s => (filter === 'active') !== isOver(s)).sort((a, b) => {
    const diff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    return sortAsc ? diff : -diff
  })

  const editingShare = shares.find(s => s.token === editingToken) ?? null

  return (
    <>
      <Head>
        <title>{t.metaTitle}</title>
        <meta name="robots" content="noindex,nofollow" />
      </Head>

      <HeaderApp />

      <main className="main">
        <div className="page-hero">
          <div>
            <h1 className="page-title">{t.title}</h1>
            <p className="page-sub">
              {fill(activeCount !== 1 ? t.countMany : t.countOne, { n: activeCount })}
            </p>
          </div>
          {shares.length > 1 && (
            <button className="sort-btn" onClick={() => setSortAsc(v => !v)} type="button">
              <span className="sort-arrow">{sortAsc ? '↑' : '↓'}</span>
              {sortAsc ? t.oldestFirst : t.newestFirst}
            </button>
          )}
        </div>

        {historyCount > 0 && (
          <div className="filter" role="group" aria-label={t.filterLabel}>
            <button type="button" aria-pressed={filter === 'active'} onClick={() => setFilter('active')}>
              {fill(t.filterActive, { n: activeCount })}
            </button>
            <button type="button" aria-pressed={filter === 'history'} onClick={() => setFilter('history')}>
              {fill(t.filterHistory, { n: historyCount })}
            </button>
          </div>
        )}

        {shares.length > 0 && sorted.length === 0 && <p className="none">{t.noActive}</p>}

        {shares.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">🔗</div>
            <h2 className="empty-title">{t.emptyTitle}</h2>
            <p className="empty-sub">{t.emptyText}</p>
          </div>
        ) : (
          <div className="grid">
            {sorted.map(share => {
              const isExpired = share.expiresAt ? new Date(share.expiresAt).getTime() < now : false
              const isUnavailable = isExpired || share.isArchived
              return (
                <a
                  key={share.token}
                  href={`${localePrefix(locale)}/s/${share.token}?gerer=1`}
                  className={`card ${isUnavailable ? 'expired' : ''}`}
                >
                  <ShareMosaic photos={share.photos} more={Math.max(0, share.objectCount - share.photos.length)} />
                  <div className="card-body">
                    <h2 className="card-title">{share.title ?? t.untitled}</h2>
                    <p className="card-meta">
                      {fill(share.objectCount !== 1 ? t.objectsMany : t.objectsOne, { n: share.objectCount })}
                      {share.options.password_protected && ` · ${t.private}`}
                      {share.options.sale_mode && ` · ${t.saleBadge}`}
                    </p>
                    <p className="card-date">
                      {fill(t.createdOn, { date: day(share.createdAt) })}
                      {share.expiresAt && !isUnavailable ? ` · ${fill(t.expiresOn, { date: day(share.expiresAt) })}` : ''}
                    </p>
                    <p className="card-date">{fill(share.views === 1 ? t.opensOne : t.opensOther, { n: share.views })}</p>
                    {(share.options.contact_name || share.options.contact_email) && (
                      <p className="card-contact">
                        👤 {[share.options.contact_name, share.options.contact_email].filter(Boolean).join(' · ')}
                      </p>
                    )}
                    {share.isArchived
                      ? <span className="badge-expired">{t.archived}</span>
                      : isExpired && <span className="badge-expired">{t.expired}</span>
                    }
                  </div>
                  {!isUnavailable && (
                    <button
                      type="button"
                      className="settings-btn copy-btn"
                      aria-label={t.copyLink}
                      title={copiedToken === share.token ? t.copied : t.copyLink}
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); copyLink(share.token) }}
                    >
                      {copiedToken === share.token ? '✓' : '📋'}
                    </button>
                  )}
                  <button
                    type="button"
                    className="settings-btn stats-btn"
                    aria-label={`${t.stats} — ${share.title ?? t.untitled}`}
                    title={t.stats}
                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); window.location.assign(`${localePrefix(locale)}/statistiques/${share.token}`) }}
                  >
                    📊
                  </button>
                  <button
                    type="button"
                    className="settings-btn"
                    aria-label={t.settings}
                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); setEditingToken(share.token) }}
                  >
                    ⚙️
                  </button>
                </a>
              )
            })}
          </div>
        )}
      </main>
      <FooterTiroirWeb />

      {editingShare && (
        <ShareSettingsModal
          share={editingShare}
          sellerPro={sellerPro}
          onClose={() => setEditingToken(null)}
          onSaved={({ isArchived, options }) => {
            setShares(prev => prev.map(s => s.token === editingShare.token ? { ...s, isArchived, options } : s))
            setEditingToken(null)
          }}
        />
      )}

      <style jsx>{`
        .main { max-width: 1200px; width: 100%; margin: 0 auto; padding: 32px 24px 56px; box-sizing: border-box; }

        .page-hero {
          display: flex; align-items: flex-end; justify-content: space-between;
          flex-wrap: wrap; gap: 12px; margin-bottom: 28px;
        }
        .page-title { font-size: 28px; font-weight: 800; color: var(--ink); line-height: 1.2; }
        .page-sub { font-size: 14px; color: var(--text-tertiary); margin-top: 6px; }

        .sort-btn {
          display: inline-flex; align-items: center; gap: 6px;
          background: #fff; border: 1px solid rgba(0,0,0,0.1); border-radius: 999px;
          padding: 9px 16px; font-size: 13px; font-weight: 600; color: #4A443E;
          cursor: pointer; transition: border-color 0.15s, color 0.15s;
        }
        .sort-btn:hover { border-color: #F26900; color: #F26900; }
        .sort-arrow { font-size: 14px; }

        .grid {
          display: grid;
          width: 100%;
          grid-template-columns: 1fr;
          gap: 20px;
        }
        @media (min-width: 640px) {
          .grid { grid-template-columns: 1fr 1fr; }
        }
        @media (min-width: 980px) {
          .grid { grid-template-columns: 1fr 1fr 1fr; }
        }
        @media (min-width: 1240px) {
          .grid { grid-template-columns: 1fr 1fr 1fr 1fr; }
        }

        .card {
          position: relative;
          display: flex; flex-direction: column;
          background: #fff; border: 1px solid rgba(0,0,0,0.06); border-radius: 16px;
          box-shadow: 0 6px 20px rgba(0,0,0,0.06);
          overflow: hidden;
          text-decoration: none; color: inherit;
          transition: box-shadow 0.15s, transform 0.15s;
          min-width: 0;
        }
        .card:hover { box-shadow: 0 10px 28px rgba(0,0,0,0.1); transform: translateY(-2px); }
        .card.expired { opacity: 0.55; }

        .card-body { min-width: 0; flex: 1; padding: 14px 18px 18px; }
        .card-title {
          font-size: 15px; font-weight: 700; color: var(--ink);
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
        .card-meta { font-size: 13px; color: var(--muted); margin-top: 4px; }
        .card-date { font-size: 12px; color: var(--text-tertiary); margin-top: 8px; }
        .card-contact {
          font-size: 12px; color: var(--muted); margin-top: 6px;
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
        .badge-expired {
          display: inline-block; margin-top: 8px;
          background: #FDECEA; color: #C0392B;
          font-size: 11px; font-weight: 700; text-transform: uppercase;
          padding: 3px 8px; border-radius: 999px;
        }

        .settings-btn {
          position: absolute; top: 14px; right: 14px;
          width: 30px; height: 30px; border-radius: 9px; border: 0;
          background: var(--white); font-size: 14px; cursor: pointer;
          display: grid; place-items: center; flex-shrink: 0;
          box-shadow: 0 1px 4px rgba(0,0,0,0.15);
          transition: background 0.15s;
        }
        .settings-btn:hover { background: var(--beige-2); }
        .copy-btn { right: 52px; }
        .stats-btn { right: 92px; }
        .filter { display: inline-flex; margin-bottom: 20px; border: 1px solid rgba(0,0,0,0.1); border-radius: 999px; overflow: hidden; background: #fff; }
        .filter button { padding: 9px 16px; border: 0; background: none; font: inherit; font-size: 13px; font-weight: 600; color: #4A443E; cursor: pointer; }
        .filter button[aria-pressed='true'] { background: var(--beige); color: var(--ink); }
        .filter button:focus-visible, .settings-btn:focus-visible { outline: 2px solid var(--orange); outline-offset: -2px; }
        .none { margin: 0 0 20px; font-size: 15px; color: var(--muted); }

        .empty-state {
          display: flex; flex-direction: column; align-items: center;
          gap: 12px; padding: 80px 24px; text-align: center;
        }
        .empty-icon { font-size: 56px; }
        .empty-title { font-size: 20px; font-weight: 800; color: var(--ink); }
        .empty-sub { font-size: 14px; color: var(--muted); }
      `}</style>
    </>
  )
}

export const getServerSideProps: GetServerSideProps = async (ctx) => {
  const supabase = serverSupabase(ctx)
  // getUser() et non getSession() : getSession() lit le cookie sans vérifier
  // sa signature ; un cookie fabriqué passerait. getUser() fait valider le
  // jeton par Supabase avant toute lecture avec la clé service.
  const { data: { user: verifiedUser } } = await supabase.auth.getUser()
  const session = verifiedUser ? { user: verifiedUser } : null

  if (!session) {
    // Destination absolue : Next n'y ajoute pas la langue, on la garde.
    return { redirect: { destination: `${localePrefix(asLocale(ctx.locale))}/login`, permanent: false } }
  }

  const admin = adminSupabase()
  const { data: links } = await admin
    .from('share_links')
    .select('id, token, title, object_ids, options, created_at, expires_at, is_archived, view_count')
    .eq('user_id', session.user.id)
    .order('created_at', { ascending: false })

  const mosaics = await loadShareMosaics(admin, session.user.id, links ?? [])

  const shares: ShareLinkCard[] = (links ?? []).map(l => ({
    id: l.id,
    token: l.token,
    title: l.title ?? null,
    objectCount: Array.isArray(l.object_ids) ? l.object_ids.length : 0,
    createdAt: l.created_at,
    expiresAt: l.expires_at,
    options: publicShareOptions(l.options),
    isArchived: !!l.is_archived,
    views: l.view_count ?? 0,
    photos: mosaics[l.id] ?? [],
  }))

  return { props: { shares, sellerPro: await sellerIsPro(admin, session.user.id) } }
}
