// pages/conditions-ventes.tsx — Conditions des ventes entre membres (place
// de marché : paiement en ligne, commission, remise, remboursements,
// litiges, informations L111-7 et fiscales). Corps par langue dans
// components/legal/ventes (le français fait foi), chiffres tirés du code
// (components/legal/ventes/terms.ts).
import LegalPage from '../components/layout/LegalPage'
import { SALES_TERMS_BODIES, SALES_TERMS_UPDATED } from '../components/legal/ventes'
import { formatLegalDate } from '../components/legal/date'
import { fill, useCopy } from '../locales'

export default function SalesTermsPage() {
  const { t: { legal: t }, locale } = useCopy()
  const Body = SALES_TERMS_BODIES[locale]
  return (
    <LegalPage
      title={t.ventes.title}
      description={t.ventes.description}
      heading={t.ventes.heading}
      updated={fill(t.updated, { date: formatLegalDate(SALES_TERMS_UPDATED, locale) })}
      pathname="/conditions-ventes"
    >
      <Body />
    </LegalPage>
  )
}
