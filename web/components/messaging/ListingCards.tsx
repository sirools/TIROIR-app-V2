// Les annonces jointes à un message : photo, titre, prix, et si la pièce est
// encore à vendre. Chaque carte ouvre sa page de vente (lib/messageListings.ts).
import { intlLocale, useCopy } from '../../locales'
import type { ListingCard } from '../../lib/messageListings'

export default function ListingCards({ cards }: { cards: ListingCard[] }) {
  const { t: { messages: { attach: t } }, locale } = useCopy()
  const money = (n: number, currency: string) => n.toLocaleString(intlLocale(locale), { style: 'currency', currency, maximumFractionDigits: n % 1 ? 2 : 0 })
  if (!cards.length) return null
  return (
    <div className="cards">
      {cards.map(c => (
        <a key={c.objectId} className={c.available ? 'card' : 'card gone'} href={c.href} target="_blank" rel="noopener noreferrer">
          <span className="photo">{c.photo ? <img src={c.photo} alt="" loading="lazy" /> : <span aria-hidden="true">📦</span>}</span>
          <span className="body">
            <span className="title">{c.title}</span>
            <span className="price">{!c.available ? t.gone : c.price !== null ? money(c.price, c.currency) : ''}</span>
            <span className="see">{t.see}</span>
          </span>
        </a>
      ))}
      <style jsx>{`
        .cards { display: flex; flex-direction: column; gap: 8px; margin: 8px 0 2px; }
        .card { display: flex; align-items: center; gap: 12px; padding: 8px; border: 1px solid var(--border-light); border-radius: 12px; background: var(--white); color: var(--ink); text-decoration: none; }
        .card:hover { border-color: var(--border); }
        .gone { opacity: 0.7; }
        .photo { flex: none; display: grid; place-items: center; width: 72px; height: 72px; border-radius: 8px; overflow: hidden; background: var(--beige); font-size: 24px; }
        .photo img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .body { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
        .title { font-size: 15px; font-weight: 700; overflow-wrap: anywhere; }
        .price { font-size: 14px; font-variant-numeric: tabular-nums; }
        .see { font-size: 13px; font-weight: 700; color: var(--orange-700); }
        .card:focus-visible { outline: 2px solid var(--orange); outline-offset: 2px; }
      `}</style>
    </div>
  )
}
