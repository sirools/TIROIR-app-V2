// « Modifier les photos » : bouton réservé au propriétaire, puis une fenêtre
// avec les photos de la fiche de l'objet — réordonner, choisir la
// couverture, retirer — et l'ajout de photos (glisser-déposer, ou galerie et
// appareil photo sur téléphone). Les photos sont réduites dans le navigateur
// (1200 px, copie HD pour le zoom des abonnés) puis envoyées dans le dossier
// de l'objet ; /api/objects/photos enregistre. Les pages de vente lisent les
// photos de l'objet : à la fermeture, la page se recharge.
import { useEffect, useRef, useState, type DragEvent } from 'react'
import { useRouter } from 'next/router'
import { ArrowLeft, ArrowRight, ImagePlus, Star, Trash2, X } from 'lucide-react'
import { fill, useCopy } from '../../locales'
import { supabase } from '../../lib/supabase'
import { MAX_FILE_BYTES, PHOTO_EDGE, PHOTO_QUALITY, ZOOM_EDGE, fitWithin, newPhotoPath, zoomPathOf } from '../../lib/objectPhotos'
import s from './photoEditor.module.css'

type Photo = { id: string; url: string }
type Info = { photos: Photo[]; limit: number | null; zoom: boolean; locked: boolean; room: number }
type ErrorKey = 'load' | 'save' | 'upload' | 'type' | 'size' | 'limit' | 'locked' | 'last'

async function toJpeg(file: File, edge: number): Promise<{ blob: Blob; width: number } | null> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions)
  const size = fitWithin(bitmap.width, bitmap.height, edge)
  const canvas = document.createElement('canvas')
  canvas.width = size.width; canvas.height = size.height
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, size.width, size.height)
  const source = Math.max(bitmap.width, bitmap.height)
  bitmap.close()
  const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/jpeg', PHOTO_QUALITY))
  return blob ? { blob, width: source } : null
}

