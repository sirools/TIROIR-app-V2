// PDF d'une facture (ou d'un avoir) de vente, depuis son contenu figé
// (saleInvoice.ts). En français : c'est la langue de la comptabilité du
// vendeur. pdfkit, polices standard (Helvetica, jeu WinAnsi : accents, €).
import PDFDocument from 'pdfkit'
import type { InvoiceContent } from './saleInvoice'

export const euros = (cents: number) =>
  `${(cents / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`.replace(/\u202f|\u00a0/g, ' ')

const frDate = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric' })

export function saleInvoicePdf(c: InvoiceContent): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: `${c.kind === 'avoir' ? 'Avoir' : 'Facture'} ${c.number ?? ''}`, Author: c.seller.legalName } })
    const chunks: Buffer[] = []
    doc.on('data', (b: Buffer) => chunks.push(b))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)

    const left = 50, right = 545, width = right - left
    const ink = '#1f1a14', muted = '#6b6259'

    // En-tête : vendeur à gauche, titre à droite.
    doc.fillColor(ink).font('Helvetica-Bold').fontSize(13).text(c.seller.legalName, left, 50, { width: 280 })
    doc.font('Helvetica').fontSize(9.5).fillColor(muted)
    for (const l of c.seller.address) doc.text(l, { width: 280 })
    doc.text(`${c.seller.siret.length === 14 ? 'SIRET' : 'SIREN'} : ${c.seller.siret}`, { width: 280 })
    if (c.seller.vatNumber) doc.text(`N° TVA intracommunautaire : ${c.seller.vatNumber}`, { width: 280 })
    const sellerBottom = doc.y

    doc.fillColor(ink).font('Helvetica-Bold').fontSize(20).text(c.kind === 'avoir' ? 'AVOIR' : 'FACTURE', 340, 50, { width: 205, align: 'right' })
    doc.font('Helvetica').fontSize(9.5).fillColor(muted)
    doc.text(`N° ${c.number ?? '—'}`, 340, doc.y + 2, { width: 205, align: 'right' })
    doc.text(`Date : ${frDate(c.issuedAt)}`, { width: 205, align: 'right' })
    doc.text(`Date de la vente : ${frDate(c.saleDate)}`, { width: 205, align: 'right' })
    if (c.credits) doc.text(`Annule la facture n° ${c.credits.number}`, { width: 205, align: 'right' })

    // Acheteur.
    let y = Math.max(sellerBottom, doc.y) + 24
    doc.fillColor(muted).font('Helvetica').fontSize(8.5).text('FACTURÉ À', 340, y, { width: 205 })
    doc.fillColor(ink).font('Helvetica-Bold').fontSize(10.5).text(c.buyer.name, 340, doc.y + 2, { width: 205 })
    doc.font('Helvetica').fontSize(9.5).fillColor(ink)
    for (const l of c.buyer.address) doc.text(l, { width: 205 })
    if (c.buyer.companyLine) doc.text(c.buyer.companyLine, { width: 205 })
    if (c.buyer.vatNumber) doc.text(`N° TVA : ${c.buyer.vatNumber}`, { width: 205 })

    // Tableau des lignes.
    y = doc.y + 28
    const cols = c.regime === 'tva'
      ? [
          { label: 'Désignation', w: 215, align: 'left' as const },
          { label: 'Qté', w: 35, align: 'right' as const },
          { label: 'PU HT', w: 75, align: 'right' as const },
          { label: 'TVA', w: 45, align: 'right' as const },
          { label: 'Total HT', w: 125, align: 'right' as const },
        ]
      : [
          { label: 'Désignation', w: 300, align: 'left' as const },
          { label: 'Qté', w: 45, align: 'right' as const },
          { label: 'Prix unitaire', w: 75, align: 'right' as const },
          { label: 'Total', w: 75, align: 'right' as const },
        ]
    const row = (cells: string[], bold = false) => {
      let x = left
      const top = y
      let bottom = y
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9.5).fillColor(ink)
      cells.forEach((cell, i) => {
        doc.text(cell, x + 4, top, { width: cols[i].w - 8, align: cols[i].align })
        bottom = Math.max(bottom, doc.y)
        x += cols[i].w
      })
      y = bottom + 6
    }
    doc.rect(left, y - 4, width, 20).fill('#f3ede4')
    row(cols.map(col => col.label), true)
    for (const l of c.lines) {
      row(c.regime === 'tva'
        ? [l.label, String(l.qty), euros(l.unitHtCents), `${l.vatRateBps / 100} %`, euros(l.htCents)]
        : [l.label, String(l.qty), euros(l.ttcCents), euros(l.ttcCents)])
      doc.moveTo(left, y - 3).lineTo(right, y - 3).lineWidth(0.5).strokeColor('#e2d9cc').stroke()
    }

    // Totaux.
    y += 8
    const total = (label: string, value: string, strong = false) => {
      doc.font(strong ? 'Helvetica-Bold' : 'Helvetica').fontSize(strong ? 11 : 9.5).fillColor(ink)
      doc.text(label, 330, y, { width: 120, align: 'right' })
      doc.text(value, 450, y, { width: 95, align: 'right' })
      y = doc.y + 4
    }
    if (c.regime === 'tva') {
      total('Total HT', euros(c.totals.htCents))
      total('TVA 20 %', euros(c.totals.vatCents))
      total(c.kind === 'avoir' ? 'Total TTC remboursé' : 'Total TTC', euros(c.totals.ttcCents), true)
    } else {
      total(c.kind === 'avoir' ? 'Total remboursé' : 'Total', euros(c.totals.ttcCents), true)
    }
    if (c.kind === 'facture') total('Payé', euros(c.totals.ttcCents))
    if (c.kind === 'facture') total('Reste à payer', euros(0))

    // Mentions.
    y += 18
    doc.font('Helvetica').fontSize(8.5).fillColor(muted)
    for (const m of c.mentions) {
      doc.text(m, left, y, { width })
      y = doc.y + 3
    }
    doc.end()
  })
}
