// « Fais voir ton annonce » : le vendeur partage sa page de vente sur la
// Toile — Facebook, WhatsApp, le lien à coller partout, et les autres applis
// du téléphone. Le lien montre l'annonce (photo, prix, offre), jamais
// l'adresse du vendeur ni le reste de son tiroir. Aperçu : balises de la
// page (PreviewTags, /api/og/vente).
import { useEffect, useState } from 'react'
import { fill, useCopy } from '../../locales'
import PartnerButton from './PartnerButton'
import { emailShareUrl, facebookShareUrl, smsShareUrl, whatsappShareUrl } from './partners'

/**
 * `collection` : tout un partage (pages/s/[token].tsx), pas une seule annonce.
 * `piece` : un objet d'un partage (pages/s/[token]/[objectId].tsx), par son propriétaire ou un visiteur.
 */
export default function ShareOut({ url, title, variant = 'annonce' }: { url: string; title: string; variant?: 'annonce' | 'collection' | 'piece' }) {
  const { t: { shareOut: all } } = useCopy()
  const t = variant === 'collection' ? { ...all, ...all.collection } : variant === 'piece' ? { ...all, ...all.piece } : all
  const [copied, setCopied] = useState(false)
  const [native, setNative] = useState(false)
  const [failed, setFailed] = useState(false)
  // Toujours une adresse complète : un lien relatif ne marche pas hors du site.
  const [href, setHref] = useState(url)
  useEffect(() => {
    setNative(typeof navigator !== 'undefined' && typeof navigator.share === 'function')
    if (url.startsWith('/')) setHref(window.location.origin + url)
  }, [url])
  url = href
  const text = fill(t.text, { title })

  async function copy() {
    setFailed(false)
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2500) } catch { setFailed(true) }
  }
  async function more() {
    try { await navigator.share({ title, text, url }) } catch { /* annulé */ }
  }

  return (
    <section className="share-out" aria-labelledby="share-out-title">
      <h2 id="share-out-title">{t.title}</h2>
      <p className="hint">{t.hint}</p>
      <div className="grid">
        <PartnerButton partner="facebook" href={facebookShareUrl(url)} newWindowLabel={t.newWindow}>Facebook</PartnerButton>
        <PartnerButton partner="whatsapp" href={whatsappShareUrl(text, url)} newWindowLabel={t.newWindow}>WhatsApp</PartnerButton>
        <PartnerButton partner="sms" href={smsShareUrl(text, url)} app>{t.sms}</PartnerButton>
        <PartnerButton partner="email" href={emailShareUrl(text, text, url)} app>{t.email}</PartnerButton>
        <PartnerButton partner="lien" onClick={copy}>{copied ? t.copied : t.copy}</PartnerButton>
        {native && <PartnerButton partner="autre" onClick={more}>{t.more}</PartnerButton>}
      </div>
      {failed && <p className="notice notice-error copy-failed" role="alert">{t.copyFailed} <span className="url">{url}</span></p>}
      <p className="safe" role="status" aria-live="polite">{copied ? t.copiedHint : t.safe}</p>
      <style jsx>{`
        .share-out { margin: 0; }
        h2 { margin: 0 0 4px; font-size: var(--text-md); }
        .copy-failed { margin: 12px 0 0; }
        .url { user-select: all; overflow-wrap: anywhere; font-weight: 600; }
        .hint { margin: 0 0 14px; color: var(--muted); font-size: 14px; line-height: 1.45; }
        .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
        .grid :global(.partner-btn) { width: 100%; }
        .safe { margin: 12px 0 0; font-size: 13px; color: var(--muted); }
      `}</style>
    </section>
  )
}