export default function PhotoEditor({ objectId, label }: { objectId: string; label?: string }) {
  const { t: { photos: t } } = useCopy()
  const router = useRouter()
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [info, setInfo] = useState<Info | null>(null)
  const [busy, setBusy] = useState<null | 'load' | 'upload' | 'save'>(null)
  const [error, setError] = useState<ErrorKey | null>(null)
  const [changed, setChanged] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [over, setOver] = useState(false)

  async function call(method: 'GET' | 'POST', body?: Record<string, unknown>) {
    const res = await fetch(method === 'GET' ? `/api/objects/photos?objectId=${objectId}` : '/api/objects/photos', {
      method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify({ objectId, ...body }) : undefined,
    })
    const data = await res.json().catch(() => ({})) as Info & { error?: string }
    if (!res.ok) throw new Error(data.error ?? 'save')
    setInfo(data)
    return data
  }

  async function open() {
    setError(null); setChanged(false)
    dialog.current?.showModal()
    setBusy('load')
    try { await call('GET') } catch { setError('load') }
    setBusy(null)
  }
  function close() {
    dialog.current?.close()
  }
  useEffect(() => {
    const d = dialog.current
    if (!d) return
    const onClick = (e: MouseEvent) => { if (e.target === d) d.close() }
    const onClose = () => { if (changedRef.current) void router.replace(router.asPath, undefined, { scroll: false }) }
    d.addEventListener('click', onClick)
    d.addEventListener('close', onClose)
    return () => { d.removeEventListener('click', onClick); d.removeEventListener('close', onClose) }
  }, [router])
  const changedRef = useRef(false)
  changedRef.current = changed

  const fail = (e: unknown, fallback: ErrorKey) => {
    const code = (e as Error).message
    setError(code === 'LIMIT' ? 'limit' : code === 'LOCKED' ? 'locked' : code === 'LAST' ? 'last' : fallback)
  }

  async function add(files: File[]) {
    if (!info || busy) return
    setError(null)
    const images = files.filter(f => f.type.startsWith('image/'))
    if (images.length < files.length) setError('type')
    if (images.some(f => f.size > MAX_FILE_BYTES)) { setError('size'); return }
    const take = images.slice(0, info.room)
    if (images.length > take.length) setError('limit')
    if (!take.length) return
    setBusy('upload'); setProgress({ done: 0, total: take.length })
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error('upload')
      const at = Date.now()
      const paths: { path: string; zoom: boolean }[] = []
      for (const [n, file] of take.entries()) {
        const photo = await toJpeg(file, PHOTO_EDGE)
        if (!photo) throw new Error('upload')
        const path = newPhotoPath(user.id, objectId, at, n)
        const up = await supabase.storage.from('object-images').upload(path, photo.blob, { contentType: 'image/jpeg', upsert: false })
        if (up.error) throw new Error('upload')
        // Copie HD (abonnés) : en plus, sans jamais faire échouer l'ajout.
        let zoom = false
        if (info.zoom && photo.width > PHOTO_EDGE) {
          const hd = await toJpeg(file, ZOOM_EDGE).catch(() => null)
          if (hd) zoom = !(await supabase.storage.from('object-images').upload(zoomPathOf(path), hd.blob, { contentType: 'image/jpeg', upsert: false })).error
        }
        paths.push({ path, zoom })
        setProgress({ done: n + 1, total: take.length })
      }
      await call('POST', { action: 'add', paths })
      setChanged(true)
    } catch (e) { fail(e, 'upload') }
    setBusy(null); setProgress(null)
    if (input.current) input.current.value = ''
  }

  async function reorder(ids: string[]) {
    setBusy('save'); setError(null)
    try { await call('POST', { action: 'order', ids }); setChanged(true) } catch (e) { fail(e, 'save') }
    setBusy(null)
  }
  const move = (i: number, to: number) => {
    if (!info) return
    const ids = info.photos.map(p => p.id)
    const [id] = ids.splice(i, 1)
    ids.splice(to, 0, id)
    void reorder(ids)
  }
  async function remove(id: string) {
    if (!window.confirm(t.removeConfirm)) return
    setBusy('save'); setError(null)
    try { await call('POST', { action: 'remove', id }); setChanged(true) } catch (e) { fail(e, 'save') }
    setBusy(null)
  }

  function drop(e: DragEvent) {
    e.preventDefault(); setOver(false)
    void add(Array.from(e.dataTransfer.files))
  }

  const photos = info?.photos ?? []
  const room = info?.room ?? 0
  return (
    <>
      <button type="button" className="ghost-btn compact" onClick={open} aria-haspopup="dialog">
        <ImagePlus size={18} aria-hidden="true" /> {label ?? t.edit}
      </button>
      <dialog ref={dialog} className={s.dialog} aria-labelledby={`photos-${objectId}`}>
        <div className={s.panel}>
          <button type="button" className={s.close} onClick={close} aria-label={t.close}><X size={20} aria-hidden="true" /></button>
          <h2 id={`photos-${objectId}`} className={s.title}>{t.title}</h2>
          <p className={s.text}>{t.intro}</p>

          {busy === 'load' && !info && <p className={s.text} role="status">{t.loading}</p>}

          {info && (
            <>
              <ol className={s.grid} aria-label={t.title}>
                {photos.map((p, i) => (
                  <li key={p.id} className={s.item}>
                    <div className={s.thumb}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.url} alt={fill(t.photoAlt, { n: i + 1 })} />
                      {i === 0 && <span className={s.cover}><Star size={12} aria-hidden="true" /> {t.cover}</span>}
                    </div>
                    <div className={s.tools}>
                      <button type="button" className={s.tool} disabled={busy !== null || i === 0} onClick={() => move(i, i - 1)} aria-label={fill(t.before, { n: i + 1 })}><ArrowLeft size={16} aria-hidden="true" /></button>
                      <button type="button" className={s.tool} disabled={busy !== null || i === 0} onClick={() => move(i, 0)} aria-label={fill(t.makeCover, { n: i + 1 })}><Star size={16} aria-hidden="true" /></button>
                      <button type="button" className={s.tool} disabled={busy !== null || i === photos.length - 1} onClick={() => move(i, i + 1)} aria-label={fill(t.after, { n: i + 1 })}><ArrowRight size={16} aria-hidden="true" /></button>
                      {!info.locked && photos.length > 1 && (
                        <button type="button" className={`${s.tool} ${s.danger}`} disabled={busy !== null} onClick={() => remove(p.id)} aria-label={fill(t.remove, { n: i + 1 })}><Trash2 size={16} aria-hidden="true" /></button>
                      )}
                    </div>
                  </li>
                ))}
              </ol>

              {info.locked && <p className="notice notice-info">{t.locked}</p>}

              {room > 0 ? (
                <label
                  className={`${s.drop}${over ? ` ${s.over}` : ''}`}
                  onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={drop}
                >
                  <ImagePlus size={22} aria-hidden="true" />
                  <span className={s.dropTitle}>{t.add}</span>
                  <span className={s.dropHint}>{info.limit === null ? t.addHint : fill(t.addHintFree, { n: room, max: info.limit })}</span>
                  <input ref={input} type="file" accept="image/*" multiple className={s.file} disabled={busy !== null}
                    onChange={e => void add(Array.from(e.target.files ?? []))} />
                </label>
              ) : (
                <p className="notice notice-info">{fill(t.full, { max: info.limit ?? 0 })}</p>
              )}
            </>
          )}

          <div role="status" className={s.status}>{progress && fill(t.uploading, { done: progress.done, total: progress.total })}{busy === 'save' && t.saving}</div>
          <div role="alert">{error && <p className="notice notice-error">{t.errors[error]}</p>}</div>

          <div className={s.actions}>
            <button type="button" className="primary-btn" onClick={close} disabled={busy === 'upload'}>{t.done}</button>
          </div>
        </div>
      </dialog>
    </>
  )
}
