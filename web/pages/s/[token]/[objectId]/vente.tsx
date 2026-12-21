// pages/s/[token]/[objectId]/vente.tsx — fiche de vente (V4,
// v4/docs/vente.md) : un objet déjà partagé, présenté pour la vente — le
// produit, son propriétaire, son histoire, son état, un prix « à débattre »
// et « Faire une offre ». L'offre part dans la messagerie privée du
// vendeur (pages/api/offers, lib/offerServer.ts), avec ou sans compte ;
// tant que la base n'a pas les tables des offres, la page reste un aperçu.
// Paiement et remise en main propre, entre les deux personnes.
//
// Mêmes règles que la fiche du partage : lien valide, mot de passe si le
// partage en a un, objet inclus dans le partage, et ce que le partage masque
// n'est pas chargé. Jamais le prix d'achat (lib/saleSheet.ts).
import { sellerIsPro } from '../../../../lib/proSalesServer'
import ProSaleNotice from '../../../../components/sales/ProSaleNotice'
import PayBox from '../../../../components/sales/PayBox'
import CharityTips from '../../../../components/sales/CharityTips'
import { CHARITY } from '../../../../lib/charity'
import ShippingSetting from '../../../../components/sales/ShippingSetting'
import type { ShippingRates } from '../../../../lib/market/shippingZones'
import { payBoxData, salesPayments, sellerPayable, shippingOf, type PayBoxData } from '../../../../lib/market/sales'
import type { GetServerSidePropsContext } from 'next'
import Head from 'next/head'
import Link from 'next/link'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createClient } from '@supabase/supabase-js'
import { serverSupabase } from '../../../../lib/supabase'
import { PSEUDO_MAX } from '../../../../lib/messaging'
import { OFFER_NOTE_MAX, promisedAtAuction } from '../../../../lib/offerServer'
import { offersReady, pseudoOf, reservationOf } from '../../../../lib/messagingServer'
import HeaderTiroirWeb from '../../../../components/layout/HeaderTiroirWeb'
import FooterTiroirWeb from '../../../../components/layout/FooterTiroirWeb'
import { hasSignedCookie } from '../../../../lib/shareCookieSignature'
import { auctionsEnabled } from '../../../../lib/auction'
import { firstNameOf } from '../../../../lib/suggestions'
import { buildSaleSheet, parseOffer, type SaleInput, type SaleSheet } from '../../../../lib/saleSheet'
import { asLocale, localePrefix, type Locale } from '../../../../lib/localeRouting'
import { COPIES, fill, intlLocale, useCopy } from '../../../../locales'
import { oneLineDescription, saleImagePath, siteOrigin, type LinkPreview } from '../../../../lib/linkPreview'
import PreviewTags from '../../../../components/share/PreviewTags'
import PhotoZoomViewer from '../../../../components/share/PhotoZoomViewer'
import ShareOut from '../../../../components/share/ShareOut'
import PhotoEditor from '../../../../components/photos/PhotoEditor'
import TorixAdvice from '../../../../components/sales/TorixAdvice'
import { loadAdvice, type AdviceView } from '../../../../lib/saleAdviceServer'
import { hasPhotoZoom, zoomPaths, zoomUrls } from '../../../../lib/photoZoom'
import SellerPanel, { type SellerPanelData } from '../../../../components/share/SellerPanel'
import SaleEditField from '../../../../components/sales/SaleEditField'
import { visitCountry } from '../../../../lib/bridgeAdvice'
import { sellerPanelFor } from '../../../../lib/sellerPanelServer'
import { shareAuctionBadges } from '../../../../lib/auctionServer'
import { canPrepareListing } from '../../../../lib/listing'
import { CONDITION_KEY, editableFields, type SaleEditField as EditField } from '../../../../lib/saleEdit'
import type { ShareAuctionBadge } from '../../../../lib/shareAuctions'

type Props = {
  token: string
  objectId: string
  title: string | null
  description: string | null
  images: string[]
  /** Présent si le propriétaire est abonné : c'est ce qui ouvre le zoom. */
  zoomImages?: string[] | null
  owner: string
  sheet: SaleSheet | null
  /**
   * Faits de « Son histoire », bruts : sheet.story est rédigé en français
   * côté serveur, le texte se compose donc au rendu, dans la langue du site.
   */
  facts?: { since: string | null; bought: string | null; lot: number | null }
  error?: 'not_found' | 'expired' | 'gated'
  /** Balises d'aperçu (Facebook, messageries) : adresse de la page et de l'image, description. */
  preview?: LinkPreview
  /** La base a les tables des offres : « Faire une offre » envoie vraiment. Sinon, aperçu. */
  offersLive?: boolean
  viewer?: 'owner' | 'member' | 'guest'
  /** Compte connecté sans pseudo : il en choisit un avec sa première offre. */
  needsPseudo?: boolean
  /** Une offre a été acceptée : réservé, plus d'offre nouvelle. */
  reserved?: boolean
  /** Le propriétaire peut mettre l'objet aux enchères depuis la fiche. */
  canAuction?: boolean
  /** « Acheter maintenant » au prix affiché, payé en ligne (vendeur au compte Stripe actif). */
  buyBox?: PayBoxData | null
  /** Propriétaire qui reçoit les paiements en ligne : son port par zone pour l'envoi postal. */
  ownerShipping?: ShippingRates | null
  advice?: AdviceView | null
  listingPrice?: string | null
  /** Le vendeur sur sa propre pièce : bloc « mode vendeur » et champs modifiables en direct. */
  seller?: SellerView | null
  /** Vendeur professionnel : vente sur facture, entre professionnels (lib/proSales.ts). */
  proSale?: boolean
}

