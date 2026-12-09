// PDF d'un rapport de sinistre (GET /api/insurers/v1/claims/{id}.pdf, et
// copie de l'assuré dans son compte). Mêmes teintes que l'export des
// partages et l'exemple de la page /assureurs.
//
// Photos : la photo de couverture de chaque objet, réduite par Supabase
// (lib/insurersStore.ts, pdfPhotoUrl). pdfkit ne lit que JPEG et PNG :
// une photo HEIC (rare : 4 sur ~1 000 au 09/12/2026) laisse un
// emplacement « photo disponible en ligne ». Budget de temps et de
// poids : au-delà, les photos suivantes laissent le même emplacement.
import PDFDocument from 'pdfkit'
import { DISCLAIMER, type ClaimJson, type LossType, type PdfContext } from './insurersApi'

export const LOSS_LABEL_FR: Record<LossType, string> = {
  fire: 'Incendie',
  water: 'Dégât des eaux',
  theft: 'Vol',
  other: 'Autre',
}

const SOURCE_LABEL_FR = { owner: 'estimation de l’assuré', tiroir: 'estimation Tiroir' } as const

const C = { ink: '#33261a', title: '#4a3527', muted: '#8a7355', head: '#efe6da', band: '#e7d9c5', zebra: '#faf6f0', line: '#c9b79f' }

// Les polices standard de pdfkit (WinAnsi) n'ont pas les espaces fines d'Intl.
const plain = (s: string) => s.replace(/[  ]/g, ' ')
const money = (n: number, currency: string) => {
  try {
    return plain(new Intl.NumberFormat('fr-FR', { style: 'currency', currency, maximumFractionDigits: 2 }).format(n))
  } catch {
    return `${plain(n.toLocaleString('fr-FR'))} ${currency}`
  }
}
const dateFr = (iso: string) => plain(new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso)
  .toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' }))

export type PhotoLoader = (item: ClaimJson['items'][number], index: number) => Promise<Buffer | null>

const isJpeg = (b: Buffer) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8
const isPng = (b: Buffer) => b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))

/** Télécharge une image (JPEG ou PNG seulement), avec délai et taille maximale. */
export async function fetchImage(url: string, timeoutMs = 8000, maxBytes = 3_000_000): Promise<Buffer | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) })
    if (!res.ok) return null
    const buf = Buffer.from(await res.arrayBuffer())
    return buf.length <= maxBytes && (isJpeg(buf) || isPng(buf)) ? buf : null
  } catch {
    return null
  }
}

/** Charge les photos avec un budget global (temps, poids, parallélisme). */
async function loadPhotos(items: ClaimJson['items'], load: PhotoLoader, budgetMs = 20_000, maxTotal = 40_000_000) {
  const out: (Buffer | null)[] = items.map(() => null)
  const start = Date.now()
  let total = 0
  let next = 0
  async function worker() {
    while (next < items.length && Date.now() - start < budgetMs && total < maxTotal) {
      const i = next++
      const buf = await load(items[i], i).catch(() => null)
      if (buf && total + buf.length <= maxTotal) { out[i] = buf; total += buf.length }
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker))
  return out
}

