import Image from 'next/image'
import { Eye, Lock } from 'lucide-react'
import { FAMILY_TITLE, useCopy } from '../../locales'
import s from './home.module.css'

/** Ancre de la section, visée par la carte « famille » de ForEveryone. */
export const FAMILY_ANCHOR = 'famille'

const PHOTO = '/screens/chain/montre.png'

/**
 * Photo de famille (grand-parent et petit-enfant autour d'un objet) :
 * masquée tant que le visuel n'est pas fourni.
 * TODO visuel : /public/screens/famille.jpg, 1200 × 900 (4:3), puis true.
 */
export const SHOW_FAMILY_PHOTO = false

/**
 * « La famille qui transmet » — ranger les objets d'un parent ou d'un
 * grand-parent avec lui, puis partager la liste.
 *
 * Ne montre que ce qui existe dans le produit : la fiche rédigée par
 * Tiroir, la description (texte libre où l'on écrit l'histoire de
 * l'objet), le partage en lecture seule par lien protégé par mot de
 * passe. Pas de champ « à confier à » : ce vœu s'écrit dans la
 * description. Aucune promesse médicale ni juridique (la mention `legal`
 * est la seule à parler de testament).
 *
 * Visuels statiques (les révélations au scroll de la page suffisent,
 * coupées en mouvement réduit).
 */
export default function Family() {
  const { t: { home: { family: t } } } = useCopy()

  const visuals = [
    <div className={s.psShot} key="shot">
      <Image src={PHOTO} alt={t.shotAlt} width={112} height={112} sizes="112px" />
      <div className={s.psFinder}><i /><i /><i /><i /></div>
    </div>,
    <div className={s.fmFiche} key="fiche">
      <div className={s.psFicheHead}>
        <Image src={PHOTO} alt="" width={36} height={36} sizes="36px" />
        <strong>{t.fiche.name}</strong>
      </div>
      <p className={s.fmLabel}>{t.fiche.label}</p>
      <p className={s.fmStory}>{t.fiche.story}</p>
    </div>,
    <div className={s.fmShare} key="share">
      <strong className={s.fmShareTitle}>{t.share.title}</strong>
      <span className={s.fmShareCount}>{t.share.count}</span>
      <span className={s.fmTag}><Eye size={12} strokeWidth={2.5} aria-hidden="true" />{t.share.readOnly}</span>
      <span className={s.fmTag}><Lock size={12} strokeWidth={2.5} aria-hidden="true" />{t.share.password}</span>
    </div>,
  ]

  return (
    <section id={FAMILY_ANCHOR} className={`${s.section} ${s.familySec}`} aria-labelledby="family-title">
      <div className={s.wrap}>
        <div className={s.head}>
          <p className={s.eyebrow}>{t.eyebrow}</p>
          <h2 id="family-title" className={s.h2}>{t.titles[FAMILY_TITLE - 1]}</h2>
          <p className={s.lead}>{t.sub}</p>
        </div>

        {SHOW_FAMILY_PHOTO && (
          <div className={s.fmPhoto} data-rv="">
            <Image src="/screens/famille.jpg" alt={t.photoAlt} width={1200} height={900} sizes="(min-width: 1000px) 1116px, 100vw" />
          </div>
        )}

        <ol className={s.psSteps}>
          {t.steps.map((step, i) => (
            <li key={step.title} className={s.psStep} data-rv="">
              <div className={s.psVis}>{visuals[i]}</div>
              <div>
                <h3 className={s.cardTitle}><span className={s.num}>{i + 1}</span>{step.title}</h3>
                <p className={s.cardText}>{step.text}</p>
              </div>
            </li>
          ))}
        </ol>

        <p className={s.fmResult} data-rv="">{t.result}</p>
        <p className={s.fmLegal}>{t.legal}</p>
      </div>
    </section>
  )
}
