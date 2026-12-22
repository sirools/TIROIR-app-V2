// Sépare le back-office du site public selon le nom de domaine
// (voir lib/backofficeRouting.ts). Sans BACKOFFICE_HOST, ne fait rien.
import { NextResponse, type NextRequest } from 'next/server'
import { routeFor } from './lib/backofficeRouting'
import { isLinkPreviewBot } from './lib/linkPreview'
import { isPreprodSupabaseUrl } from './lib/preprod'
import { asLocale, isLegalPage, isRecipientPage, legalPageLocale, recipientLocale, retiredLocaleRedirect, untranslatedRedirect } from './lib/localeRouting'

export function middleware(req: NextRequest) {
  const route = routeFor(
    req.headers.get('host'),
    req.nextUrl.pathname,
    req.nextUrl.search,
    { backofficeHost: process.env.BACKOFFICE_HOST, siteHost: process.env.SITE_HOST },
    req.nextUrl.locale || 'fr',
  )

  if (route.action === 'redirect') return NextResponse.redirect(route.url, 307)

  // Destinataire d'un partage arrivé par un lien sans langue (/s/…) : on
  // le sert dans la langue de son navigateur, sauf s'il a déjà choisi une
  // langue dans le sélecteur du footer (cookie NEXT_LOCALE). Un lien qui
  // porte une autre langue que le français (/de/s/…) est respecté.
  // Un robot d'aperçu (Facebook, WhatsApp…) lit l'adresse telle qu'elle a été collée :
  // pas de redirection selon sa langue, l'aperçu garde la langue du lien.
  // Même chose pour les pages légales (CGU, confidentialité, conditions
  // des ventes), ouvertes depuis l'app par un lien sans langue.
  const legal = isLegalPage(req.nextUrl.pathname)
  if (route.action === 'next' && req.nextUrl.locale === 'fr' && (legal || isRecipientPage(req.nextUrl.pathname)) && !isLinkPreviewBot(req.headers.get('user-agent'))) {
    const chosen = asLocale(req.cookies.get('NEXT_LOCALE')?.value)
    const acceptLanguage = req.headers.get('accept-language')
    const lang = req.cookies.has('NEXT_LOCALE')
      ? (chosen === 'fr' ? null : chosen)
      : legal ? legalPageLocale(acceptLanguage) : recipientLocale(acceptLanguage)
    if (lang) {
      const url = req.nextUrl.clone()
      url.locale = lang
      return NextResponse.redirect(url, 307)
    }
  }

  // Anciennes adresses danoises (/da/…) : vers l'anglais, définitivement.
  if (route.action === 'next' && req.nextUrl.locale === 'fr') {
    const retired = retiredLocaleRedirect(req.nextUrl.pathname)
    if (retired) {
      const url = req.nextUrl.clone()
      url.locale = 'en'
      url.pathname = retired.slice(3) || '/'
      return NextResponse.redirect(url, 308)
    }
  }

  // Allemand, espagnol : seules les pages traduites sont servies.
  if (route.action === 'next') {
    const en = untranslatedRedirect(req.nextUrl.locale, req.nextUrl.pathname)
    if (en) {
      const url = req.nextUrl.clone()
      url.locale = 'en'
      url.pathname = en.slice(3)
      return NextResponse.redirect(url, 307)
    }
  }

  let res: NextResponse
  if (route.action === 'rewrite') {
    const url = req.nextUrl.clone()
    url.pathname = route.pathname
    res = NextResponse.rewrite(url)
  } else {
    res = NextResponse.next()
  }
  // Pré-prod (site branché sur la base de pré-prod) : rien n'est indexé,
  // quel que soit son domaine.
  if (('noindex' in route && route.noindex) || isPreprodSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL)) {
    res.headers.set('X-Robots-Tag', 'noindex, nofollow')
  }
  return res
}

export const config = {
  // Ni les ressources de Next ni l'optimisation d'images. La racine est
  // listée à part : avec l'i18n, le motif général ne la couvre pas.
  matcher: ['/', '/((?!_next/static|_next/image).*)'],
}
