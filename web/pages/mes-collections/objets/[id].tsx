// pages/mes-collections/objets/[id].tsx — la fiche d'un objet du
// propriétaire connecté : photos, valeur (la sienne, l'estimation et sa
// fourchette, le prix de vente), statut modifiable, caractéristiques, et
// « Mettre en vente sur Leboncoin » (Pro, Business), et « Vendre ailleurs »
// (eBay, Nextdoor : components/channels, drapeau MULTI_CHANNEL_SELLING). La fiche se modifie
// dans l'app ; ici, seul le statut change.
import type { GetServerSidePropsContext } from 'next'
import Head from 'next/head'
import Link from 'next/link'
import { useRouter } from 'next/router'
import { useEffect, useState } from 'react'
import HeaderApp from '../../../components/layout/HeaderApp'
import FooterTiroirWeb from '../../../components/layout/FooterTiroirWeb'
import { NO_COLLECTION, normCurrency, STATUSES, STATUS_COLOR, type Status } from '../../../lib/inventory'
import { loadObject, requireOwner, type ObjectDetail } from '../../../lib/inventoryServer'
import { auctionsEnabled } from '../../../lib/auction'
import { channelsEnabledFor, ebayEnv } from '../../../lib/channels/config'
import { suggestCondition } from '../../../lib/channels/ebayMapping'
import { canonicalAttributeKey } from '../../../lib/listing'
import { loadChannels } from '../../../lib/channels/server'
import { highlightLeboncoin, visitCountry } from '../../../lib/bridgeAdvice'
import { bridgeRowFor, type BridgeRow } from '../../../lib/bridgesServer'
import { publicSaleToken, sharesToJoin, type JoinableShare } from '../../../lib/shareJoin'
import { siteOrigin } from '../../../lib/linkPreview'
import AddToShare from '../../../components/share/AddToShare'
import { loadListingLinks, type ListingLink } from '../../../lib/listingLinks'
import ListingLinks from '../../../components/sales/ListingLinks'
import BridgeBoard from '../../../components/sales/BridgeBoard'
import SellElsewhere, { type SellElsewhereProps } from '../../../components/channels/SellElsewhere'
import PartnerButton from '../../../components/share/PartnerButton'
import DownloadPhotos from '../../../components/photos/DownloadPhotos'
import PhotoEditor from '../../../components/photos/PhotoEditor'
import { fill, intlLocale, useCopy } from '../../../locales'

type Props = {
  object: ObjectDetail
  canList: boolean
  canAuction: boolean
  /** Bloc « Vendre ailleurs » (MULTI_CHANNEL_SELLING) ; null s'il est fermé à ce compte. */
  channels: Pick<SellElsewhereProps, 'state' | 'condition' | 'saleToken' | 'origin'> | null
  /** Les autres plateformes (lib/bridges.ts), avec la plateforme conseillée ; null si la pièce est partie. */
  bridge: BridgeRow | null
  /** Les partages actifs du compte où la pièce n'est pas encore. */
  shares: JoinableShare[]
  /** Les liens des annonces déposées ailleurs. */
  links: ListingLink[]
}

export async function getServerSideProps(ctx: GetServerSidePropsContext) {
  const gate = await requireOwner(ctx)
  if ('redirect' in gate) return gate
  const object = await loadObject(gate.owner, String(ctx.params?.id ?? ''))
  if (!object) return { notFound: true as const }
  const { owner } = gate
  let channels: Props['channels'] = null
  if (channelsEnabledFor({ email: owner.email, email_confirmed_at: owner.emailConfirmedAt })) {
    try {
      channels = {
        state: await loadChannels(owner, object.id, ebayEnv()), condition: suggestCondition(object.attributes),
        saleToken: await publicSaleToken(owner.admin, owner.userId, object.id).catch(() => null), origin: siteOrigin(ctx.req.headers.host),
      }
    } catch (e) {
      // Tables pas encore créées : la fiche s'affiche sans le bloc.
      console.error('objets/[id] channels', e instanceof Error ? e.message : 'failed')
    }
  }
  const bridge = await bridgeRowFor(owner.admin, owner.userId, object.id, { signupPersona: owner.signupPersona, visitCountry: visitCountry(ctx.req) }).catch(() => null)
  const shares = await sharesToJoin(owner.admin, owner.userId, object.id).catch(() => [])
  const links = await loadListingLinks(owner.admin, owner.userId, object.id).catch(() => [])
  return { props: { object, canList: owner.canList, canAuction: auctionsEnabled(), channels, bridge, shares, links } }
}

