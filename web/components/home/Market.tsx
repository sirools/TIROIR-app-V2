import { HandCoins, Leaf, ShieldCheck } from 'lucide-react'
import { useCopy } from '../../locales'
import { CONTACT_EMAIL } from '../../lib/founderLinks'
import s from './home.module.css'

const ICONS = [ShieldCheck, HandCoins, Leaf]

/**
 * Tiroir Marketplace (bêta) : l'économie circulaire en mouvement — des
 * objets qui passent de maison en maison autour du tiroir. Formes
 * vectorielles, animées en CSS (rotation de l'orbite, objets toujours
 * droits) ; immobile en mouvement réduit. Puis un encart investisseurs.
 */
export default function Market() {
  const { t: { home: { market: t } } } = useCopy()
  const subject = encodeURIComponent(t.investors.subject)
  return (
    <section className={`${s.section} ${s.marketSection}`} aria-labelledby="market-title">
      <div className={s.wrap}>
        <div className={s.marketGrid}>
          <div>
            <p className={s.eyebrow}>{t.eyebrow} <span className={s.beta}>{t.beta}</span></p>
            <h2 id="market-title" className={s.h2}>{t.title}</h2>
            <p className={s.lead}>{t.sub}</p>
            <ul className={s.valueItems}>
              {t.items.map((it, i) => {
                const Icon = ICONS[i]
                return (
                  <li key={it.title}>
                    <span className={s.icon}><Icon size={20} aria-hidden="true" /></span>
                    <div>
                      <h3 className={s.pointTitle}>{it.title}</h3>
                      <p className={s.cardText}>{it.text}</p>
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
          <CircularEconomy label={t.animLabel} />
        </div>

        <aside className={s.investors} aria-labelledby="investors-title">
          <div>
            <h3 id="investors-title" className={s.investorsTitle}>{t.investors.title}</h3>
            <p className={s.cardText}>{t.investors.text}</p>
          </div>
          <a className={s.investorsCta} href={`mailto:${CONTACT_EMAIL}?subject=${subject}`}>{t.investors.cta}</a>
        </aside>
      </div>
    </section>
  )
}

/** L'animation : une boucle d'objets entre quatre maisons, le tiroir au centre. */
function CircularEconomy({ label }: { label: string }) {
  // Objets (24 × 24, centrés sur 0) : lampe, chaise, livre, vélo.
  const objects = [
    <g key="lampe"><path d="M-6 -2 L-3 -10 H3 L6 -2 Z" /><rect x="-1" y="-2" width="2" height="9" /><rect x="-5" y="7" width="10" height="2" rx="1" /></g>,
    <g key="chaise"><rect x="-6" y="-10" width="2.5" height="20" rx="1" /><rect x="-6" y="0" width="12" height="2.5" rx="1" /><rect x="3.5" y="0" width="2.5" height="10" rx="1" /></g>,
    <g key="livre"><rect x="-8" y="-6" width="16" height="12" rx="2" /><rect x="-0.75" y="-6" width="1.5" height="12" className={s.ceCut} /></g>,
    <g key="velo"><circle cx="-6" cy="4" r="4.5" fill="none" strokeWidth="2" /><circle cx="6" cy="4" r="4.5" fill="none" strokeWidth="2" /><path d="M-6 4 L-1 -5 H5 L6 4 M-1 -5 L1 4 H-6" fill="none" strokeWidth="2" strokeLinejoin="round" /></g>,
  ]
  const houses = [0, 90, 180, 270]
  return (
    <div className={s.ceWrap}>
      <svg className={s.ce} viewBox="-160 -160 320 320" role="img" aria-label={label}>
        {/* L'orbite, en pointillés qui avancent. */}
        <circle r="112" className={s.ceOrbit} />
        <circle r="112" className={s.ceOrbitFlow} />
        {/* Les maisons : le local, tout autour. */}
        {houses.map(a => (
          <g key={a} transform={`rotate(${a}) translate(0 -138) rotate(${-a})`}>
            <g className={s.ceHouse}>
              <path d="M-13 -2 L0 -14 L13 -2 V12 H-13 Z" />
              <rect x="-4" y="3" width="8" height="9" rx="1.5" className={s.ceDoor} />
            </g>
          </g>
        ))}
        {/* Le tiroir, au centre ; il s'entrouvre doucement. */}
        <g className={s.ceDrawer}>
          <rect x="-46" y="-34" width="92" height="68" rx="12" className={s.ceBox} />
          <g className={s.ceSlide}>
            <rect x="-40" y="-4" width="80" height="30" rx="8" className={s.ceFront} />
            <rect x="-12" y="8" width="24" height="5" rx="2.5" className={s.ceHandle} />
          </g>
        </g>
        {/* Les objets qui circulent, toujours droits. */}
        <g className={s.ceSpin}>
          {objects.map((o, i) => (
            <g key={i} transform={`rotate(${i * 90 + 45}) translate(0 -112)`}>
              <g className={s.ceKeep} style={{ ['--a' as string]: `${i * 90 + 45}deg` }}>
                <circle r="19" className={s.ceBubble} />
                <g className={s.ceObject}>{o}</g>
              </g>
            </g>
          ))}
        </g>
      </svg>
    </div>
  )
}
