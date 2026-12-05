// pages/market/nouvelle.tsx — « Mettre en vente sur Tiroir Market » depuis
// la fiche d'un objet (?object=<id>), ou relance d'une vente close sans
// acheteur (?relist=<annonce>). L'annonce reprend photos, titre et
// description de la fiche, tout reste modifiable ; prix de départ prérempli
// avec l'estimation Torix. Le vendeur voit ce qu'il recevra AVANT de
// publier (lib/market/fees.ts, mêmes taux que ceux figés à la publication).
import type { GetServerSidePropsContext } from 'next'
import { useRouter } from 'next/router'
import { useMemo, useState, type FormEvent } from 'react'
import MarketShell, { postJson, useMarket } from '../../components/market/MarketShell'
import { requireMarketPage } from '../../lib/market/access'
import { eurosToCents, orderAmounts, snapshotOf, type FeeSnapshot } from '../../lib/market/fees'
import { DESCRIPTION_MAX, LISTING_DAYS, PHOTOS_MAX, TITLE_MAX, defaultEndsAt, isUuid, parseNewListing } from '../../lib/market/rules'
import { loadSeller, loadSellableObject, relistDefaults, type SellableObject } from '../../lib/market/server'
import { sellerReady } from '../../lib/market/stripe'
import { fill } from '../../locales'

type Prefill = { title: string; description: string; photos: string[]; start: string; reserve: string; shipping: string; hand: boolean; mode: 'open' | 'invite' }
type Props = {
  object: SellableObject; prefill: Prefill; relistedFrom: string | null; sellerOk: boolean
  fees: FeeSnapshot; minStartCents: number; shipDays: number; serverNow: number; testMode: boolean
}

const euros = (cents: number | null) => (cents === null ? '' : (cents / 100).toFixed(2).replace(/\.00$/, '').replace('.', ','))

export async function getServerSideProps(ctx: GetServerSidePropsContext) {
  const g = await requireMarketPage(ctx)
  if (!g.ok) return g.result
  const { admin, user, env, cfg } = g.m
  const relist = isUuid(ctx.query.relist) ? await relistDefaults(admin, ctx.query.relist, user.id) : null
  const objectId = relist?.object_id ?? (isUuid(ctx.query.object) ? ctx.query.object : null)
  const object = objectId ? await loadSellableObject(admin, user.id, objectId) : null
  if (!object) return { notFound: true as const }
  const seller = await loadSeller(admin, user.id, env.mode)
  const prefill: Prefill = relist
    ? {
        title: relist.title, description: relist.description ?? '', photos: relist.photo_paths, start: euros(relist.start_cents),
        reserve: euros(relist.reserve_cents), shipping: euros(relist.shipping_cents) || '0', hand: relist.hand_delivery, mode: relist.mode,
      }
    : {
        title: object.title.slice(0, TITLE_MAX), description: (object.description ?? '').slice(0, DESCRIPTION_MAX),
        photos: object.photos.slice(0, PHOTOS_MAX).map(p => p.path),
        start: euros(object.estimateCents !== null ? Math.max(object.estimateCents, cfg.minStartCents) : null),
        reserve: '', shipping: '', hand: false, mode: 'open',
      }
  return {
    props: {
      object, prefill, relistedFrom: relist?.id ?? null, sellerOk: sellerReady(seller),
      fees: snapshotOf(cfg), minStartCents: cfg.minStartCents, shipDays: cfg.shipDays,
      serverNow: Date.now(), testMode: env.mode === 'test',
    },
  }
}

