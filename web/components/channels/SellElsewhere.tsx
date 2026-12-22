// Bloc « Vendre ailleurs » de la fiche objet (/mes-collections/objets/[id]) :
// état de la connexion eBay, « Publier sur eBay » (enchères ou prix fixe),
// « Partager sur Nextdoor », et les diffusions de l'objet avec leur statut.
// Affiché seulement si MULTI_CHANNEL_SELLING l'ouvre à ce compte.
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/router'
import { fill, intlLocale, useCopy } from '../../locales'
import type { EbayCategory, EbayCondition } from '../../lib/channels/ebayClient'
import { EBAY_CONDITIONS } from '../../lib/channels/ebayClient'
import { AUCTION_DAYS, EBAY_TITLE_MAX, ebayTitle, parseEbayForm, type EbayFormError } from '../../lib/channels/ebayMapping'
import { saleHref } from '../../lib/shareSale'
import { nextdoorShareUrl } from '../../lib/channels/nextdoor'
import PartnerButton from '../share/PartnerButton'
import type { ChannelListingView, ChannelsState } from '../../lib/channels/server'

export type SellElsewhereProps = {
  objectId: string
  title: string
  description: string | null
  photoCount: number
  /** Prix de vente de la fiche, pour pré-remplir. */
  suggestedPrice: number | null
  condition: EbayCondition
  state: ChannelsState
  /** Le lien de vente public de la pièce (lib/shareJoin.ts), s'il existe déjà. */
  saleToken: string | null
  /** L'adresse du site, pour un lien complet. */
  origin: string
}

const STATUS_COLOR: Record<ChannelListingView['status'], string> = {
  draft: 'var(--muted)', published: 'var(--success)', error: 'var(--orange)', ended: 'var(--muted)',
}

