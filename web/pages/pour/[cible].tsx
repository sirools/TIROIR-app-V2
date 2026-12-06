import type { GetStaticPaths, GetStaticProps } from 'next'
import UsagePage from '../../components/usages/UsagePage'
import { LOCALES } from '../../lib/localeRouting'
import { isUsage, USAGES, type Usage } from '../../lib/usages'

// tiroir.app/pour/<cible> : une page par cible, générée au build dans les
// quatre langues du site. Une cible inconnue répond 404 (fallback: false).
export default function PourCible({ cible }: { cible: Usage }) {
  return <UsagePage cible={cible} />
}

export const getStaticPaths: GetStaticPaths = async () => ({
  paths: LOCALES.flatMap(locale => USAGES.map(cible => ({ params: { cible }, locale }))),
  fallback: false,
})

export const getStaticProps: GetStaticProps<{ cible: Usage }> = async ({ params }) => {
  const cible = params?.cible
  if (!isUsage(cible)) return { notFound: true }
  return { props: { cible } }
}