/** Valeur d'un champ datetime-local (heure de l'appareil) ↔ ISO. */
const toLocalInput = (iso: string) => {
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

export default function NewListingPage({ object, prefill, relistedFrom, sellerOk, fees, minStartCents, shipDays, serverNow, testMode }: Props) {
  const router = useRouter()
  const { t, money } = useMarket()
  const tf = t.form
  const [title, setTitle] = useState(prefill.title)
  const [description, setDescription] = useState(prefill.description)
  const [photos, setPhotos] = useState<string[]>(prefill.photos)
  const [start, setStart] = useState(prefill.start)
  const [reserve, setReserve] = useState(prefill.reserve)
  const [shipping, setShipping] = useState(prefill.shipping)
  const [hand, setHand] = useState(prefill.hand)
  const [mode, setMode] = useState<'open' | 'invite'>(prefill.mode)
  const [days, setDays] = useState<number>(7)
  const [endsLocal, setEndsLocal] = useState(() => toLocalInput(defaultEndsAt(7, serverNow)))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const digits = (v: string) => v.replace(/[^\d.,\s]/g, '')
  const startCents = eurosToCents(start)
  const shippingCents = hand ? 0 : shipping.trim() === '0' ? 0 : eurosToCents(shipping)
  const recap = useMemo(() => (startCents && shippingCents !== null ? orderAmounts(startCents, shippingCents, fees) : null), [startCents, shippingCents, fees])

  function preset(n: number) {
    setDays(n)
    setEndsLocal(toLocalInput(defaultEndsAt(n)))
  }
  function togglePhoto(path: string) {
    setPhotos(list => (list.includes(path) ? list.filter(p => p !== path) : list.length < PHOTOS_MAX ? [...list, path] : list))
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    const body = {
      objectId: object.id, title, description, photoPaths: photos, startPrice: start, reservePrice: reserve,
      shipping: hand ? 0 : shipping, handDelivery: hand, endsAt: new Date(endsLocal).toISOString(), mode,
      ...(relistedFrom ? { relistedFrom } : {}),
    }
    const parsed = parseNewListing(body, { minStartCents })
    if (!parsed.ok) { setError(fill(tf.errors[parsed.error], { min: money(minStartCents) })); return }
    setBusy(true); setError(null)
    const r = await postJson<{ id: string }>('/api/market/listings', body)
    if (r.ok && r.data.id) { router.push(`/market/${r.data.id}`); return }
    const key = (r.data.field ?? r.data.error ?? 'generic') as keyof typeof tf.errors
    setError(fill(tf.errors[key] ?? tf.errors.generic, { min: money(minStartCents) }))
    setBusy(false)
  }

  if (!sellerOk) {
    return (
      <MarketShell title={tf.title} testMode={testMode}>
        <h1 className="mk-title">{tf.title}</h1>
        <div className="mk-card">
          <p>{tf.sellerFirst}</p>
          <a className="mk-primary" href={`/market/vendeur?object=${object.id}`}>{t.seller.start}</a>
        </div>
      </MarketShell>
    )
  }

  return (
    <MarketShell title={tf.title} testMode={testMode}>
      <h1 className="mk-title">{tf.title}</h1>
      <p className="mk-intro">{tf.intro}</p>
      <form className="mk-card" onSubmit={submit} noValidate>
        {object.photos.length > 0 && (
          <fieldset className="mk-field">
            <legend>{tf.photos}</legend>
            <div className="mk-photos">
              {object.photos.map(p => (
                <label key={p.path} style={{ position: 'relative', cursor: 'pointer' }}>
                  <img src={p.src} alt="" style={{ opacity: photos.includes(p.path) ? 1 : 0.35 }} />
                  <input type="checkbox" checked={photos.includes(p.path)} onChange={() => togglePhoto(p.path)} style={{ position: 'absolute', top: 6, left: 6 }} />
                </label>
              ))}
            </div>
          </fieldset>
        )}

        <div className="mk-field">
          <label htmlFor="mk-title">{tf.titleLabel}</label>
          <input id="mk-title" type="text" maxLength={TITLE_MAX} value={title} onChange={e => setTitle(e.target.value)} />
        </div>
        <div className="mk-field">
          <label htmlFor="mk-desc">{tf.description}</label>
          <textarea id="mk-desc" maxLength={DESCRIPTION_MAX} value={description} onChange={e => setDescription(e.target.value)} />
        </div>

        <div className="mk-pair">
          <div className="mk-field">
            <label htmlFor="mk-start">{tf.startPrice}</label>
            <input id="mk-start" type="text" inputMode="decimal" value={start} onChange={e => setStart(digits(e.target.value))} />
            {object.estimateCents !== null && <p className="mk-hint">{fill(tf.estimate, { price: money(object.estimateCents) })}</p>}
          </div>
          <div className="mk-field">
            <label htmlFor="mk-reserve">{tf.reserve}</label>
            <input id="mk-reserve" type="text" inputMode="decimal" value={reserve} onChange={e => setReserve(digits(e.target.value))} aria-describedby="mk-reserve-hint" />
            <p className="mk-hint" id="mk-reserve-hint">{tf.reserveHint}</p>
          </div>
        </div>

        <fieldset className="mk-field">
          <legend>{tf.ends}</legend>
          <div className="mk-segmented" style={{ marginBottom: 8 }}>
            {LISTING_DAYS.map(n => <button key={n} type="button" aria-pressed={days === n} onClick={() => preset(n)}>{fill(tf.endsPreset, { n })}</button>)}
          </div>
          <input type="datetime-local" aria-label={tf.ends} value={endsLocal} onChange={e => { setEndsLocal(e.target.value); setDays(0) }} />
        </fieldset>

        <div className="mk-field">
          <label className="mk-check"><input type="checkbox" checked={hand} onChange={e => setHand(e.target.checked)} /> {tf.handDelivery}</label>
          {!hand && (
            <>
              <label htmlFor="mk-ship" className="mk-label">{tf.shipping}</label>
              <input id="mk-ship" type="text" inputMode="decimal" value={shipping} onChange={e => setShipping(digits(e.target.value))} />
              <p className="mk-hint">{fill(tf.shippingHint, { days: shipDays })}</p>
            </>
          )}
        </div>

        <fieldset className="mk-field">
          <legend>{tf.mode}</legend>
          <label className="mk-check"><input type="radio" name="mode" checked={mode === 'open'} onChange={() => setMode('open')} /> {tf.modeOpen}</label>
          <label className="mk-check"><input type="radio" name="mode" checked={mode === 'invite'} onChange={() => setMode('invite')} /> {tf.modeInvite}</label>
        </fieldset>

        {recap && (
          <div className="mk-ok" aria-live="polite">
            <strong>{fill(tf.recap, { net: money(recap.sellerNetCents) })}</strong><br />
            {fill(tf.recapDetail, { price: money(recap.priceCents), shipping: money(recap.shippingCents), fee: money(recap.sellerFeeHtCents + recap.sellerFeeVatCents) })}
            <p className="mk-hint">{fill(tf.recapFee, { pct: (fees.sellerBps / 100).toLocaleString(), min: money(fees.minSellerCents) })}</p>
          </div>
        )}

        <div role="status" aria-live="polite">{error && <p className="mk-alert">{error}</p>}</div>
        <button type="submit" className="mk-primary" disabled={busy}>{tf.submit}</button>
      </form>
    </MarketShell>
  )
}