export default function SellElsewhere({ objectId, title, description, photoCount, suggestedPrice, condition, state, saleToken: initialToken, origin }: SellElsewhereProps) {
  const { t: { inventory: { channels: t } }, locale } = useCopy()
  const router = useRouter()
  const testMode = state.ebayEnv !== 'production'
  const [connected, setConnected] = useState(state.ebayConnected)
  const [listings, setListings] = useState(state.listings)
  const [saleToken, setSaleToken] = useState(initialToken)
  const [sharing, setSharing] = useState(false)
  const [open, setOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [alert, setAlert] = useState<string | null>(null)

  const money = (n: number) =>
    n.toLocaleString(intlLocale(locale), { style: 'currency', currency: 'EUR', maximumFractionDigits: n % 1 ? 2 : 0 })
  const day = (iso: string) => new Date(iso).toLocaleDateString(intlLocale(locale), { day: 'numeric', month: 'long' })

  // Retour de /api/integrations/ebay/connect ou /callback : ?ebay=connected|declined|location|error-<clé>
  useEffect(() => {
    const status = typeof router.query.ebay === 'string' ? router.query.ebay : ''
    if (!status) return
    if (status === 'connected') setNotice(t.connectStatus.connected)
    else if (status === 'declined' || status === 'location') setAlert(t.connectStatus[status])
    else if (status.startsWith('error-')) {
      const key = status.slice(6) as keyof typeof t.ebayErrors
      setAlert(t.ebayErrors[key] ?? t.ebayErrors.generic)
    }
    const { ebay: _e, ...rest } = router.query
    router.replace({ pathname: router.pathname, query: rest, hash: 'vendre-ailleurs' }, undefined, { shallow: true, scroll: false })
  }, [router.query.ebay]) // eslint-disable-line react-hooks/exhaustive-deps

  const ebayListing = listings.find(l => l.channel === 'ebay')
  const ebayLive = ebayListing?.status === 'published' && ebayListing.environment === state.ebayEnv
  // Le lien de l'aperçu Nextdoor : la vraie annonce eBay seulement (jamais celle du mode test).
  const shareTarget = ebayLive && ebayListing?.environment === 'production' ? ebayListing.url : null
  const sharePrice = ebayLive ? ebayListing?.buyNowPrice ?? ebayListing?.startPrice ?? null : suggestedPrice
  // Le lien du post : l'annonce eBay si elle est en ligne, sinon la page de vente publique Tiroir.
  const nextdoorUrl = (token: string | null) => nextdoorShareUrl({
    title, description, url: shareTarget ?? (token ? `${origin}${saleHref(token, objectId)}` : null), forSaleLabel: t.forSale, price: sharePrice ? money(sharePrice) : null,
  })

  async function disconnect() {
    if (!window.confirm(t.disconnectConfirm)) return
    setAlert(null)
    const res = await fetch('/api/integrations/ebay/disconnect', { method: 'POST' }).catch(() => null)
    if (res?.ok) setConnected(false)
    else setAlert(t.disconnectFailed)
  }

  /** Pas encore de page de vente publique : la créer, puis ouvrir Nextdoor avec son lien. */
  async function createAndShare() {
    if (sharing) return
    setSharing(true); setAlert(null)
    // Fenêtre ouverte tout de suite, pendant le clic : après l'attente, le navigateur la bloquerait.
    const win = window.open('about:blank', '_blank')
    if (win) win.opener = null
    try {
      const res = await fetch('/api/shares/sale-link', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ objectId }),
      })
      const data = await res.json().catch(() => ({})) as { token?: string }
      if (!res.ok || !data.token) throw new Error('sale-link')
      setSaleToken(data.token)
      // Fenêtre refusée : le bouton porte maintenant le lien, un second clic suffit.
      if (win) { win.location.href = nextdoorUrl(data.token); shareNextdoor() }
    } catch {
      win?.close()
      setAlert(t.nextdoorFailed)
    }
    setSharing(false)
  }

  function shareNextdoor() {
    // Le lien s'ouvre de lui-même (target _blank) ; on note le partage à côté.
    fetch('/api/objects/channels/nextdoor', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ objectId }), keepalive: true,
    }).catch(() => undefined)
    const now = new Date().toISOString()
    setListings(ls => [
      { channel: 'nextdoor', environment: 'production', format: 'SHARE', status: 'published', url: null, externalListingId: null,
        startPrice: null, reservePrice: null, buyNowPrice: null, currency: 'EUR', duration: null, errorKey: null, updatedAt: now },
      ...ls.filter(l => l.channel !== 'nextdoor'),
    ])
  }

  return (
    <section className="sell-elsewhere" id="vendre-ailleurs" aria-labelledby="vendre-ailleurs-title">
      <div className="head">
        <h2 id="vendre-ailleurs-title">{t.title}</h2>
        {testMode && <span className="badge" title={t.testModeHint}>eBay · {t.testMode}</span>}
      </div>
      <p className="note">{t.intro}</p>

      <div role="status">{notice && <p className="notice notice-ok">{notice}</p>}</div>
      <div role="alert">{alert && <p className="notice notice-error">{alert}</p>}</div>

      {connected ? (
        <div className="row">
          <span className="connected">● {t.ebayConnected}</span>
          <button type="button" className="text-btn" onClick={disconnect}>{t.disconnect}</button>
        </div>
      ) : (
        <form className="connect" method="GET" action="/api/integrations/ebay/connect">
          <p className="note">{t.ebayNotConnected}</p>
          <input type="hidden" name="objectId" value={objectId} />
          <div className="pair">
            <label>
              <span>{t.cityLabel}</span>
              <input name="city" required maxLength={80} autoComplete="address-level2" />
            </label>
            <label className="short">
              <span>{t.postalLabel}</span>
              <input name="postalCode" required inputMode="numeric" pattern="\d{5}" maxLength={5} autoComplete="postal-code" />
            </label>
          </div>
          <button type="submit" className="ghost-btn block">{t.connect}</button>
        </form>
      )}

      {connected && !ebayLive && !open && (
        <PartnerButton partner="ebay" emphasis onClick={() => { setOpen(true); setNotice(null); setAlert(null) }}>{t.publishShort}</PartnerButton>
      )}

      {connected && open && (
        <EbayForm
          objectId={objectId} title={title} photoCount={photoCount} suggestedPrice={suggestedPrice}
          condition={condition} testMode={testMode}
          onCancel={() => setOpen(false)}
          onPublished={listing => {
            setListings(ls => [listing, ...ls.filter(l => l.channel !== 'ebay')])
            setOpen(false)
            setNotice(t.published)
          }}
          onDisconnected={() => setConnected(false)}
        />
      )}

      {shareTarget || saleToken
        ? <PartnerButton partner="nextdoor" href={nextdoorUrl(saleToken)} onClick={shareNextdoor} newWindowLabel={t.nextdoor}>{t.nextdoorShort}</PartnerButton>
        : <PartnerButton partner="nextdoor" onClick={createAndShare} disabled={sharing}>{t.nextdoorShort}</PartnerButton>}
      <p className="note small">{t.nextdoorHint} {shareTarget || saleToken ? t.nextdoorLink : t.nextdoorCreate}</p>

      {listings.length > 0 && (
        <>
          <h3>{t.listingsTitle}</h3>
          <ul className="listings">
            {listings.map(l => {
              const price = l.format === 'SHARE' ? null : l.format === 'AUCTION' && l.startPrice ? fill(t.listingStart, { price: money(l.startPrice) }) : l.startPrice ? money(l.startPrice) : null
              const fake = l.environment !== 'production'
              return (
                <li key={l.channel}>
                  <span className="dot" style={{ background: STATUS_COLOR[l.status] }} />
                  <span className="what">
                    <strong>{l.channel === 'ebay' ? 'eBay' : 'Nextdoor'}</strong> · {t.listingFormat[l.format]}
                    {price ? ` · ${price}` : ''} · {t.listingStatus[l.status]} {fill(t.listingUpdated, { date: day(l.updatedAt) })}
                    {fake && <span className="badge">{t.testMode}</span>}
                    {l.status === 'error' && l.errorKey && <span className="err">{t.ebayErrors[l.errorKey]}</span>}
                  </span>
                  {l.url && l.status === 'published' && (fake
                    ? <span className="muted">{l.externalListingId}</span>
                    : <a href={l.url} target="_blank" rel="noopener noreferrer">{t.listingOpen}</a>)}
                </li>
              )
            })}
          </ul>
        </>
      )}

      <style jsx>{`
        .sell-elsewhere { background: var(--white); border: 1px solid var(--border-light); border-radius: var(--radius); padding: 16px 18px; margin-bottom: 14px; }
        .head { display: flex; align-items: center; gap: 10px; margin-bottom: 6px; }
        h2 { font-size: 13px; font-weight: 700; margin: 0; }
        h3 { font-size: 13px; font-weight: 700; margin: 16px 0 8px; }
        .badge { display: inline-block; font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: var(--beige); color: var(--orange-700); border: 1px solid var(--orange); margin-left: 6px; }
        .note { margin: 0 0 12px; font-size: 13px; color: var(--muted); line-height: 1.45; }
        .note.small { margin-top: -6px; }
        .row { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 12px; font-size: 14px; }
        .connected { color: var(--success); font-weight: 600; }
        .pair { display: grid; grid-template-columns: 1fr 120px; gap: 10px; margin-bottom: 12px; }
        label { display: flex; flex-direction: column; gap: 6px; font-size: 13px; font-weight: 600; }
        input { box-sizing: border-box; width: 100%; min-width: 0; min-height: 44px; padding: 0 12px; border-radius: 10px; border: 1.5px solid var(--border); background: var(--white); color: var(--ink); font: inherit; font-size: 15px; }
        .sell-elsewhere :global(.partner-btn) { width: 100%; margin-bottom: 12px; }
        .listings { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; font-size: 14px; }
        .listings li { display: flex; align-items: flex-start; gap: 10px; }
        .dot { width: 10px; height: 10px; border-radius: 999px; flex-shrink: 0; margin-top: 5px; }
        .what { flex: 1; line-height: 1.45; }
        .err { display: block; color: var(--error); font-size: 13px; }
        .muted { color: var(--muted); font-size: 12px; font-variant-numeric: tabular-nums; }
        .listings a { color: var(--orange-700); font-weight: 600; white-space: nowrap; }
        a:focus-visible, input:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
      `}</style>
    </section>
  )
}

