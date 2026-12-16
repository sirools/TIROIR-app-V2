import { LogoFull } from './Logo'
import { COPY, type Lang } from './copy'
import { DATA, DATA_PATHS } from './data'
import { MANIFESTO, MANIFESTO_PATHS } from './manifesto'
import { TALK, TALK_PATHS } from './talk'
import s from './vitrine.module.css'

export default function Footer({ lang }: { lang: Lang }) {
  const t = COPY[lang].footer
  return (
    <footer className={s.footer}>
      <div className={`${s.wrap} ${s.footRow}`}>
        <LogoFull className={s.logoFull} />
        <p>{t.torix} <a href={t.tiroirUrl}>Tiroir</a>.</p>
        <p><a href={TALK_PATHS[lang]}>{TALK[lang].nav}</a></p>
        <p><a href={MANIFESTO_PATHS[lang]}>{MANIFESTO[lang].nav}</a></p>
        <p><a href={DATA_PATHS[lang]}>{DATA[lang].nav}</a></p>
        <p>{t.by}</p>
      </div>
    </footer>
  )
}
