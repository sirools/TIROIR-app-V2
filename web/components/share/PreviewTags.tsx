// Balises Open Graph et Twitter d'une page de vente : ce que Facebook,
// WhatsApp ou Messenger affichent quand on colle le lien (lib/linkPreview.ts).
import { OG_IMAGE, type LinkPreview } from '../../lib/linkPreview'

export default function PreviewTags({ title, preview, imageAlt }: { title: string; preview?: LinkPreview | null; imageAlt: string }) {
  if (!preview) return null
  return (
    <>
      <meta property="og:type" content="product" />
      <meta property="og:site_name" content="Tiroir" />
      <meta property="og:title" content={title} />
      <meta property="og:url" content={preview.url} />
      {preview.description && <meta property="og:description" content={preview.description} />}
      {preview.description && <meta name="description" content={preview.description} />}
      {preview.image && <meta property="og:image" content={preview.image} />}
      {preview.image && <meta property="og:image:width" content={String(OG_IMAGE.width)} />}
      {preview.image && <meta property="og:image:height" content={String(OG_IMAGE.height)} />}
      {preview.image && <meta property="og:image:alt" content={imageAlt} />}
      <meta name="twitter:card" content={preview.image ? 'summary_large_image' : 'summary'} />
      <meta name="twitter:title" content={title} />
      {preview.description && <meta name="twitter:description" content={preview.description} />}
      {preview.image && <meta name="twitter:image" content={preview.image} />}
    </>
  )
}