type FormProps = {
  objectId: string
  title: string
  photoCount: number
  suggestedPrice: number | null
  condition: EbayCondition
  testMode: boolean
  onCancel: () => void
  onPublished: (listing: ChannelListingView) => void
  onDisconnected: () => void
}

function EbayForm({ objectId, title, photoCount, suggestedPrice, condition: initialCondition, testMode, onCancel, onPublished, onDisconnected }: FormProps) {
  const { t: { inventory: { channels: t } } } = useCopy()
  const [format, setFormat] = useState<'AUCTION' | 'FIXED_PRICE'>('AUCTION')
  const [listingTitle, setListingTitle] = useState(() => ebayTitle(title))
  const [categories, setCategories] = useState<EbayCategory[] | null>(null)
  const [categoryId, setCategoryId] = useState('')
  const [catState, setCatState] = useState<'idle' | 'loading' | 'failed'>('idle')
  const [condition, setCondition] = useState<EbayCondition>(initialCondition)
  const [startPrice, setStartPrice] = useState(suggestedPrice ? String(Math.round(suggestedPrice * 0.7)) : '')
  const [reservePrice, setReservePrice] = useState('')
  const [buyNowPrice, setBuyNowPrice] = useState('')
  const [price, setPrice] = useState(suggestedPrice ? String(suggestedPrice) : '')
  const [days, setDays] = useState<number>(7)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function suggest(q: string) {
    setCatState('loading')
    try {
      const res = await fetch(`/api/objects/channels/ebay-category?q=${encodeURIComponent(q)}`)
      if (!res.ok) throw new Error('category')
      const { categories: list } = (await res.json()) as { categories: EbayCategory[] }
      setCategories(list)
      setCategoryId(id => (list.some(c => c.categoryId === id) ? id : list[0]?.categoryId ?? ''))
      setCatState('idle')
    } catch {
      setCatState('failed')
    }
  }
  useEffect(() => { suggest(listingTitle) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const body = useMemo(() => ({
    objectId, format, title: listingTitle, categoryId, condition, startPrice, reservePrice, buyNowPrice, price, days,
  }), [objectId, format, listingTitle, categoryId, condition, startPrice, reservePrice, buyNowPrice, price, days])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    const check = parseEbayForm(body)
    if (!check.ok) return setError(t.formErrors[check.error as EbayFormError])
    setError(null)
    setBusy(true)
    try {
      const res = await fetch('/api/objects/channels/ebay-publish', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.listing) return onPublished(data.listing as ChannelListingView)
      if (data.error === 'NOT_CONNECTED') onDisconnected()
      if (data.error === 'EBAY' && data.errorKey) setError(t.ebayErrors[data.errorKey as keyof typeof t.ebayErrors] ?? t.ebayErrors.generic)
      else if (data.field) setError(t.formErrors[data.field as EbayFormError] ?? t.errors.generic)
      else setError(t.errors[data.error as keyof typeof t.errors] ?? t.errors.generic)
    } catch {
      setError(t.errors.generic)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="ebay-form" onSubmit={submit} noValidate>
      <fieldset className="formats">
        <legend className="sr">{t.publish}</legend>
        {(['AUCTION', 'FIXED_PRICE'] as const).map(f => (
          <label key={f} className={format === f ? 'on' : ''}>
            <input type="radio" name="format" value={f} checked={format === f} onChange={() => setFormat(f)} />
            {f === 'AUCTION' ? t.formatAuction : t.formatFixed}
          </label>
        ))}
      </fieldset>

      <label className="field">
        <span>{t.titleLabel} <em>{fill(t.titleCount, { n: listingTitle.length })}</em></span>
        <input value={listingTitle} maxLength={EBAY_TITLE_MAX} onChange={e => setListingTitle(e.target.value)} />
      </label>

      <div className="field">
        <span className="lbl">{t.categoryLabel}</span>
        <div className="inline">
          <select value={categoryId} onChange={e => setCategoryId(e.target.value)} disabled={!categories?.length} aria-label={t.categoryLabel}>
            {(categories ?? []).map(c => (
              <option key={c.categoryId} value={c.categoryId}>{[...c.path, c.categoryName].join(' › ')}</option>
            ))}
          </select>
          <button type="button" className="small-btn" onClick={() => suggest(listingTitle)} disabled={catState === 'loading'}>
            {catState === 'loading' ? t.categoryLoading : t.categorySearch}
          </button>
        </div>
        {catState === 'failed' && <span className="hint warn">{t.categoryFailed}</span>}
        {categories && !categories.length && <span className="hint warn">{t.categoryNone}</span>}
      </div>

      <label className="field">
        <span>{t.conditionLabel}</span>
        <select value={condition} onChange={e => setCondition(e.target.value as EbayCondition)}>
          {EBAY_CONDITIONS.map(c => <option key={c} value={c}>{t.conditions[c]}</option>)}
        </select>
      </label>

      {format === 'AUCTION' ? (
        <>
          <div className="grid">
            <label className="field">
              <span>{t.startLabel} (€)</span>
              <input inputMode="decimal" value={startPrice} onChange={e => setStartPrice(e.target.value)} required />
            </label>
            <label className="field">
              <span>{t.buyNowLabel} (€)</span>
              <input inputMode="decimal" value={buyNowPrice} onChange={e => setBuyNowPrice(e.target.value)} />
              <span className="hint">{t.buyNowHint}</span>
            </label>
          </div>
          <label className="field">
            <span>{t.reserveLabel} (€)</span>
            <input inputMode="decimal" value={reservePrice} onChange={e => setReservePrice(e.target.value)} />
            <span className="hint">{t.reserveHint}</span>
          </label>
          <label className="field">
            <span>{t.durationLabel}</span>
            <select value={days} onChange={e => setDays(Number(e.target.value))}>
              {AUCTION_DAYS.map(d => <option key={d} value={d}>{fill(t.durationDays, { n: d })}</option>)}
            </select>
          </label>
        </>
      ) : (
        <label className="field">
          <span>{t.priceLabel} (€)</span>
          <input inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} required />
        </label>
      )}

      <p className="hint">{fill(t.photosLabel, { n: Math.min(photoCount, 24) })}</p>
      <p className="fees">{t.fees}</p>

      <div role="alert">{error && <p className="notice notice-error form-notice">{error}</p>}</div>

      <div className="actions">
        <button type="button" className="ghost-btn" onClick={onCancel} disabled={busy}>{t.cancel}</button>
        <button type="submit" className="primary-btn" disabled={busy} aria-busy={busy}>{busy ? t.publishing : testMode ? t.submitTest : t.submit}</button>
      </div>

      <style jsx>{`
        .ebay-form { border-top: 1px solid var(--border-light); padding-top: 14px; margin-bottom: 14px; display: flex; flex-direction: column; gap: 12px; }
        .formats { border: none; margin: 0; padding: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
        .formats label { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; border-radius: 10px; border: 1.5px solid var(--border); font-weight: 700; font-size: 14px; cursor: pointer; }
        .formats label.on { border-color: var(--orange); background: var(--beige); }
        .formats input { accent-color: var(--orange); }
        .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
        .field { display: flex; flex-direction: column; gap: 6px; font-size: 13px; font-weight: 600; }
        .lbl { font-size: 13px; font-weight: 600; }
        em { font-style: normal; font-weight: 400; color: var(--muted); float: right; }
        .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
        .inline { display: flex; gap: 8px; }
        .inline select { flex: 1; min-width: 0; }
        input, select { min-height: 44px; padding: 0 12px; border-radius: 10px; border: 1.5px solid var(--border); background: var(--white); color: var(--ink); font: inherit; font-size: 15px; font-weight: 400; }
        .small-btn { flex: none; min-height: 44px; padding: 0 12px; border-radius: 10px; border: 1.5px solid var(--border); background: var(--white); font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
        .hint { font-size: 12px; font-weight: 400; color: var(--muted); margin: 0; }
        .hint.warn { color: var(--orange-700); }
        .fees { margin: 0; padding: 10px 12px; border-radius: 10px; background: var(--beige); font-size: 13px; line-height: 1.45; }
        .form-notice { margin: 0; }
        .actions { display: flex; gap: 10px; }
        .actions :global(.primary-btn), .actions :global(.ghost-btn) { flex: 1; }
        input:focus-visible, select:focus-visible, button:focus-visible { outline: 2px solid var(--orange); outline-offset: 2px; }
        @media (max-width: 480px) { .grid { grid-template-columns: 1fr; } }
      `}</style>
    </form>
  )
}
