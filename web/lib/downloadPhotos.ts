// lib/downloadPhotos.ts — toutes les photos d'un objet (ou d'un lot) d'un
// coup, depuis le navigateur : une archive ZIP (lib/zipStore.ts), ou la
// feuille de partage du téléphone (« Enregistrer les images »), plus simple
// qu'une archive sur iPhone. Rien ne passe par le serveur de Tiroir.
import { uniqueNames, zipStore, type ZipEntry } from './zipStore'

type Photo = { full: string }
type Group = { folder: string; photos: Photo[] }

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic' }

async function fetchPhotos(groups: Group[]): Promise<{ name: string; blob: Blob }[]> {
  const out: { name: string; blob: Blob }[] = []
  for (const g of groups) {
    for (let i = 0; i < g.photos.length; i++) {
      const res = await fetch(g.photos[i].full)
      if (!res.ok) throw new Error(`photo ${res.status}`)
      const blob = await res.blob()
      // Numéro sur deux chiffres : l'ordre des photos tient au tri par nom.
      const file = `photo-${String(i + 1).padStart(2, '0')}.${EXT[blob.type] ?? 'jpg'}`
      out.push({ name: groups.length > 1 ? `${g.folder}/${file}` : file, blob })
    }
  }
  return out
}

async function saveZip(files: { name: string; blob: Blob }[], fileName: string) {
  const names = uniqueNames(files.map(f => f.name))
  const entries: ZipEntry[] = []
  for (let i = 0; i < files.length; i++) entries.push({ name: names[i], data: new Uint8Array(await files[i].blob.arrayBuffer()) })
  const url = URL.createObjectURL(new Blob([zipStore(entries) as BlobPart], { type: 'application/zip' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `${fileName}.zip`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** Télécharge les photos et les réunit dans une archive. */
export async function downloadPhotos(groups: Group[], fileName: string) {
  await saveZip(await fetchPhotos(groups), fileName)
}

/** Sur téléphone : la feuille de partage avec toutes les images. Ailleurs, ou si elle est refusée : l'archive. */
export async function savePhotos(photos: Photo[], fileName: string) {
  const files = await fetchPhotos([{ folder: fileName, photos }])
  if (window.matchMedia?.('(pointer: coarse)').matches && typeof navigator.canShare === 'function') {
    const images = files.map(f => new File([f.blob], f.name, { type: f.blob.type || 'image/jpeg' }))
    if (navigator.canShare({ files: images })) {
      try { await navigator.share({ files: images }); return } catch (e) {
        if ((e as { name?: string })?.name === 'AbortError') return
      }
    }
  }
  await saveZip(files, fileName)
}