type SellerView = {
  panel: SellerPanelData
  listingHref: string | null
  /** Champs modifiables maintenant (lib/saleEdit.ts), parmi ceux que le partage montre. */
  editable: EditField[]
  /** Raison du verrou sur le prix et l'état, s'il y en a un. */
  lock: 'auction' | 'reserved' | null
  /** Valeurs brutes de départ des saisies (le prix du vendeur, pas l'estimation). */
  raw: { title: string; description: string; price: string; condition: string }
}

type Sent =
  | { kind: 'preview'; amount: number }
  | { kind: 'sent'; amount: number; threadId: string | null; notified: boolean }
  | { kind: 'pending'; amount: number }
  | { kind: 'bid'; amount: number; auction: string }
  | { kind: 'auction'; auction: string }

type Fields = { values: boolean; attributes: boolean; description: boolean }

function formatMoney(locale: Locale, n: number, currency: string) {
  return n.toLocaleString(intlLocale(locale), { style: 'currency', currency, maximumFractionDigits: n % 1 ? 2 : 0 })
}

/** Mois et année, comme dans lib/saleSheet.ts, au format de la langue. */
function monthYear(locale: Locale, iso: string | null | undefined): string | null {
  if (!iso) return null
  const d = new Date(iso)
  if (isNaN(d.getTime())) return null
  return d.toLocaleDateString(intlLocale(locale), { month: 'long', year: 'numeric' })
}

const empty = (token: string, objectId: string, error: Props['error'], preview?: Props['preview']): { props: Props } => ({
  props: { token, objectId, title: null, description: null, images: [], owner: '', sheet: null, error, ...(preview ? { preview } : {}) },
})

