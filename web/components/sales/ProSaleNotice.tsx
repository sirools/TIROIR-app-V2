// components/sales/ProSaleNotice.tsx — la vente Tiroir se fait sur facture,
// entre professionnels (lib/proSales.ts). Trois usages :
//   notice  la mention, là où l'on vend et là où l'on achète ;
//   buyer   il manque la fiche « acheteur professionnel » : lien pour la remplir ;
//   seller  il manque la fiche de facturation du vendeur : lien vers Mes ventes.
import Link from 'next/link'
import { useRouter } from 'next/router'
import { useCopy } from '../../locales'
import { PRO_BUYER_PATH } from '../../lib/proSales'

export default function ProSaleNotice({ kind = 'notice' }: { kind?: 'notice' | 'buyer' | 'seller' }) {
  const { t: { sales: { proSale: t } } } = useCopy()
  const router = useRouter()
  if (kind === 'notice') {
    return (
      <p className="pro-notice">
        <strong>{t.title}</strong> {t.text}
        <style jsx>{`
          .pro-notice { margin: 0 0 14px; padding: 10px 12px; border-radius: 10px; background: var(--beige); color: var(--ink); font-size: 13px; line-height: 1.5; }
          .pro-notice strong { color: var(--orange-700, var(--orange)); }
        `}</style>
      </p>
    )
  }
  const href = kind === 'buyer' ? `${PRO_BUYER_PATH}?next=${encodeURIComponent(router.asPath)}` : '/ventes#facturation'
  return (
    <Link href={href} legacyBehavior passHref>
      <a className="pro-link">
        {kind === 'buyer' ? t.buyerLink : t.sellerLink}
        <style jsx>{`
          .pro-link { display: inline-block; margin-top: 6px; font-size: 14px; font-weight: 700; color: var(--orange-700, var(--orange)); }
        `}</style>
      </a>
    </Link>
  )
}
