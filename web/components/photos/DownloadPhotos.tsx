// Fiche d'un objet › toutes ses photos d'un coup (lib/downloadPhotos.ts).
import { useState } from 'react'
import { savePhotos } from '../../lib/downloadPhotos'
import { slug } from '../../lib/listing'
import { fill, useCopy } from '../../locales'

export default function DownloadPhotos({ title, photos }: { title: string; photos: { full: string }[] }) {
  const { t: { inventory: { object: t } } } = useCopy()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  if (!photos.length) return null

  async function save() {
    setBusy(true); setFailed(false)
    try { await savePhotos(photos, `${slug(title)}-photos`) } catch { setFailed(true) }
    setBusy(false)
  }

  return (
    <div className="download">
      <button type="button" disabled={busy} aria-busy={busy} onClick={save}>
        {busy ? t.photosBusy : photos.length === 1 ? t.photosDownloadOne : fill(t.photosDownload, { n: photos.length })}
      </button>
      <div role="alert">{failed && <p className="notice notice-error">{t.photosFailed}</p>}</div>
      <style jsx>{`
        .download { margin-top: 10px; }
        button { width: 100%; min-height: 44px; padding: 0 16px; border: 1.5px solid var(--border); border-radius: 10px; background: var(--white); color: var(--ink); font: inherit; font-size: 15px; font-weight: 600; cursor: pointer; }
        button:disabled { opacity: 0.6; cursor: default; }
        button:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
      `}</style>
    </div>
  )
}
