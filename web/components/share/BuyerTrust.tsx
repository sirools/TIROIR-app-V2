// Bas d'un partage où l'on peut acheter : comment Tiroir protège l'acheteur,
// puis l'invitation à ouvrir son propre Tiroir.
//
// Seulement ce que le code garantit : un seul acheteur par pièce (verrou en
// base, lib/saleLock.ts) ; l'argent gardé jusqu'à la remise (market/engine.ts),
// affiché si ce vendeur peut être payé en ligne, sinon la remise en main
// propre. L'IA décrit les pièces, elle ne sécurise pas la vente : ne pas
// écrire le contraire.
import Link from 'next/link'
import { useCopy } from '../../locales'

export const SIGNUP_FROM_SALE = '/inscription?utm_source=partage-vente&utm_medium=site'

export default function BuyerTrust({ payOnline, member }: { payOnline: boolean; member: boolean }) {
  const { t: { share: { list: t } } } = useCopy()
  const points = [
    { title: t.trustOneTitle, text: t.trustOne, icon: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></> },
    payOnline
      ? { title: t.trustPayTitle, text: t.trustPay, icon: <><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z" /><path d="M9 12l2 2 4-4" /></> }
      : { title: t.trustMeetTitle, text: t.trustMeet, icon: <><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z" /><circle cx="12" cy="12" r="3" /></> },
    { title: t.trustAiTitle, text: t.trustAi, icon: <><path d="M6 3h9l4 4v14H6z" /><path d="M9 11h7M9 15h7" /></> },
  ]
  return (
    <>
      <section className="trust" aria-labelledby="trust-title">
        <h2>{t.saleCtaTitle}</h2>
        <p className="sub">{t.saleCtaSub}</p>
        <h3 id="trust-title">{t.trustTitle}</h3>
        <ul>
          {points.map(p => (
            <li key={p.title}>
              <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{p.icon}</svg>
              <strong>{p.title}</strong>
              <span>{p.text}</span>
            </li>
          ))}
        </ul>
        <p className="terms"><Link href="/conditions-ventes" legacyBehavior passHref><a>{t.trustTerms}</a></Link></p>
      </section>
      <section className="yours">
        <h2>{t.yoursTitle}</h2>
        <p>{t.yoursText}</p>
        <Link href={member ? '/mes-collections' : SIGNUP_FROM_SALE} legacyBehavior passHref>
          <a className="start">{member ? t.yoursOpen : t.yoursCta}</a>
        </Link>
      </section>
      <style jsx>{`
        .trust { background: var(--white); border: 1px solid var(--border); border-radius: 20px; padding: 40px 24px; margin-bottom: 16px; text-align: center; }
        h2 { margin: 0; font-size: 22px; font-weight: 800; color: var(--ink); text-wrap: balance; }
        .sub { max-width: 52ch; margin: 8px auto 0; font-size: 15px; line-height: 1.5; color: var(--muted); }
        h3 { margin: 32px 0 16px; font-size: 16px; font-weight: 700; color: var(--ink); }
        ul { list-style: none; margin: 0 auto; padding: 0; max-width: 960px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; text-align: left; }
        li { display: flex; flex-direction: column; gap: 6px; padding: 20px; background: var(--beige-2); border-radius: 16px; font-size: 14px; line-height: 1.5; color: var(--muted); }
        li svg { color: var(--orange); margin-bottom: 4px; }
        li strong { font-size: 16px; color: var(--ink); }
        .terms { margin: 20px 0 0; font-size: 13px; }
        .terms a { color: var(--muted); text-decoration: underline; }
        .yours { background: var(--orange); border-radius: 20px; padding: 40px 24px; margin-bottom: 32px; text-align: center; color: var(--ink); }
        .yours p { max-width: 52ch; margin: 8px auto 20px; font-size: 16px; line-height: 1.5; }
        .start { display: inline-block; padding: 14px 28px; border-radius: 999px; background: var(--ink); color: var(--white); font-size: 15px; font-weight: 700; text-decoration: none; }
        .start:focus-visible { outline: 3px solid var(--white); outline-offset: 3px; }
        @media (max-width: 760px) { ul { grid-template-columns: 1fr; } }
      `}</style>
    </>
  )
}
