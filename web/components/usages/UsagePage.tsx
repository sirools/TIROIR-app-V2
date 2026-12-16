import { useRef } from 'react'
import Head from 'next/head'
import Image from 'next/image'
import Link from 'next/link'
import { Camera, Clapperboard, CookingPot, FolderOpen, Gift, Lamp, type LucideIcon, Search, Share2, ShieldCheck, Shirt, Tag, Wrench } from 'lucide-react'
import HeaderTiroirWeb from '../layout/HeaderTiroirWeb'
import FooterTiroirWeb from '../layout/FooterTiroirWeb'
import UluleBandeau from '../UluleBandeau'
import PhotoSimple from '../home/PhotoSimple'
import PricingFaq from '../home/PricingFaq'
import FinalCta from '../home/FinalCta'
import { useMotion } from '../home/useMotion'
import { localeLinks } from '../layout/LocaleLinks'
import { useUsagesCopy } from '../../locales/usages'
import { USAGE_IMAGE, USAGE_PERSONA, USAGES_INDEXED, usagePath, type Usage } from '../../lib/usages'
import h from '../home/home.module.css'
import s from './usages.module.css'

/**
 * Pictos de chaque cible, dans l'ordre du flyer (marketing/flyers/personas.json,
 * champ « icone ») : les icônes du site (lucide) les plus proches des
 * pictos dessinés pour l'impression.
 */
const ICONS: Record<Usage, [LucideIcon, LucideIcon, LucideIcon]> = {
  brocanteur: [Camera, Search, Tag],
  reparateur: [Camera, Wrench, Tag],
  costumiere: [Camera, Search, Shirt],
  videaste: [Camera, Search, Clapperboard],
  mecano: [Camera, Search, Wrench],
  cuisinier: [Camera, Search, CookingPot],
  famille: [Camera, Share2, Gift],
  musicien: [Camera, ShieldCheck, Tag],
  decoratrice: [Camera, Search, Lamp],
  agriculteur: [Camera, Tag, FolderOpen],
  ecole: [Camera, Tag, Share2],
}

/**
 * Page d'entrée d'une cible (campagne Instagram), en marque blanche : son
 * image, sa question, ses mots, puis les blocs communs de la page
 * d'accueil. Pas d'autres publics. La collecte Ulule n'y paraît que dans le
 * bandeau du haut, le temps de la campagne (accord du fondateur, 12/12/2026) ;
 * les textes de la page n'en parlent pas.
 */
export default function UsagePage({ cible }: { cible: Usage }) {
  const { t, locale } = useUsagesCopy()
  const c = t.cibles[cible]
  const root = useRef<HTMLDivElement>(null)
  const motion = useMotion(root)
  const persona = USAGE_PERSONA[cible]
  const signup = persona ? { pathname: '/inscription', query: { persona } } : '/inscription'
  const icons = ICONS[cible]

  return (
    <>
      <Head>
        <title>{c.meta.title}</title>
        <meta name="description" content={c.meta.description} />
        {!USAGES_INDEXED && <meta name="robots" content="noindex" />}
        {localeLinks(locale, usagePath(cible))}
        <meta property="og:title" content={c.meta.title} />
        <meta property="og:description" content={c.meta.description} />
        <meta property="og:image" content={`https://www.tiroir.app/usages/${cible}.jpg`} />
        <meta property="og:image:alt" content={c.alt} />
      </Head>

      <UluleBandeau medium={`bandeau-${cible}`} />
      <HeaderTiroirWeb />

      <div ref={root} className={h.page} data-motion={motion}>
        <main>
          <section className={`${h.hero} ${s.hero}`} aria-labelledby="usage-title">
            <div className={`${h.wrap} ${h.heroGrid} ${s.heroGrid}`}>
              <div>
                <span className={h.badge}>{c.pour}</span>
                <h1 id="usage-title" className={h.heroTitle}>{c.titre}</h1>
                <p className={h.heroSub}>{c.texte}</p>
                <Link href={signup} className={s.cta}>{t.commun.cta}</Link>
                <p className={h.heroFree}>{t.commun.free}</p>
              </div>
              <div className={s.media}>
                <Image
                  src={`/usages/${cible}.jpg`}
                  alt={c.alt}
                  width={USAGE_IMAGE.width}
                  height={USAGE_IMAGE.height}
                  sizes="(min-width: 1000px) 620px, (min-width: 700px) calc(100vw - 64px), calc(100vw - 40px)"
                  priority
                />
              </div>
            </div>
          </section>

          <section className={s.pictos} aria-labelledby="usage-pictos">
            <div className={h.wrap}>
              <h2 id="usage-pictos" className={s.srOnly}>{t.commun.pictosTitle}</h2>
              <ul className={h.points}>
                {c.pictos.map((p, i) => {
                  const Icon = icons[i]
                  return (
                    <li key={p.verbe} className={h.point} data-rv="">
                      <span className={h.icon}><Icon size={20} aria-hidden="true" /></span>
                      <div>
                        <h3 className={h.pointTitle}>{p.verbe}</h3>
                        <p className={h.cardText}>{p.ligne}</p>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </div>
          </section>

          <PhotoSimple copy={t.commun.photo} />
          <PricingFaq />
          <FinalCta />
        </main>
      </div>

      <FooterTiroirWeb />
    </>
  )
}
