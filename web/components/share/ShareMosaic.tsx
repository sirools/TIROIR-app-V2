// Vignette d'un partage dans /mes-partages : les photos des objets du lien
// assemblées en planche (une grande, jusqu'à trois petites). Sans photo, le
// pictogramme du lien sur un aplat. Photos décoratives : le titre du partage
// est juste dessous.

export default function ShareMosaic({ photos, more }: {
  /** Adresses signées, MOSAIC_MAX au plus, dans l'ordre du lien. */
  photos: string[]
  /** Objets du partage qui ne sont pas dans la planche (« +n » sur la dernière case). */
  more: number
}) {
  const n = photos.length
  return (
    <div className={`mosaic n${Math.min(n, 4)}`} aria-hidden="true">
      {n === 0
        ? <span className="glyph">🔗</span>
        : photos.map((src, i) => (
          <span key={src} className="tile">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt="" loading="lazy" decoding="async" />
            {i === n - 1 && more > 0 && <span className="more">+{more}</span>}
          </span>
        ))}
      <style jsx>{`
        .mosaic {
          display: grid; gap: 3px; width: 100%; aspect-ratio: 16 / 10;
          background: var(--beige); overflow: hidden;
        }
        .n0 { place-items: center; }
        .n2 { grid-template-columns: 1fr 1fr; }
        .n3 { grid-template-columns: 2fr 1fr; grid-template-rows: 1fr 1fr; }
        .n4 { grid-template-columns: 2fr 1fr; grid-template-rows: 1fr 1fr 1fr; }
        .n3 .tile:first-child, .n4 .tile:first-child { grid-row: 1 / -1; }
        .tile { position: relative; min-width: 0; min-height: 0; background: var(--beige-2); }
        .tile img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
        .more {
          position: absolute; inset: 0; display: grid; place-items: center;
          background: color-mix(in srgb, var(--ink) 45%, transparent); color: var(--white);
          font-size: 15px; font-weight: 700;
        }
        .glyph { font-size: 34px; opacity: 0.8; }
      `}</style>
    </div>
  )
}
