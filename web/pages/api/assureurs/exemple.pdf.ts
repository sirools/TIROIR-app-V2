import type { NextApiRequest, NextApiResponse } from 'next'
import PDFDocument from 'pdfkit'
import { ASSUREURS_COPY, type AssureursCopy } from '../../../locales/assureurs'
import { formatEur, intlLocale } from '../../../locales'
import { asLocale, type Locale } from '../../../lib/localeRouting'
import { SAMPLE_MACHINES, sampleTotal } from '../../../lib/insurers'

// GET /api/assureurs/exemple.pdf?lang=fr — l'exemple reconstitué de rapport
// de sinistre de la page /assureurs, en PDF. Données FICTIVES
// (lib/insurers.ts), aucune lecture en base : public et sans connexion.
// Mêmes teintes que l'export PDF des partages (api/shares/[token]/export.pdf).

// pdfkit lit ses polices AFM depuis le paquet : runtime Node, et tracing des
// fichiers (next.config.js, outputFileTracingIncludes).
export const config = { runtime: 'nodejs' }

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' })
  }
  const locale = asLocale(typeof req.query.lang === 'string' ? req.query.lang : 'fr')
  const pdf = await buildSamplePdf(ASSUREURS_COPY[locale], locale)
  res.setHeader('Content-Type', 'application/pdf')
  res.setHeader('Content-Disposition', 'inline; filename="tiroir-exemple-rapport-de-sinistre.pdf"')
  res.setHeader('Cache-Control', 'public, max-age=3600')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.status(200).send(pdf)
}

// Les polices standard de pdfkit (WinAnsi) n'ont pas les espaces fines
// insécables qu'Intl met dans les nombres : espace simple à la place.
const plain = (s: string) => s.replace(/[  ]/g, ' ')

function buildSamplePdf(t: AssureursCopy, locale: Locale): Promise<Buffer> {
  const r = t.rapport
  const date = (iso: string) => plain(new Date(`${iso}T12:00:00Z`).toLocaleDateString(intlLocale(locale), { timeZone: 'UTC' }))
  const eur = (n: number) => plain(formatEur(n, locale))

  const doc = new PDFDocument({ size: 'A4', margin: 40, info: { Title: `${r.titreDoc} — ${r.exemple}`, Author: 'Tiroir' } })
  const chunks: Buffer[] = []
  doc.on('data', (c: Buffer) => chunks.push(c))
  const done = new Promise<Buffer>(resolve => doc.on('end', () => resolve(Buffer.concat(chunks))))

  const left = doc.page.margins.left
  const width = doc.page.width - left - doc.page.margins.right

  // En-tête
  doc.font('Helvetica-Bold').fontSize(20).fillColor('#4a3527').text(`${r.titreDoc} — ${r.exemple}`, left, 40)
  doc.moveDown(0.3)
  // Bandeau « exemple reconstitué », impossible à manquer.
  const bandY = doc.y
  doc.rect(left, bandY, width, 26).fill('#e7d9c5')
  doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#4a3527')
    .text(r.avertissement, left + 10, bandY + 8, { width: width - 20, lineBreak: false, ellipsis: true })
  doc.y = bandY + 38

  doc.font('Helvetica').fontSize(10).fillColor('#8a7355').text(`${r.assure} : `, left, doc.y, { continued: true })
    .fillColor('#33261a').text(r.assureValeur)
  doc.fillColor('#8a7355').text(`${r.sinistre} : `, { continued: true }).fillColor('#33261a').text(r.sinistreValeur)
  doc.fillColor('#8a7355').text(`${r.objets} : `, { continued: true }).fillColor('#33261a').text(String(SAMPLE_MACHINES.length))
  doc.moveDown(0.8)

  // Tableau : photo, objet (et catégorie), état, valeur, date d'enregistrement
  const cols = [
    { label: r.colonnes.photo, w: 70 },
    { label: r.colonnes.objet, w: 165 },
    { label: r.colonnes.etat, w: 95 },
    { label: r.colonnes.valeur, w: 90, right: true },
    { label: r.colonnes.enregistre, w: width - 70 - 165 - 95 - 90, right: true },
  ]
  let y = doc.y
  doc.rect(left, y, width, 22).fill('#efe6da')
  let x = left
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#4a3527')
  for (const c of cols) {
    doc.text(c.label, x + 6, y + 7, { width: c.w - 12, align: c.right ? 'right' : 'left', lineBreak: false })
    x += c.w
  }
  y += 22

  const rowH = 58
  SAMPLE_MACHINES.forEach((m, i) => {
    const copy = r.machines[m.key]
    if (i % 2 === 1) doc.rect(left, y, width, rowH).fill('#faf6f0')
    // Emplacement de la photo : dans un vrai rapport, celle de l'assuré.
    doc.roundedRect(left + 6, y + 6, 58, rowH - 12, 6).lineWidth(0.8).dash(3, { space: 2 }).stroke('#c9b79f').undash()
    doc.font('Helvetica').fontSize(6.5).fillColor('#8a7355')
      .text(r.colonnes.photo, left + 6, y + rowH / 2 - 4, { width: 58, align: 'center', lineBreak: false })
    let cx = left + cols[0].w
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#33261a')
      .text(copy.nom, cx + 6, y + 16, { width: cols[1].w - 12, lineBreak: false, ellipsis: true })
    doc.font('Helvetica').fontSize(8).fillColor('#8a7355')
      .text(copy.categorie, cx + 6, y + 31, { width: cols[1].w - 12, lineBreak: false, ellipsis: true })
    cx += cols[1].w
    doc.font('Helvetica').fontSize(9).fillColor('#33261a')
      .text(copy.etat, cx + 6, y + 23, { width: cols[2].w - 12, lineBreak: false, ellipsis: true })
    cx += cols[2].w
    doc.font('Helvetica-Bold').text(eur(m.value), cx + 6, y + 23, { width: cols[3].w - 12, align: 'right', lineBreak: false })
    cx += cols[3].w
    doc.font('Helvetica').text(date(m.recordedOn), cx + 6, y + 23, { width: cols[4].w - 12, align: 'right', lineBreak: false })
    y += rowH
  })

  // Total
  doc.rect(left, y + 4, width, 24).fill('#e7d9c5')
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#4a3527')
    .text(`${r.total} : ${eur(sampleTotal())}`, left + 6, y + 11, { width: width - 12, align: 'right', lineBreak: false })
  doc.y = y + 44

  doc.font('Helvetica-Oblique').fontSize(9).fillColor('#33261a').text(r.mention, left, doc.y, { width })
  doc.moveDown(0.4)
  doc.font('Helvetica').fontSize(8.5).fillColor('#8a7355').text(r.genere, { width })

  doc.end()
  return done
}