export async function getServerSideProps(ctx: GetServerSidePropsContext) {
  ctx.res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  const token = String(ctx.params?.token ?? '').trim()
  const objectId = String(ctx.params?.objectId ?? '').trim()
  const locale = asLocale(ctx.locale)
  // L'adresse telle qu'elle a été collée : c'est elle que Facebook affiche.
  const origin = siteOrigin(ctx.req.headers.host)
  const pageUrl = `${origin}${localePrefix(locale)}/s/${encodeURIComponent(token)}/${encodeURIComponent(objectId)}/vente`
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  })

  const { data: link } = await admin
    .from('share_links')
    .select('user_id, object_ids, options, expires_at, is_archived')
    .eq('token', token)
    .single()
  if (!link) return empty(token, objectId, 'not_found')
  if (link.is_archived || (link.expires_at && new Date(link.expires_at) < new Date())) return empty(token, objectId, 'expired')
  // Protégé : l'aperçu ne montre ni photo ni prix.
  if (link.options?.password_protected && !hasSignedCookie(token, ctx.req, link.options?.password_hash)) {
    return empty(token, objectId, 'gated', { url: pageUrl, image: null, description: null })
  }
  const ids: string[] = Array.isArray(link.object_ids) ? link.object_ids : []
  if (!ids.includes(objectId)) return empty(token, objectId, 'not_found')

  const fields: Fields = { values: true, attributes: true, description: true, ...(link.options?.fields ?? {}) }
  const columns = [
    'id', 'title', 'status', 'quantity', 'created_at', 'purchase_date', 'listing_platform',
    ...(fields.description ? ['description'] : []),
    ...(fields.attributes ? ['attributes'] : []),
    ...(fields.values ? ['sale_price', 'sale_price_lot', 'user_value', 'market_value', 'value_currency', 'value_sources'] : []),
  ].join(', ')

  const [{ data: row }, { data: profile }, { data: imgRows }] = await Promise.all([
    admin.from('objects').select(columns).eq('id', objectId).single(),
    admin.from('profiles').select('display_name, plan, pro_expires_at').eq('id', link.user_id).single(),
    admin.from('object_images').select('storage_path, zoom_path').eq('object_id', objectId).order('position'),
  ])
  if (!row) return empty(token, objectId, 'not_found')

  const o = {
    description: null, attributes: null, sale_price: null, sale_price_lot: null,
    user_value: null, market_value: null, value_currency: null, value_sources: null,
    ...(row as unknown as Record<string, unknown>),
  } as unknown as SaleInput

  const canZoom = hasPhotoZoom(profile?.plan, profile?.pro_expires_at)
  let images: string[] = []
  let zoomImages: string[] | null = null
  if (imgRows?.length) {
    const paths = imgRows.map(r => r.storage_path)
    const { data: signed } = await admin.storage.from('object-images')
      .createSignedUrls(canZoom ? [...paths, ...zoomPaths(imgRows)] : paths, 3600)
    images = zoomUrls(imgRows.map(r => ({ storage_path: r.storage_path })), signed ?? [])
    if (canZoom) zoomImages = zoomUrls(imgRows, signed ?? [])
  }

  const owner = firstNameOf(profile?.display_name)
  const sheet = buildSaleSheet(o, owner)
  // Prix indicatif et état, jamais le prix d'achat (lib/saleSheet.ts). Un partage qui masque les prix n'en montre pas.
  const tm = COPIES[locale].share.meta
  const price = sheet.askingPrice ? formatMoney(locale, sheet.askingPrice, sheet.currency) : COPIES[locale].share.sale.priceToDiscuss
  const condition = sheet.condition[0]?.value
  // Vendeur professionnel (fiche de facturation) : vente sur facture, entre professionnels (lib/proSales.ts).
  const proSale = await sellerIsPro(admin, link.user_id)
  const preview: Props['preview'] = {
    url: pageUrl,
    // Partage protégé : pas de photo (déjà écarté plus haut). Sans photo : l'image neutre de la route.
    image: `${origin}${saleImagePath(token, objectId)}`,
    description: oneLineDescription(fill(proSale ? (condition ? tm.ogSalePro : tm.ogSaleNoConditionPro) : (condition ? tm.ogSale : tm.ogSaleNoCondition), { price, condition: condition ?? '', owner })),
  }
  let userId: string | null = null
  try {
    const { data } = await serverSupabase(ctx).auth.getUser()
    userId = data.user?.id ?? null
  } catch {
    userId = null
  }
  const [offersLive, pseudo] = await Promise.all([
    offersReady(admin),
    userId && userId !== link.user_id ? pseudoOf(admin, userId) : Promise.resolve(null),
  ])
  const reserved = offersLive
    ? (await reservationOf(admin, objectId)) !== null || (await promisedAtAuction(admin, link.user_id, objectId))
    : false
  const viewer: Props['viewer'] = !userId ? 'guest' : userId === link.user_id ? 'owner' : 'member'
  const pay = salesPayments()
  const [buyBox, ownerShipping, advice] = await Promise.all([
    viewer !== 'owner' && !reserved ? payBoxData(admin, { source: 'fixed', shareToken: token, objectId }, userId) : Promise.resolve(null),
    viewer === 'owner' && pay && (await sellerPayable(admin, pay.env, link.user_id))
      ? shippingOf(admin, objectId) : Promise.resolve(null),
    loadAdvice(admin, objectId, viewer === 'owner').catch(() => null),
  ])
  // Le vendeur : son bloc et ce qu'il peut modifier sur place, sans brouillon (lib/saleEdit.ts).
  let seller: SellerView | null = null
  if (viewer === 'owner') {
    const badge: ShareAuctionBadge | undefined = auctionsEnabled()
      ? (await shareAuctionBadges(admin, link.user_id, [objectId]).catch(() => ({})) as Record<string, ShareAuctionBadge>)[objectId]
      : undefined
    const status = (o.status ?? null) as string | null
    const shown: EditField[] = ['title', ...(fields.description ? ['description' as const] : []), ...(fields.values ? ['price' as const] : []), ...(fields.attributes ? ['condition' as const] : [])]
    const allowed = editableFields({ status, inAuction: Boolean(badge), reserved })
    const qty = o.quantity && o.quantity > 1 ? o.quantity : 1
    const own = o.sale_price_lot ?? (o.sale_price ? o.sale_price * qty : null)
    const conditionKey = Object.keys(o.attributes ?? {}).find(k => CONDITION_KEY.test(k))
    seller = {
      panel: await sellerPanelFor(admin, link.user_id, { id: objectId, status, listing_platform: (row as { listing_platform?: string | null }).listing_platform ?? null }, badge, visitCountry(ctx.req)),
      listingHref: canPrepareListing(profile?.plan, profile?.pro_expires_at) ? `/s/${token}/annonces?ids=${encodeURIComponent(objectId)}` : null,
      editable: shown.filter(f => allowed.includes(f)),
      lock: badge ? 'auction' : reserved ? 'reserved' : null,
      raw: {
        title: o.title ?? '',
        description: o.description ?? '',
        price: own ? String(own) : '',
        condition: conditionKey ? String((o.attributes ?? {})[conditionKey] ?? '') : '',
      },
    }
  }

  return {
    props: {
      seller, proSale,
      token, objectId, images, zoomImages, owner, offersLive, viewer, reserved, buyBox, ownerShipping, advice, listingPrice: price,
      canAuction: viewer === 'owner' && auctionsEnabled(),
      needsPseudo: viewer === 'member' && !pseudo,
      title: o.title, description: o.description,
      sheet,
      preview,
      facts: {
        since: o.created_at ?? null,
        bought: o.purchase_date ?? null,
        lot: o.quantity && o.quantity > 1 ? o.quantity : null,
      },
    },
  }
}

