// En-tête toujours visible. Il se resserre dès qu'on descend, et l'entrée de
// la partie en cours passe en bleu. Sa place dans la page garde une hauteur
// constante : rien ne saute quand il rétrécit.
import { useEffect, useState } from 'react'
import { LogoInline } from './Logo'
import { DEVICES, DEVICE_PATHS } from './devices'
import { PATHS, type Copy, type Lang } from './copy'
import s from './vitrine.module.css'

type Entry = 'vision' | 'programmes' | 'lab' | 'participer'
// Chaque partie de la page, dans l'ordre, et l'entrée qu'elle allume.
const SECTIONS: [id: string, entry: Entry][] = [
  ['vision', 'vision'],
  ['ecosysteme', 'vision'],
  ['programmes', 'programmes'],
  ['residence', 'programmes'],
  ['abonnements', 'programmes'],
  ['lab', 'lab'],
  ['terrains', 'lab'],
  ['invitation', 'participer'],
  ['participer', 'participer'],
]

// `page` : adresses de la page en cours, si ce n'est pas l'accueil. Les entrées
// ramènent alors à l'accueil, et le lien de langue à la même page traduite.
type Props = { t: Copy; lang: Lang; page?: Record<Lang, string>; onWaitlist?: () => void }

export default function Header({ t, lang, page, onWaitlist }: Props) {
  const [compact, setCompact] = useState(false)
  const [active, setActive] = useState<Entry | null>(null)

  useEffect(() => {
    let frame = 0
    const read = () => {
      frame = 0
      setCompact(window.scrollY > 24)
      // Partie en cours : la dernière dont le haut a passé le tiers de l'écran.
      const line = window.innerHeight / 3
      let current: Entry | null = null
      for (const [id, entry] of SECTIONS) {
        const top = document.getElementById(id)?.getBoundingClientRect().top
        if (top !== undefined && top <= line) current = entry
      }
      setActive(current)
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(read) }
    read()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [])

  const entry = (id: Entry) => ({
    href: page ? `${PATHS[lang]}#${id}` : `#${id}`,
    'aria-current': active === id ? ('location' as const) : undefined,
  })

  return (
    <header className={s.header}>
      <div className={s.headerInner} data-compact={compact || undefined}>
        <div className={`${s.wrap} ${s.bar}`}>
          <a className={s.logo} href={PATHS[lang]} aria-label="Torix"><LogoInline className={s.logoInline} /></a>
          <nav className={s.nav}>
            <a {...entry('vision')}>{t.nav.vision}</a>
            <a {...entry('programmes')}>{t.nav.programmes}</a>
            <a {...entry('lab')}>{t.nav.lab}</a>
            <a href={DEVICE_PATHS[lang]} aria-current={page === DEVICE_PATHS ? 'page' : undefined}>{DEVICES[lang].nav}</a>
          </nav>
          <div className={s.actions}>
            {/* Lien simple : la page se recharge avec la bonne langue dans <html>. */}
            <a className={s.langLink} href={(page ?? PATHS)[t.other.lang]} lang={t.other.lang} hrefLang={t.other.lang}>{t.other.label}</a>
            <a {...entry('participer')} onClick={onWaitlist}>{t.nav.waitlist}</a>
          </div>
        </div>
      </div>
    </header>
  )
}
