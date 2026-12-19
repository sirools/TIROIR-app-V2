// Bouton d'un partenaire de partage ou de vente : son logo, un libellé, et
// un liseret fin à sa couleur sous le bouton — le pont entre Tiroir (le
// local) et la Toile. Surface blanche et bordure du design system : la
// couleur du partenaire n'est que dans son logo et le liseret.
//
// Lien sortant : nouvel onglet, sans référent ni accès à la page (noopener,
// noreferrer), et dit aux lecteurs d'écran.
import Link from 'next/link'
import type { MouseEventHandler, ReactNode } from 'react'
import { PARTNERS, type PartnerKey } from './partners'

type Common = { partner: PartnerKey; children: ReactNode; emphasis?: boolean; newWindowLabel?: string }
/** `internal` : page de Tiroir (même onglet) ; sinon, site du partenaire (nouvel onglet). */
type AsLink = Common & { href: string; internal?: boolean; /** sms:, mailto: : l'appli du téléphone, même onglet. */ app?: boolean; onClick?: MouseEventHandler<HTMLAnchorElement>; disabled?: never; type?: never }
type AsButton = Common & { href?: undefined; onClick: MouseEventHandler<HTMLButtonElement>; disabled?: boolean; type?: 'button' | 'submit' }

export default function PartnerButton(props: AsLink | AsButton) {
  const p = PARTNERS[props.partner]
  const inner = (
    <>
      <span className="logo">{p.logo}</span>
      <span className="label">{props.children}</span>
      <span className="stripe" aria-hidden="true" />
      <style jsx>{`
        .logo { display: inline-flex; align-items: center; justify-content: center; flex: none; height: 20px; }
        .logo :global(svg) { height: 20px; width: auto; max-width: 64px; display: block; }
        .logo :global(svg[viewBox^='0 9.9']), .logo :global(svg[viewBox^='0 7.1']) { height: 15px; }
        .logo :global(.wordmark) { font-weight: 800; font-size: 15px; letter-spacing: -0.02em; color: var(--partner-leboncoin); line-height: 1; }
        .label { min-width: 0; }
        .stripe {
          position: absolute; left: 14px; right: 14px; bottom: 0; height: 2px; border-radius: 2px 2px 0 0;
          background: ${p.stripe}; transition: left 160ms ease, right 160ms ease, height 160ms ease;
        }
        @media (prefers-reduced-motion: reduce) { .stripe { transition: none; } }
      `}</style>
    </>
  )
  const cls = `partner-btn${props.emphasis ? ' emphasis' : ''}`
  const style = (
    <style jsx global>{`
      .partner-btn {
        position: relative; overflow: hidden; display: inline-flex; align-items: center; justify-content: center; gap: 10px;
        min-height: 48px; padding: 0 18px; border: 1px solid var(--border-light); border-radius: 12px;
        background: var(--white); color: var(--ink); font: inherit; font-size: 15px; font-weight: 600; line-height: 1.2;
        text-decoration: none; cursor: pointer; transition: border-color 160ms ease, box-shadow 160ms ease;
      }
      .partner-btn.emphasis { font-weight: 700; border-color: var(--border); }
      .partner-btn:hover { border-color: var(--border); box-shadow: var(--shadow); }
      .partner-btn:hover .stripe, .partner-btn:focus-visible .stripe { left: 0; right: 0; height: 3px; }
      .partner-btn:focus-visible { outline: 2px solid var(--orange); outline-offset: 2px; }
      .partner-btn:disabled { opacity: 0.55; cursor: default; }
      .partner-btn .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
    `}</style>
  )
  if (props.href !== undefined && props.app) {
    return <a className={cls} href={props.href} onClick={props.onClick}>{inner}{style}</a>
  }
  if (props.href !== undefined && props.internal) {
    return (
      <Link href={props.href} legacyBehavior passHref>
        <a className={cls} onClick={props.onClick}>{inner}{style}</a>
      </Link>
    )
  }
  if (props.href !== undefined) {
    return (
      <a className={cls} href={props.href} target="_blank" rel="noopener noreferrer" onClick={props.onClick}>
        {inner}{props.newWindowLabel && <span className="sr"> {props.newWindowLabel}</span>}{style}
      </a>
    )
  }
  return (
    <button type={props.type ?? 'button'} className={cls} onClick={props.onClick} disabled={props.disabled}>
      {inner}{style}
    </button>
  )
}