export async function buildClaimPdf(claim: ClaimJson, ctx: PdfContext, loadPhoto: PhotoLoader, now = new Date()): Promise<Buffer> {
  const photos = await loadPhotos(claim.items, loadPhoto)

  const doc = new PDFDocument({
    size: 'A4', margin: 40, bufferPages: true,
    info: { Title: `Rapport de sinistre ${claim.insurer_ref ?? claim.id}`, Author: 'Tiroir' },
  })
  const chunks: Buffer[] = []
  doc.on('data', (c: Buffer) => chunks.push(c))
  const done = new Promise<Buffer>(resolve => doc.on('end', () => resolve(Buffer.concat(chunks))))

  const left = doc.page.margins.left
  const width = doc.page.width - left - doc.page.margins.right
  const bottom = () => doc.page.height - doc.page.margins.bottom - 20

  const disclaimerBand = (y: number) => {
    doc.rect(left, y, width, 24).fill(C.band)
    doc.font('Helvetica-Bold').fontSize(9).fillColor(C.title)
      .text(DISCLAIMER, left + 10, y + 8, { width: width - 20, lineBreak: false, ellipsis: true })
    return y + 34
  }

  // En-tête
  doc.font('Helvetica-Bold').fontSize(20).fillColor(C.title).text('Rapport de sinistre', left, 40)
  doc.moveDown(0.3)
  doc.y = disclaimerBand(doc.y)

  const field = (label: string, value: string | null) => {
    if (!value) return
    doc.font('Helvetica').fontSize(10).fillColor(C.muted).text(`${label} : `, left, doc.y, { continued: true, width })
      .fillColor(C.ink).text(value)
  }
  field('Assureur', ctx.insurerName)
  field('Assuré', ctx.policyholderName)
  field('N° de contrat', ctx.policyRef)
  field('N° de dossier', claim.insurer_ref)
  field('Sinistre', `${LOSS_LABEL_FR[claim.loss_type]}, le ${dateFr(claim.loss_date)}`)
  field('Objets déclarés perdus', String(claim.items.length))
  if (claim.loss_note) field('Note de l’assureur', claim.loss_note)
  doc.moveDown(0.8)

  // Tableau
  const cols = [
    { label: 'Photo', w: 66 },
    { label: 'Objet', w: 170 },
    { label: 'État', w: 82 },
    { label: 'Qté', w: 30, right: true },
    { label: 'Valeur estimée', w: 82, right: true },
    { label: 'Enregistré le', w: width - 66 - 170 - 82 - 30 - 82, right: true },
  ]
  const header = () => {
    const y = doc.y
    doc.rect(left, y, width, 22).fill(C.head)
    let x = left
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor(C.title)
    for (const c of cols) {
      doc.text(c.label, x + 5, y + 7, { width: c.w - 10, align: c.right ? 'right' : 'left', lineBreak: false })
      x += c.w
    }
    doc.y = y + 22
  }
  header()

  const rowH = 62
  claim.items.forEach((item, i) => {
    if (doc.y + rowH > bottom()) { doc.addPage(); doc.y = doc.page.margins.top; header() }
    const y = doc.y
    if (i % 2 === 1) doc.rect(left, y, width, rowH).fill(C.zebra)
    const photo = photos[i]
    const px = left + 5, py = y + 5, ps = rowH - 10
    let drawn = false
    if (photo) {
      try { doc.image(photo, px, py, { fit: [ps, ps], align: 'center', valign: 'center' }); drawn = true } catch { /* image illisible */ }
    }
    if (!drawn) {
      doc.roundedRect(px, py, ps, ps, 5).lineWidth(0.7).dash(3, { space: 2 }).stroke(C.line).undash()
      doc.font('Helvetica').fontSize(6).fillColor(C.muted)
        .text(item.photos.length ? 'Photo disponible en ligne' : 'Pas de photo', px + 3, py + ps / 2 - 7, { width: ps - 6, align: 'center' })
    }
    let x = left + cols[0].w
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor(C.ink)
      .text(item.name, x + 5, y + 14, { width: cols[1].w - 10, height: 24, ellipsis: true })
    if (item.category) {
      doc.font('Helvetica').fontSize(7.5).fillColor(C.muted)
        .text(item.category, x + 5, y + 40, { width: cols[1].w - 10, lineBreak: false, ellipsis: true })
    }
    x += cols[1].w
    doc.font('Helvetica').fontSize(8.5).fillColor(C.ink)
      .text(item.condition ?? '—', x + 5, y + 24, { width: cols[2].w - 10, height: 24, ellipsis: true })
    x += cols[2].w
    doc.text(String(item.quantity), x + 5, y + 24, { width: cols[3].w - 10, align: 'right', lineBreak: false })
    x += cols[3].w
    const v = item.estimated_value
    if (v) {
      doc.font('Helvetica-Bold').text(money(v.total, v.currency), x + 5, y + 20, { width: cols[4].w - 10, align: 'right', lineBreak: false })
      doc.font('Helvetica').fontSize(6.5).fillColor(C.muted)
        .text(SOURCE_LABEL_FR[v.source], x + 5, y + 33, { width: cols[4].w - 10, align: 'right', lineBreak: false })
    } else {
      doc.text('—', x + 5, y + 24, { width: cols[4].w - 10, align: 'right', lineBreak: false })
    }
    x += cols[4].w
    doc.font('Helvetica').fontSize(8.5).fillColor(C.ink)
      .text(dateFr(item.recorded_at), x + 5, y + 24, { width: cols[5].w - 10, align: 'right', lineBreak: false })
    doc.y = y + rowH
  })

  // Totaux, par devise
  const totals = claim.total_estimated_value
  const totalsH = 24 * Math.max(1, totals.length) + 4
  if (doc.y + totalsH + 90 > bottom()) { doc.addPage(); doc.y = doc.page.margins.top }
  let y = doc.y + 4
  for (const t of totals.length ? totals : [null]) {
    doc.rect(left, y, width, 22).fill(C.band)
    doc.font('Helvetica-Bold').fontSize(10).fillColor(C.title)
      .text(t ? `Valeur totale estimée : ${money(t.amount, t.currency)}` : 'Aucune valeur estimée',
        left + 6, y + 7, { width: width - 12, align: 'right', lineBreak: false })
    y += 24
  }
  doc.y = y + 10
  doc.y = disclaimerBand(doc.y)
  doc.font('Helvetica').fontSize(8).fillColor(C.muted).text(
    'Rapport établi par Tiroir à partir de l’inventaire de l’assuré, avec son accord. « Enregistré le » : date '
    + 'à laquelle l’objet a été ajouté à l’inventaire Tiroir.',
    left, doc.y, { width },
  )

  // Pied de page : référence et pagination
  const range = doc.bufferedPageRange()
  for (let p = range.start; p < range.start + range.count; p++) {
    doc.switchToPage(p)
    // Écrire sous la marge basse sans que pdfkit n'ajoute de page.
    const marginBottom = doc.page.margins.bottom
    doc.page.margins.bottom = 0
    doc.font('Helvetica').fontSize(7).fillColor(C.muted).text(
      `Rapport ${claim.id} · créé le ${dateFr(claim.created_at)} · édité le ${dateFr(now.toISOString())} · page ${p - range.start + 1}/${range.count}`,
      left, doc.page.height - marginBottom + 8, { width, align: 'right', lineBreak: false },
    )
    doc.page.margins.bottom = marginBottom
  }

  doc.end()
  return done
}
