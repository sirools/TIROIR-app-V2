import Head from 'next/head'
import Image from 'next/image'
import Link from 'next/link'
import HeaderTiroirWeb from '../../components/layout/HeaderTiroirWeb'
import FooterTiroirWeb from '../../components/layout/FooterTiroirWeb'
import { localeLinks } from '../../components/layout/LocaleLinks'
import { useUsagesCopy } from '../../locales/usages'
import { USAGES, USAGES_INDEXED, USAGES_PATH, usagePath } from '../../lib/usages'
import h from '../../components/home/home.module.css'
import s from '../../components/usages/usages.module.css'

// tiroir.app/pour : la liste des cibles, pour le lien de la bio Instagram.
export default function Pour() {
  const { t: { liste: t, cibles }, locale } = useUsagesCopy()
  return (
    <>
      <Head>
        <title>{t.meta.title}</title>
        <meta name="description" content={t.meta.description} />
        {!USAGES_INDEXED && <meta name="robots" content="noindex" />}
        {localeLinks(locale, USAGES_PATH)}
      </Head>

      <HeaderTiroirWeb />

      <div className={h.page}>
        <main className={h.section}>
          <div className={h.wrap}>
            <div className={h.head}>
              <h1 className={h.h2}>{t.titre}</h1>
              <p className={h.lead}>{t.sub}</p>
            </div>
            <ul className={s.list}>
              {USAGES.map(u => (
                <li key={u}>
                  <Link href={usagePath(u)} className={`${h.card} ${s.tile}`}>
                    <div className={s.tileMedia}>
                      <Image src={`/usages/${u}.jpg`} alt="" fill sizes="(min-width: 1000px) 380px, (min-width: 700px) 50vw, 100vw" />
                    </div>
                    <div className={h.cardBody}>
                      <h2 className={s.tileTitle}>{cibles[u].nom}</h2>
                      <p className={h.cardText}>{cibles[u].titre}</p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </main>
      </div>

      <FooterTiroirWeb />
    </>
  )
}