/** Attributs de service (prêt), montrés ailleurs ou pas du tout. */
const HIDDEN_ATTRS = ['loaned_to', 'loan_return_date']

export default function InventoryObjectPage({ object: o, canList, canAuction, channels, bridge, shares, links }: Props) {
  const router = useRouter()
  const { t: { inventory: ti, share }, locale } = useCopy()
  const t = ti.object
  const [status, setStatus] = useState<string | null>(o.status)
  // Un pont change le statut côté serveur : le sélecteur suit la fiche rechargée.
  useEffect(() => setStatus(o.status), [o.status])
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [photo, setPhoto] = useState(0)

  const qty = o.quantity ?? 1
  const currency = normCurrency(o.value_currency)
  const money = (n: number) =>
    n.toLocaleString(intlLocale(locale), { style: 'currency', currency, maximumFractionDigits: n % 1 ? 2 : 0 })
  const day = (iso: string | null) =>
    iso ? new Date(iso).toLocaleDateString(intlLocale(locale), { day: 'numeric', month: 'long', year: 'numeric' }) : ''
  const labelOf = (s: string | null) => (s ? (share.status as Record<string, string>)[s] ?? s : '')
  const attrLabel = (key: string) =>
    (share.attrs as Record<string, string>)[canonicalAttributeKey(key)] ?? key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, ' ')

  const back = `/mes-collections/${o.collection_id ?? NO_COLLECTION}`
  const salePrice = o.sale_price_lot ?? (o.sale_price !== null ? o.sale_price * qty : null)
  const attributes = Object.entries(o.attributes ?? {})
    .filter(([k, v]) => !HIDDEN_ATTRS.includes(k) && (typeof v === 'string' || typeof v === 'number') && String(v).trim())

  async function changeStatus(next: Status) {
    if (busy || next === status) return
    const before = status
    setBusy(true)
    setFailed(false)
    setStatus(next)
    try {
      const res = await fetch('/api/objects/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: [o.id], status: next }),
      })
      if (!res.ok) throw new Error('status')
      // Les ponts dépendent du statut : on relit la fiche.
      void router.replace(router.asPath, undefined, { scroll: false })
    } catch {
      setStatus(before)
      setFailed(true)
    }
    setBusy(false)
  }

  const current = o.photos[photo] ?? null
  const gone = ['sold', 'given', 'lost'].includes(status ?? '')
  const showLeboncoin = canList && !gone && highlightLeboncoin(bridge)

  return (
    <>
      <Head>
        <title>{`${o.title} — Tiroir`}</title>
        <meta name="robots" content="noindex,nofollow" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <div className="root">
        <HeaderApp />
        <main className="main">
          <Link href={back} legacyBehavior passHref>
            <a className="back-link">← {o.collection_name ?? ti.noCollection}</a>
          </Link>

          <div className="layout">
            <div className="gallery">
              <div className="photo">
                {current ? (
                  <a href={current.full} target="_blank" rel="noopener noreferrer">
                    <img src={current.src} alt={fill(t.photoAlt, { n: photo + 1, title: o.title })} />
                  </a>
                ) : (
                  <span className="no-photo">{t.noPhoto}</span>
                )}
              </div>
              {o.photos.length > 1 && (
                <div className="thumbs">
                  {o.photos.map((p, i) => (
                    <button
                      key={i} type="button" className={i === photo ? 'on' : ''}
                      aria-label={fill(t.photoAlt, { n: i + 1, title: o.title })} aria-pressed={i === photo}
                      onClick={() => setPhoto(i)}
                    >
                      <img src={p.src} alt="" loading="lazy" />
                    </button>
                  ))}
                </div>
              )}
              <div className="photo-tools"><PhotoEditor objectId={o.id} /></div>
              <DownloadPhotos title={o.title} photos={o.photos} />
            </div>

            <div className="info">
              <h1 className="title">{o.title}</h1>
              <p className="sub">
                {qty > 1 && <span>{t.quantity} : {qty} · </span>}
                {fill(t.addedOn, { date: day(o.created_at) })}
              </p>

              <div className="block">
                <label htmlFor="object-status">{t.statusLabel}</label>
                <div className="status-row">
                  <span className="dot" style={{ background: STATUS_COLOR[status ?? ''] ?? 'var(--text-tertiary)' }} />
                  <select id="object-status" value={status ?? ''} disabled={busy} onChange={e => changeStatus(e.target.value as Status)}>
                    {status && !(STATUSES as readonly string[]).includes(status) && <option value={status}>{status}</option>}
                    {STATUSES.map(s => <option key={s} value={s}>{labelOf(s)}</option>)}
                  </select>
                </div>
                <div role="alert">{failed && <p className="notice notice-error status-notice">{ti.statusFailed}</p>}</div>
                {status === 'for_sale' && o.listed_at && <p className="note">{fill(t.listedSince, { date: day(o.listed_at) })}</p>}
                {status === 'sold' && o.sold_at && (
                  <p className="note">
                    {fill(t.soldOn, { date: day(o.sold_at) })}
                    {o.sold_price !== null ? ` ${fill(t.soldFor, { price: money(o.sold_price) })}` : ''}
                  </p>
                )}
              </div>

              {(salePrice !== null || o.user_value !== null || o.market_value !== null) && (
                <div className="block">
                  <h2>{t.value}</h2>
                  <dl className="values">
                    {salePrice !== null && <><dt>{t.salePrice}</dt><dd className="strong">{money(salePrice)}</dd></>}
                    {o.user_value !== null && <><dt>{t.ownValue}</dt><dd>{money(o.user_value * qty)}</dd></>}
                    {o.market_value !== null && <><dt>{t.estimate}</dt><dd>{money(o.market_value * qty)}</dd></>}
                  </dl>
                  {o.range && (
                    <p className="note">{fill(t.estimateRange, { min: money(o.range.min * qty), max: money(o.range.max * qty) })}</p>
                  )}
                </div>
              )}

              {/* La plateforme conseillée passe avant les enchères et les autres canaux. */}
              {bridge && !gone && (
                <section className="block" aria-labelledby="platforms-title">
                  <h2 id="platforms-title">{share.object.seller.platformsTitle}</h2>
                  <BridgeBoard rows={[bridge]} variant="piece" />
                </section>
              )}

              <ListingLinks objectId={o.id} initial={links} gone={gone} />

              {(showLeboncoin || (canAuction && !gone)) && (
                <section className="block sell" aria-labelledby="sell-title">
                  <h2 id="sell-title">{t.sellTitle}</h2>
              {showLeboncoin && (
                <PartnerButton partner="leboncoin" emphasis internal href={`/mes-collections/annonces?ids=${encodeURIComponent(o.id)}&from=${encodeURIComponent(`/mes-collections/objets/${o.id}`)}`}>
                  {t.sellShort}
                </PartnerButton>
              )}

              {canAuction && !gone && (
                <Link
                  href={`/ventes/nouvelle?ids=${encodeURIComponent(o.id)}&from=${encodeURIComponent(`/mes-collections/objets/${o.id}`)}`}
                  legacyBehavior passHref
                >
                  <a className="ghost-btn block">{ti.auction.action}</a>
                </Link>
              )}
                </section>
              )}

              {!gone && <AddToShare objectId={o.id} shares={shares} />}

              {channels && !gone && (
                <SellElsewhere
                  objectId={o.id} title={o.title} description={o.description} photoCount={o.photos.length}
                  suggestedPrice={salePrice ?? o.user_value ?? o.market_value} condition={channels.condition} state={channels.state}
                  saleToken={channels.saleToken} origin={channels.origin}
                />
              )}

              {o.description && (
                <div className="block">
                  <h2>{t.description}</h2>
                  <p className="text">{o.description}</p>
                </div>
              )}

              {(attributes.length > 0 || o.location_note) && (
                <div className="block">
                  <h2>{t.details}</h2>
                  <dl className="values">
                    {attributes.map(([k, v]) => <div key={k} className="pair"><dt>{attrLabel(k)}</dt><dd>{String(v)}</dd></div>)}
                    {o.location_note && <div className="pair"><dt>{t.location}</dt><dd>{o.location_note}</dd></div>}
                  </dl>
                </div>
              )}

              <p className="foot">{t.editInApp}</p>
            </div>
          </div>
        </main>
        <FooterTiroirWeb />
      </div>

      <style jsx>{`
        * { box-sizing: border-box; }
        .root { min-height: 100vh; background: var(--beige-2); font-family: var(--font-body); color: var(--ink); display: flex; flex-direction: column; }
        .main { flex: 1; width: 100%; max-width: 1120px; margin: 0 auto; padding: 32px 16px 64px; }
        .back-link { display: inline-block; font-size: 14px; color: var(--muted); text-decoration: none; font-weight: 600; margin-bottom: 20px; }
        .layout { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 32px; align-items: start; }
        .photo { aspect-ratio: 1; background: var(--white); border: 1px solid var(--border-light); border-radius: var(--radius); overflow: hidden; display: flex; align-items: center; justify-content: center; }
        .photo a { display: block; width: 100%; height: 100%; }
        .photo img { width: 100%; height: 100%; object-fit: contain; display: block; }
        .no-photo { color: var(--text-tertiary); font-size: 14px; }
        .thumbs { display: flex; gap: 8px; margin-top: 10px; overflow-x: auto; padding-bottom: 4px; }
        .photo-tools { margin-top: 10px; }
        .thumbs button { flex: none; width: 68px; height: 68px; padding: 0; border: 2px solid transparent; border-radius: 10px; overflow: hidden; background: var(--beige); cursor: pointer; }
        .thumbs button.on { border-color: var(--orange); }
        .thumbs img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .title { font-size: var(--text-xxl); font-weight: 800; letter-spacing: -0.5px; line-height: 1.2; margin: 0 0 6px; overflow-wrap: anywhere; }
        .sub { margin: 0 0 20px; font-size: 13px; color: var(--muted); }
        .block { background: var(--white); border: 1px solid var(--border-light); border-radius: var(--radius); padding: 16px 18px; margin-bottom: 14px; }
        h2, label { display: block; font-size: 13px; font-weight: 700; margin: 0 0 10px; }
        .status-row { display: flex; align-items: center; gap: 10px; }
        .dot { width: 10px; height: 10px; border-radius: 999px; flex-shrink: 0; }
        select { flex: 1; min-height: 44px; padding: 0 12px; border-radius: 10px; border: 1.5px solid var(--border); background: var(--white); color: var(--ink); font: inherit; font-size: 15px; }
        .note { margin: 10px 0 0; font-size: 13px; color: var(--muted); line-height: 1.45; }
        .status-notice { margin: 10px 0 0; }
        .sell { display: grid; gap: 10px; }
        .sell h2 { margin: 0; }
        .sell :global(.partner-btn) { width: 100%; }
        .values { margin: 0; display: grid; grid-template-columns: auto 1fr; gap: 8px 16px; font-size: 14px; }
        .pair { display: contents; }
        dt { color: var(--muted); }
        dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
        dd.strong { font-weight: 700; font-size: 16px; }
        .text { margin: 0; font-size: 15px; line-height: 1.55; white-space: pre-wrap; }
        .foot { margin: 6px 0 0; font-size: 13px; color: var(--muted); }
        select:focus-visible, button:focus-visible, a:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
        @media (max-width: 760px) {
          .layout { grid-template-columns: minmax(0, 1fr); gap: 20px; }
          .title { font-size: 24px; }
        }
      `}</style>
    </>
  )
}
