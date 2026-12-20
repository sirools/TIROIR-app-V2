// components/share/SellerPanel.tsx — la fiche d'une pièce vue par son
// vendeur : un bloc « mode vendeur », rangé comme le back-office. L'état de
// vente en une ligne (enchère, en vente, en ligne ailleurs, vendue), les
// « j'aime », les actions (fiche de vente, enchère, modifier, annonce
// Leboncoin) et les ponts vers les autres plateformes. Les acheteurs ne
// voient jamais ce bloc (pages/s/[token]/[objectId].tsx).
import Link from 'next/link'
import { fill, intlLocale, useCopy } from '../../locales'
import { BRIDGE_NAMES, bridgeOf } from '../../lib/bridges'
import type { BridgeRow } from '../../lib/bridgesServer'
import BridgeBoard from '../sales/BridgeBoard'

export type SellerAuction = { token: string; price: number; currency: string; bids: number; endsAt: string; sold?: boolean }

export type SellerPanelData = {
  status: string | null
  listingPlatform: string | null
  auction: SellerAuction | null
  likes: number
  bridge: BridgeRow | null
}

type Props = {
  token: string
  objectId: string
  data: SellerPanelData
  /** Lien « Préparer une annonce » (Leboncoin), paliers Pro et Business. */
  listingHref: string | null
  /** Où est posé le bloc : la fiche du partage, ou la fiche de vente (modifiable). */
  context?: 'sheet' | 'sale'
}

export default function SellerPanel({ token, objectId, data, listingHref, context = 'sheet' }: Props) {
  const { t: { share: { object: { seller: t }, listing: tl } }, locale } = useCopy()
  const money = (n: number, currency: string) =>
    n.toLocaleString(intlLocale(locale), { style: 'currency', currency, maximumFractionDigits: n % 1 ? 2 : 0 })
  const when = (iso: string) => new Date(iso).toLocaleString(intlLocale(locale), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

  const a = data.auction
  const elsewhere = bridgeOf({ status: data.status, listing_platform: data.listingPlatform })
  let state: string
  let tone: 'live' | 'done' | 'idle'
  if (data.status === 'sold' || data.status === 'given' || data.status === 'lost') {
    state = t.stateSold; tone = 'done'
  } else if (a?.sold) {
    state = fill(t.stateAwarded, { price: money(a.price, a.currency) }); tone = 'live'
  } else if (a) {
    const bids = a.bids === 0 ? t.noBid : fill(a.bids === 1 ? t.bidsOne : t.bidsOther, { n: a.bids })
    state = fill(t.stateAuction, { date: when(a.endsAt), price: money(a.price, a.currency), bids }); tone = 'live'
  } else if (elsewhere) {
    state = fill(t.stateElsewhere, { platform: BRIDGE_NAMES[elsewhere] }); tone = 'live'
  } else if (data.status === 'for_sale') {
    state = t.stateForSale; tone = 'live'
  } else {
    state = t.stateIdle; tone = 'idle'
  }

  return (
    <section className="seller" aria-labelledby="seller-title">
      <div className="head">
        <span className="badge" id="seller-title">{t.badge}</span>
        <span className={`state state-${tone}`}>{state}</span>
      </div>
      <p className="intro">
        {context === 'sale' ? t.introSale : t.intro}
        {data.likes > 0 && <> · <strong>{fill(data.likes === 1 ? t.likesOne : t.likesOther, { n: data.likes })}</strong></>}
      </p>

      <div className="actions">
        {context === 'sheet' ? (
          <Link href={`/s/${token}/${objectId}/vente`} legacyBehavior passHref>
            <a className="btn btn-primary">{t.viewSale}</a>
          </Link>
        ) : (
          <Link href={`/s/${token}/${objectId}`} legacyBehavior passHref>
            <a className="btn">{t.viewSheet}</a>
          </Link>
        )}
        {a && (
          <Link href={`/ventes/${a.token}`} legacyBehavior passHref>
            <a className="btn">{t.manageAuction}</a>
          </Link>
        )}
        <Link href={`/mes-collections/objets/${objectId}`} legacyBehavior passHref>
          <a className="btn">{t.edit}</a>
        </Link>
        {listingHref && (
          <Link href={listingHref} legacyBehavior passHref>
            <a className="btn">{tl.entryOne}</a>
          </Link>
        )}
        <Link href="/ventes" legacyBehavior passHref>
          <a className="btn btn-quiet">{t.allSales}</a>
        </Link>
      </div>

      {data.bridge && (
        <div className="bridges">
          <h2 className="sub">{t.platformsTitle}</h2>
          <BridgeBoard rows={[data.bridge]} variant="piece" />
        </div>
      )}

      <style jsx>{`
        .seller { background: var(--white); border: 1px solid var(--border-light); border-left: 4px solid var(--orange); border-radius: var(--radius); padding: 16px 18px; margin: 0 0 20px; }
        .head { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; }
        .badge { display: inline-flex; align-items: center; padding: 4px 10px; border-radius: 999px; background: var(--ink); color: var(--white); font-size: 12px; font-weight: 700; letter-spacing: 0.02em; text-transform: uppercase; }
        .state { font-size: 15px; font-weight: 700; }
        .state-live { color: var(--orange-700, var(--orange)); }
        .state-done { color: var(--muted); }
        .state-idle { color: var(--ink); }
        .intro { margin: 8px 0 14px; font-size: 13px; line-height: 1.5; color: var(--muted); }
        .intro strong { color: var(--ink); }
        .actions { display: flex; flex-wrap: wrap; gap: 8px; }
        .btn { display: inline-flex; align-items: center; padding: 8px 14px; border-radius: 10px; border: 1px solid var(--border-light); background: var(--white); color: var(--ink); font-size: 14px; font-weight: 600; text-decoration: none; }
        .btn:hover { border-color: var(--orange); }
        .btn:focus-visible { outline: 2px solid var(--orange); outline-offset: 2px; }
        .btn-primary { background: var(--orange); border-color: var(--orange); color: var(--white); }
        .btn-primary:hover { filter: brightness(0.95); }
        .btn-quiet { border-color: transparent; color: var(--muted); }
        .bridges { margin-top: 16px; padding-top: 14px; border-top: 1px solid var(--border-light); }
        .sub { margin: 0 0 10px; font-size: 13px; font-weight: 700; color: var(--muted); text-transform: uppercase; letter-spacing: 0.02em; }
      `}</style>
    </section>
  )
}
