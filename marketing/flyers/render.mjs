// Tire les PDF d'impression et les aperçus PNG des pages écrites par build.py.
//   node marketing/flyers/render.mjs
// Sorties : out/pdf/NN-slug.pdf (A6 + 3 mm de fonds perdus, 111 × 154 mm),
//           out/pdf/planche-serie.pdf (A2), out/png/*.png (aperçus),
//           out/pdf/serie-complete.pdf (les flyers à la suite, une page chacun ;
//           demande pdfunite, de poppler-utils).
import { createRequire } from 'node:module'
import { readdirSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

// Playwright est installé globalement : on le charge par require.
const { chromium } = createRequire(import.meta.url)('playwright')

const ici = dirname(fileURLToPath(import.meta.url))
const html = join(ici, 'out', 'html')
const pdf = join(ici, 'out', 'pdf')
const png = join(ici, 'out', 'png')
mkdirSync(pdf, { recursive: true })
mkdirSync(png, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage({ deviceScaleFactor: 2 })
for (const f of readdirSync(html).filter((n) => n.endsWith('.html')).sort()) {
  const nom = f.replace(/\.html$/, '')
  const planche = nom === 'planche-serie'
  await page.goto(pathToFileURL(join(html, f)).href)
  await page.evaluate(() => document.fonts.ready)
  await page.pdf({
    path: join(pdf, `${nom}.pdf`),
    preferCSSPageSize: true,
    printBackground: true,
  })
  // Aperçu : la page entière pour la planche, le flyer (fonds perdus compris) sinon.
  const cible = planche ? page : page.locator('.flyer')
  await page.setViewportSize(planche ? { width: 1588, height: 2246 } : { width: 420, height: 584 })
  await cible.screenshot({ path: join(png, `${nom}.png`), fullPage: planche || undefined })
  console.log('✓', nom)
}
await browser.close()

// Toute la série dans un seul PDF, un flyer par page, dans l'ordre des numéros.
const flyers = readdirSync(pdf).filter((n) => /^\d+-.+\.pdf$/.test(n)).sort().map((n) => join(pdf, n))
execFileSync('pdfunite', [...flyers, join(pdf, 'serie-complete.pdf')])
console.log('✓ serie-complete (' + flyers.length + ' pages)')