export default function SalePage({
  token, objectId, title, description, images, zoomImages, owner, sheet, facts, error, preview, offersLive = false, viewer = 'guest', needsPseudo = false,
  reserved = false, canAuction = false, buyBox = null, ownerShipping = null, advice = null, listingPrice = null, seller = null, proSale = false,
}: Props) {
  const { t: { share: t, inventory: { auction: { action: tAuction } } }, locale } = useCopy()
  const ts = t.sale
  const money = (n: number, currency: string) => formatMoney(locale, n, currency)
  const [active, setActive] = useState(0)
  const [viewerOpen, setViewerOpen] = useState(false)
  const [offerOpen, setOfferOpen] = useState(false)
  const [amount, setAmount] = useState(sheet?.suggestedOffer ? String(sheet.suggestedOffer) : '')
  const [message, setMessage] = useState('')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [website, setWebsite] = useState('')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [sent, setSent] = useState<Sent | null>(null)
  // Feuille d'offre : focus dedans à l'ouverture, Échap pour fermer, focus
  // rendu au bouton ensuite. La saisie reste si on referme.
  const sheetRef = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (!offerOpen) return
    opener.current = document.activeElement as HTMLElement | null
    sheetRef.current?.querySelector<HTMLElement>('input:not([tabindex="-1"]), textarea, button')?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOfferOpen(false) }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); opener.current?.focus() }
  }, [offerOpen])
  const offer = parseOffer(amount)
  const isGuest = viewer === 'guest'
  const askPseudo = isGuest || needsPseudo
  const tc = useCopy().t.messages.contact
  // Le vendeur voit sa fiche modifiable ; « Vue acheteur » la montre comme un acheteur.
  const [mode, setMode] = useState<'seller' | 'buyer'>('seller')
  // Palier de don choisi (lib/charity.ts) ; le serveur l'ignore tant que le don n'est pas ouvert.
  const [donation, setDonation] = useState(0)

  if (error || !sheet || !title) {
    const text = error === 'gated'
      ? ts.errorGated
      : error === 'expired' ? ts.errorExpired : ts.errorNotFound
    return (
      <>
        <Head>
          <title>{t.meta.sale}</title>
          <meta name="robots" content="noindex,nofollow" />
          <PreviewTags title={error === 'gated' ? t.meta.protected : t.meta.sale} preview={preview} imageAlt="" />
        </Head>
        <HeaderTiroirWeb />
        <main className="wrap"><p className="muted">{text}</p>
          <Link href={`/s/${token}`} legacyBehavior passHref><a className="link">← {t.common.backToShare}</a></Link>
        </main>
        <FooterTiroirWeb />
        <style jsx>{`${styles}`}</style>
      </>
    )
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!offer || busy) return
    if (!offersLive) {
      setSent({ kind: 'preview', amount: offer })
      return
    }
    setBusy(true)
    setFailure(null)
    try {
      const res = await fetch('/api/offers', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token, objectId, amount: String(offer), body: message, website, locale,
          ...(isGuest ? { name, email } : needsPseudo ? { pseudo: name } : {}),
        }),
      })
      const data = await res.json().catch(() => ({})) as Record<string, unknown>
      const auction = typeof data.auction === 'string' ? data.auction : null
      if (res.ok && data.bid && auction) setSent({ kind: 'bid', amount: offer, auction })
      else if (res.ok && data.pending) setSent({ kind: 'pending', amount: offer })
      else if (res.ok) {
        setSent({ kind: 'sent', amount: offer, threadId: typeof data.threadId === 'string' ? data.threadId : null, notified: data.notified !== false })
      } else if (data.error === 'IN_AUCTION' && auction) setSent({ kind: 'auction', auction })
      else setFailure((ts.errors as Record<string, string>)[String(data.error ?? '')] ?? ts.errors.generic)
    } catch {
      setFailure(ts.errors.generic)
    }
    setBusy(false)
  }

  const canSubmit = !!offer && !busy && (!askPseudo || !!name.trim()) && (!isGuest || !!email.trim())

  const price = sheet.askingPrice
  const te = ts.edit
  const sellerView = viewer === 'owner' && !!seller && mode === 'seller'
  // Les outils du vendeur (photos, partage, « Où sont tes acheteurs ? », messages, port)
  // n'apparaissent qu'en vue vendeur : la vue acheteur montre la fiche comme un acheteur.
  const ownerTools = viewer === 'owner' && mode === 'seller'
  const asBuyer = viewer !== 'owner' || mode === 'buyer'
  const lockText = seller?.lock === 'auction' ? te.lockedAuction : seller?.lock === 'reserved' ? te.lockedReserved : null
  /** En vue vendeur, un champ devient modifiable sur place ; sinon, il s'affiche tel quel. */
  const editable = (field: EditField, label: string, node: ReactNode, multiline = false) => {
    if (!sellerView || !seller) return node
    const canEdit = seller.editable.includes(field)
    const locked = !canEdit && (field === 'price' || field === 'condition') ? lockText : null
    if (!canEdit && !locked) return node
    return (
      <SaleEditField objectId={objectId} field={field} label={label} initial={seller.raw[field]} lockedReason={locked} multiline={multiline}>
        {node}
      </SaleEditField>
    )
  }
  // Son histoire : mêmes faits que sheet.story, rédigés dans la langue du site.
  const since = monthYear(locale, facts?.since)
  const bought = monthYear(locale, facts?.bought)
  const story = facts
    ? [
        since && fill(ts.storySince, { owner, date: since }),
        bought && fill(ts.storyBought, { date: bought }),
        facts.lot && fill(ts.storyLot, { n: facts.lot }),
      ].filter((s): s is string => Boolean(s))
    : sheet.story
  return (
    <>
      <Head>
        <title>{fill(t.meta.saleItem, { title })}</title>
        <meta name="robots" content="noindex,nofollow" />
        <PreviewTags
          title={price ? `${title} — ${money(price, sheet.currency)}` : title}
          preview={preview}
          imageAlt={fill(t.meta.ogImageAlt, { title })}
        />
      </Head>
      <HeaderTiroirWeb />

      <main className="wrap">
        {!offersLive && <p className="proto">{ts.prototype}</p>}

        <Link href={`/s/${token}/${objectId}`} legacyBehavior passHref>
          <a className="link">{ts.backToSheet}</a>
        </Link>

        {viewer === 'owner' && seller && (
          <div className="mode" role="group" aria-label={te.modeLabel}>
            <button type="button" aria-pressed={mode === 'seller'} className={mode === 'seller' ? 'on' : ''} onClick={() => setMode('seller')}>{te.sellerView}</button>
            <button type="button" aria-pressed={mode === 'buyer'} className={mode === 'buyer' ? 'on' : ''} onClick={() => setMode('buyer')}>{te.buyerView}</button>
          </div>
        )}
        {sellerView && seller && (
          <SellerPanel token={token} objectId={objectId} data={seller.panel} listingHref={seller.listingHref} context="sale" />
        )}
        {viewer === 'owner' && seller && mode === 'buyer' && <p className="buyer-note">{te.buyerNote}</p>}

        <div className="layout">
        <section className="gallery">
          {images.length ? (
            <>
              {zoomImages ? (
                <button type="button" className="main-open" aria-label={t.object.viewer.open} onClick={() => setViewerOpen(true)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className="main-img" src={images[active]} alt={title} />
                </button>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="main-img" src={images[active]} alt={title} />
              )}
              {viewerOpen && zoomImages && (
                <PhotoZoomViewer
                  images={zoomImages}
                  alt={title}
                  startIndex={active}
                  onClose={i => { setActive(i); setViewerOpen(false) }}
                />
              )}
              {images.length > 1 && (
                <div className="thumbs">
                  {images.map((src, i) => (
                    <button key={src} type="button" className={`thumb${i === active ? ' on' : ''}`} onClick={() => setActive(i)} aria-label={fill(ts.photo, { n: i + 1 })}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={src} alt="" />
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="no-img">{ts.noPhoto}</div>
          )}
          {ownerTools && <div className="photo-tools"><PhotoEditor objectId={objectId} /></div>}
        </section>

        <div className="info">
        {editable('title', te.titleLabel, <h1 className="title">{title}</h1>)}

        <section className="price-card">
          {sheet.sold ? (
            <p className="sold">{ts.sold}</p>
          ) : (
            <>
              {editable('price', te.priceLabel, (
                <div className="price-row">
                  <span className="price">{price ? money(price, sheet.currency) : ts.priceToDiscuss}</span>
                  <span className="chip">{reserved ? ts.reserved : ts.negotiable}</span>
                </div>
              ))}
              {reserved && <p className="small reserved">{fill(ts.reservedText, { owner })}</p>}
              <p className="muted small">
                {sheet.priceOrigin === 'vendeur' && fill(ts.originSeller, { owner })}
                {sheet.priceOrigin === 'estimation' && ts.originEstimate}
                {sheet.priceOrigin === null && fill(ts.originNone, { owner })}
              </p>
              {sheet.range && (
                <p className="muted small">{fill(ts.range, { min: money(sheet.range.min, sheet.currency), max: money(sheet.range.max, sheet.currency) })}</p>
              )}
              {/* Don à une association : aperçu réservé au vendeur tant que l'accord n'est pas signé (lib/charity.ts). */}
              {!sheet.sold && price && (viewer === 'owner' || CHARITY.liveForBuyers) && (
                <CharityTips price={price} currency={sheet.currency} money={money} onChange={setDonation} preview={!CHARITY.liveForBuyers} />
              )}
              {buyBox && !reserved && (
                <PayBox data={buyBox} buyNow donationPercent={donation} loginHref={viewer === 'guest' ? `/login?next=${encodeURIComponent(`/s/${token}/${objectId}/vente`)}` : null} />
              )}
            </>
          )}
        </section>

        {proSale && <ProSaleNotice />}

        <section className="owner">
          <span className="avatar" aria-hidden>{owner.charAt(0).toUpperCase()}</span>
          <div>
            <p className="owner-name">{fill(ts.offeredBy, { owner })}</p>
            <p className="muted small">{proSale ? ts.memberPro : ts.member}</p>
          </div>
        </section>

        {(description || story.length > 0 || (sellerView && seller?.editable.includes('description'))) && (
          <section className="block">
            <h2>{ts.storyTitle}</h2>
            {editable('description', te.descriptionLabel, description ? <p className="text">{description}</p> : <p className="muted small">{te.descriptionEmpty}</p>, true)}
            {story.length > 0 && (
              <div className="facts">{story.map(s => <p key={s}>{s}</p>)}</div>
            )}
          </section>
        )}

        <section className="block">
          <h2>{ts.conditionTitle}</h2>
          {editable('condition', te.conditionLabel, sheet.condition.length ? (
            <dl className="dl">
              {sheet.condition.map(c => (<div key={c.label}><dt>{c.label}</dt><dd>{c.value}</dd></div>))}
            </dl>
          ) : (
            <p className="muted small">{fill(ts.conditionEmpty, { owner })}</p>
          ))}
        </section>

        {sheet.details.length > 0 && (
          <section className="block">
            <h2>{ts.detailsTitle}</h2>
            <dl className="dl">
              {sheet.details.map(c => (<div key={c.label}><dt>{c.label}</dt><dd>{c.value}</dd></div>))}
            </dl>
          </section>
        )}

        {!sheet.sold && ownerTools && (
          <section className="block">
            <ShareOut url={preview?.url ?? `/s/${token}/${objectId}/vente`} title={title ?? owner} />
          </section>
        )}
        {!sheet.sold && (ownerTools || (viewer !== 'owner' && advice)) && (
          <TorixAdvice
            objectId={objectId} role={viewer === 'owner' ? 'seller' : 'buyer'} initial={advice}
            title={title ?? ''} price={listingPrice} url={preview?.url ?? `/s/${token}/${objectId}/vente`}
          />
        )}

        {asBuyer && <section className="block">
          <h2>{ts.howTitle}</h2>
          <div className="steps">
            <p><span className="n">1</span>{fill(ts.step1, { owner })}</p>
            <p><span className="n">2</span>{fill(ts.step2, { owner })}</p>
            <p><span className="n">3</span>{ts.step3}</p>
          </div>
          <p className="muted small">{ts.handInPerson}</p>
        </section>}
          {!sheet.sold && ownerTools && offersLive && (
            <div className="owner-bar">
              <p className="muted small">{ts.ownObject}</p>
              <Link href="/messages" legacyBehavior passHref><a className="link strong">{ts.openMessages}</a></Link>
              {canAuction && (
                <Link
                  href={`/ventes/nouvelle?ids=${encodeURIComponent(objectId)}&from=${encodeURIComponent(`/s/${token}/${objectId}/vente`)}`}
                  legacyBehavior passHref
                >
                  <a className="link strong">{tAuction}</a>
                </Link>
              )}
              {ownerShipping && <ShippingSetting objectId={objectId} rates={ownerShipping} />}
            </div>
          )}
        </div>
        </div>
      </main>
      <FooterTiroirWeb />

      {!sheet.sold && !reserved && (viewer !== 'owner' || !offersLive) && (
        <div className="bar">
          {/* Un seul bouton plein par écran : « Acheter » quand il existe, l'offre passe en secondaire. */}
          <button type="button" className={`${buyBox && !reserved ? 'ghost-btn' : 'primary-btn'} block bar-btn`} onClick={() => { setSent(null); setFailure(null); setOfferOpen(true) }}>{ts.makeOffer}</button>
        </div>
      )}

      {offerOpen && (
        <div className="backdrop" onClick={() => setOfferOpen(false)}>
          <div className="sheet" ref={sheetRef} role="dialog" aria-modal="true" aria-labelledby="offer-title" onClick={e => e.stopPropagation()}>
            {sent !== null ? (
              <div role="status" aria-live="polite">
                {sent.kind === 'preview' && (
                  <>
                    <h2 id="offer-title">{fill(ts.offerReady, { amount: money(sent.amount, sheet.currency) })}</h2>
                    <p className="text">{fill(message.trim() ? ts.sentTextWithMessage : ts.sentText, { owner })}</p>
                  </>
                )}
                {sent.kind === 'sent' && (
                  <>
                    <h2 id="offer-title">{fill(ts.offerSentTitle, { amount: money(sent.amount, sheet.currency), owner })}</h2>
                    <p className="text">{fill(ts.offerSentText, { owner })}</p>
                    {!sent.notified && <p className="muted small">{fill(ts.offerSentNoEmail, { owner })}</p>}
                    {sent.threadId && <Link href={`/messages/${sent.threadId}`} legacyBehavior passHref><a className="link strong">{tc.openThread}</a></Link>}
                  </>
                )}
                {sent.kind === 'pending' && (
                  <>
                    <h2 id="offer-title">{fill(ts.offerReady, { amount: money(sent.amount, sheet.currency) })}</h2>
                    <p className="text">{fill(ts.offerCheckEmail, { owner })}</p>
                  </>
                )}
                {sent.kind === 'bid' && (
                  <>
                    <h2 id="offer-title">{fill(ts.bidPlaced, { amount: money(sent.amount, sheet.currency) })}</h2>
                    <Link href={`/ventes/${sent.auction}`} legacyBehavior passHref><a className="link strong">{ts.inAuctionLink}</a></Link>
                  </>
                )}
                {sent.kind === 'auction' && (
                  <>
                    <h2 id="offer-title">{ts.inAuction}</h2>
                    <Link href={`/ventes/${sent.auction}`} legacyBehavior passHref><a className="link strong">{ts.inAuctionLink}</a></Link>
                  </>
                )}
                <button type="button" className="primary-btn block sheet-btn" onClick={() => setOfferOpen(false)}>{t.common.close}</button>
              </div>
            ) : (
              <form onSubmit={submit} noValidate>
                <h2 id="offer-title">{fill(ts.offerTitle, { owner })}</h2>
                {price && <p className="muted small">{fill(ts.indicativePrice, { amount: money(price, sheet.currency) })}</p>}
                <label className="label" htmlFor="offer-amount">{ts.yourPrice}</label>
                <input id="offer-amount" className="input" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder={ts.amountPlaceholder} />
                {offersLive && askPseudo && (
                  <>
                    <label className="label" htmlFor="offer-name">{tc.name}</label>
                    <input
                      id="offer-name" className="input" type="text" autoComplete="nickname" autoCapitalize="none" spellCheck={false}
                      maxLength={PSEUDO_MAX} value={name} onChange={e => setName(e.target.value)} required aria-describedby="offer-name-hint"
                    />
                    <p className="muted small" id="offer-name-hint">{fill(isGuest ? tc.pseudoHint : tc.pseudoMember, { name: owner })}</p>
                  </>
                )}
                {offersLive && isGuest && (
                  <>
                    <label className="label" htmlFor="offer-email">{tc.email}</label>
                    <input
                      id="offer-email" className="input" type="email" autoComplete="email" inputMode="email" maxLength={254}
                      value={email} onChange={e => setEmail(e.target.value)} required aria-describedby="offer-email-hint"
                    />
                    <p className="muted small" id="offer-email-hint">{fill(tc.emailHint, { name: owner })}</p>
                    {/* Piège à robots : invisible et hors tabulation pour un humain. */}
                    <div className="trap" aria-hidden="true">
                      <label htmlFor="offer-website">Website</label>
                      <input id="offer-website" type="text" tabIndex={-1} autoComplete="off" value={website} onChange={e => setWebsite(e.target.value)} />
                    </div>
                  </>
                )}
                <label className="label" htmlFor="offer-msg">{ts.note}</label>
                <textarea id="offer-msg" className="input area" value={message} maxLength={OFFER_NOTE_MAX} onChange={e => setMessage(e.target.value)} placeholder={fill(ts.notePlaceholder, { owner })} />
                {offersLive && <p className="muted small">{fill(tc.private, { name: owner })}</p>}
                <div role="alert">{failure && <p className="notice notice-error sheet-notice">{failure}</p>}</div>
                {failure === ts.errors.PRO_REQUIRED && <ProSaleNotice kind="buyer" />}
                <button type="submit" className="primary-btn block sheet-btn" disabled={!canSubmit}>{busy ? tc.sending : fill(ts.propose, { amount: offer ? money(offer, sheet.currency) : '' })}</button>
                <button type="button" className="text-btn sheet-cancel" onClick={() => setOfferOpen(false)}>{t.common.cancel}</button>
              </form>
            )}
          </div>
        </div>
      )}

      <style jsx>{`${styles}`}</style>
    </>
  )
}

// Feuille passée en gabarit (`${styles}`) : styled-jsx lui donne sa propre
// portée. Passée telle quelle ({styles}), elle prenait la portée partagée
// « jsx-undefined » : deux composants s'écrasaient et la page perdait sa mise en page.
const styles = `
  /* Même conteneur que la fiche du partage : 1200 px, photos à gauche, fiche à droite. */
  .wrap { max-width: 1200px; width: 100%; box-sizing: border-box; margin: 0 auto; padding: 32px 24px 120px; font-family: var(--font-body); color: var(--ink); }
  .layout { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 32px; align-items: start; background: var(--white); border: 1px solid var(--border-light); border-radius: var(--radius); padding: 24px; }
  .layout .gallery { position: sticky; top: 24px; margin-bottom: 0; }
  .info { min-width: 0; }
  .info > .block:last-child { border-bottom: none; }
  @media (max-width: 800px) {
    .wrap { padding: 16px 16px 120px; }
    .layout { grid-template-columns: 1fr; gap: 20px; padding: 16px; }
    .layout .gallery { position: static; }
  }
  .mode { display: inline-flex; gap: 4px; padding: 4px; margin: 12px 0 14px; border-radius: 999px; background: var(--beige); }
  .mode button { border: none; background: transparent; padding: 6px 14px; border-radius: 999px; font: inherit; font-size: 13px; font-weight: 700; color: var(--muted); cursor: pointer; }
  .mode button.on { background: var(--white); color: var(--ink); box-shadow: 0 1px 3px rgba(0,0,0,0.08); }
  .mode button:focus-visible { outline: 2px solid var(--orange); outline-offset: 2px; }
  .buyer-note { margin: 0 0 14px; font-size: 13px; color: var(--muted); }
  .proto { background: var(--beige); color: var(--orange-700); font-size: 13px; font-weight: 600; padding: 8px 12px; border-radius: 10px; margin: 0 0 12px; }
  .link { display: inline-block; color: var(--muted); font-size: 14px; text-decoration: none; margin-bottom: 12px; }
  .muted { color: var(--muted); }
  .small { font-size: 13px; line-height: 1.5; margin: 6px 0 0; }
  .gallery { margin-bottom: 16px; }
  .main-open { display: block; width: 100%; padding: 0; border: 0; background: none; cursor: zoom-in; }
  .main-img { width: 100%; aspect-ratio: 1 / 1; object-fit: cover; border-radius: var(--radius); background: var(--surface-subtle); display: block; }
  .no-img { aspect-ratio: 4 / 3; border-radius: var(--radius); background: var(--surface-subtle); display: flex; align-items: center; justify-content: center; color: var(--text-tertiary); }
  .thumbs { display: flex; gap: 8px; margin-top: 8px; overflow-x: auto; }
  .photo-tools { margin-top: 10px; }
  .thumb { flex: none; width: 56px; height: 56px; padding: 0; border-radius: 10px; overflow: hidden; border: 2px solid transparent; background: none; cursor: pointer; }
  .thumb.on { border-color: var(--orange); }
  .thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .title { font-size: 26px; font-weight: 800; margin: 0 0 12px; line-height: 1.2; }
  .price-card { background: var(--beige-2); border: 1px solid var(--border-light); border-radius: var(--radius); padding: 16px; margin-bottom: 16px; }
  .price-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .price { font-size: 28px; font-weight: 800; }
  .chip { font-size: 12px; font-weight: 700; color: var(--orange-700); background: var(--white); border: 1px solid var(--border); border-radius: 999px; padding: 4px 10px; }
  .reserved { font-weight: 700; color: var(--orange-700); }
  .sold { margin: 0; font-weight: 700; color: var(--muted); }
  .owner { display: flex; align-items: center; gap: 12px; padding: 12px 0 16px; border-bottom: 1px solid var(--border-light); }
  .avatar { width: 44px; height: 44px; border-radius: 50%; background: var(--orange); color: var(--white); display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 18px; flex: none; }
  .owner-name { margin: 0; font-weight: 700; }
  .block { padding: 16px 0; border-bottom: 1px solid var(--border-light); }
  .block h2 { font-size: var(--text-md); margin: 0 0 8px; }
  .text { margin: 0 0 8px; line-height: 1.6; white-space: pre-line; }
  .facts p { margin: 4px 0 0; color: var(--muted); font-size: 14px; line-height: 1.5; }
  .steps p { display: flex; gap: 10px; align-items: flex-start; margin: 0 0 10px; line-height: 1.5; }
  .n { flex: none; width: 24px; height: 24px; border-radius: 50%; background: var(--beige); color: var(--orange-700); font-weight: 800; font-size: 13px; display: flex; align-items: center; justify-content: center; }
  .dl { margin: 0; display: grid; gap: 8px; }
  .dl div { display: flex; justify-content: space-between; gap: 12px; }
  .dl dt { color: var(--muted); }
  .dl dd { margin: 0; font-weight: 600; text-align: right; }
  .bar { position: fixed; left: 0; right: 0; bottom: 0; padding: 12px 16px calc(12px + env(safe-area-inset-bottom)); background: var(--white); border-top: 1px solid var(--border-light); display: flex; justify-content: center; }
  .bar-btn { max-width: 480px; }
  .sheet-cancel { display: flex; justify-content: center; width: 100%; margin-top: 8px; }
  .backdrop { position: fixed; inset: 0; z-index: 50; background: color-mix(in srgb, var(--ink) 45%, transparent); display: flex; align-items: flex-end; justify-content: center; }
  .sheet { width: 100%; max-width: 640px; background: var(--white); border-radius: 20px 20px 0 0; padding: 24px 16px calc(16px + env(safe-area-inset-bottom)); font-family: var(--font-body); color: var(--ink); }
  .sheet h2 { margin: 0 0 6px; font-size: 20px; }
  .label { display: block; font-size: 13px; font-weight: 600; margin: 14px 0 6px; }
  .input { width: 100%; box-sizing: border-box; padding: 12px; border-radius: 10px; border: 1px solid var(--border); font-size: 16px; font-family: inherit; }
  .area { min-height: 84px; resize: vertical; }
  .sheet-btn { margin-top: 16px; }
  .strong { font-weight: 700; color: var(--orange-700); margin: 8px 0 0; }
  /* Le vendeur : ses actions dans la colonne de la fiche, pas dans une barre collée en bas. */
  .owner-bar { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; padding: 16px 0 0; }
  .owner-bar p { margin: 0; }
  .trap { position: absolute; left: -9999px; width: 1px; height: 1px; overflow: hidden; }
  .sheet-notice { margin: 12px 0 0; }
  .sheet { max-height: 92vh; overflow-y: auto; }
`
