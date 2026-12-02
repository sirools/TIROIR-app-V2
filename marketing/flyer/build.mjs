// Flyer Tiroir V2 — génère les quatre flyers A5 et la planche A4 deux poses.
//
//   cd marketing/flyer && npm install && node build.mjs
//
// Sorties (dans sortie/) :
//   flyers-A5.pdf          4 pages A5 (joie, clin d'œil, surprise, dodo), prêt à imprimer
//   planche-A4-2poses.pdf  4 pages A4 paysage, deux fois le même flyer, trait de coupe au milieu
//   apercu-<émotion>.png   aperçus écran
//   flyer.html             la page source, pour l'ouvrir dans un navigateur
//
// Couleurs et polices : design/tokens.json, section « flyer ». Textes : textes.mjs.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
import QRCode from 'qrcode'
import { EMOTIONS, accentuer, etapePhoto, etapeRange, etapeRetrouve, vignette, mascotte } from './dessins.mjs'
import { TEXTES } from './textes.mjs'

const ICI = dirname(fileURLToPath(import.meta.url))
const RACINE = join(ICI, '../..')
const SORTIE = join(ICI, 'sortie')
mkdirSync(SORTIE, { recursive: true })

const jetons = JSON.parse(readFileSync(join(RACINE, 'design/tokens.json'), 'utf8')).flyer
const { fond, encre, accent: ACCENTS } = jetons

// QR code noir sur blanc, marge de 4 modules, correction M.
function qr(url) {
  const m = QRCode.create(url, { errorCorrectionLevel: 'M' }).modules
  const n = m.size, q = 4
  let d = ''
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m.get(y, x)) d += `M${x + q} ${y + q}h1v1h-1z`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 2 * q} ${n + 2 * q}" shape-rendering="crispEdges" role="img" aria-label="QR code vers ${url}"><rect width="100%" height="100%" fill="#FFFFFF"/><path d="${d}" fill="#000000"/></svg>`
}

const T = TEXTES
// Chemin relatif : les pages sont écrites dans sortie/.
const police = f => '../polices/' + f

function flyer(emotion) {
  const a = ACCENTS[emotion]
  const ac = s => accentuer(s, a)
  const etapes = [
    [T.etapes[0], etapePhoto()],
    [T.etapes[1], etapeRange()],
    [T.etapes[2], etapeRetrouve()],
  ]
  return `
<section class="flyer" style="--accent:${a}" data-emotion="${emotion}">
  <header class="haut">
    <div class="marque">Tiroir</div>
    <div class="badge">${T.badge}</div>
  </header>

  <h1 class="accroche">${T.accroche}</h1>
  <p class="explication">${T.explication}</p>

  <ol class="etapes">
    ${etapes.map(([e, dessin], i) => `
    <li class="etape">
      <div class="dessin">${ac(dessin)}</div>
      <div class="legende"><span class="num">${i + 1}</span>${e}</div>
    </li>`).join('')}
  </ol>

  <div class="resultat">
    <div class="fiche">
      <div class="exemple">${T.fiche.exemple}</div>
      <div class="fiche-corps">
        <div class="vignette">${ac(vignette())}</div>
        <dl>
          <dt class="nom">${T.fiche.nom}</dt>
          <dd><b>${T.fiche.ouLabel}</b> ${T.fiche.ou}</dd>
          <dd><b>${T.fiche.valeurLabel}</b> ${T.fiche.valeur}</dd>
        </dl>
      </div>
    </div>
    <div class="mascotte">${ac(mascotte(emotion))}</div>
  </div>

  <div class="action">
    <div class="qr">${qr(T.url)}</div>
    <div class="action-texte">
      <div class="cta">${T.cta}</div>
      <div class="cta-sous">${T.ctaSous}</div>
      <div class="plateformes">${T.plateformes}</div>
    </div>
  </div>

  <footer class="pied">
    <span class="site">${T.site}</span>
    <span class="bon">${T.bonAppetit}</span>
  </footer>
</section>`
}

const CSS = `
@font-face { font-family: 'Fredoka'; font-weight: 600; src: url('${police('Fredoka-SemiBold.ttf')}'); }
@font-face { font-family: 'Fredoka'; font-weight: 700; src: url('${police('Fredoka-Bold.ttf')}'); }
@font-face { font-family: 'Patrick Hand'; font-weight: 400; src: url('${police('PatrickHand-Regular.ttf')}'); }
* { box-sizing: border-box; margin: 0; padding: 0; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { background: #ddd; color: ${encre}; }
svg { display: block; width: 100%; height: 100%; }

.flyer {
  width: 148mm; height: 210mm; position: relative; overflow: hidden;
  background: var(--fond, ${fond});
  padding: 11mm 11mm 10mm;
  display: flex; flex-direction: column; gap: 3.7mm;
  font-family: 'Patrick Hand', cursive; font-size: 13pt; line-height: 1.2;
}

.haut { display: flex; justify-content: space-between; align-items: center; }
.marque { font-family: 'Fredoka'; font-weight: 700; font-size: 17pt; letter-spacing: 0.2pt; }
.badge {
  font-family: 'Fredoka'; font-weight: 600; font-size: 11pt;
  background: var(--accent); border: 0.45mm solid ${encre};
  border-radius: 3mm 2mm 3.4mm 1.6mm; padding: 0.6mm 3.2mm; transform: rotate(3deg);
}

.accroche {
  font-family: 'Fredoka'; font-weight: 700; font-size: 44pt; line-height: 0.96;
  letter-spacing: -0.4pt; margin-top: 1mm;
}
.accroche em { font-style: normal; position: relative; white-space: nowrap; }
.accroche em::after {
  content: ''; position: absolute; left: 0; right: 0; bottom: 0.4mm; height: 3.4mm;
  background: var(--accent); border-radius: 2mm 1mm 2.4mm 1mm;
  z-index: -1; transform: rotate(-1deg);
}
.accroche em { z-index: 0; }
.explication { font-size: 15pt; line-height: 1.18; }
.explication u { text-decoration: none; white-space: nowrap; border-bottom: 0.7mm solid var(--accent); }

.etapes { list-style: none; display: grid; grid-template-columns: repeat(3, 1fr); gap: 3mm; margin-top: 0.5mm; }
.etape {
  border: 0.45mm solid ${encre}; border-radius: 4mm 2.5mm 4.5mm 2mm;
  background: #FFFFFF; padding: 1.6mm 1.4mm 2mm; display: flex; flex-direction: column; gap: 1mm;
}
.etape:nth-child(2) { border-radius: 2.5mm 4.5mm 2mm 4mm; }
.etape:nth-child(3) { border-radius: 4.5mm 2mm 4mm 3mm; }
.dessin { height: 31mm; }
.legende { font-family: 'Fredoka'; font-weight: 600; font-size: 11pt; display: flex; align-items: center; gap: 1.4mm; justify-content: center; white-space: nowrap; }
.num {
  display: inline-flex; align-items: center; justify-content: center;
  width: 5.4mm; height: 5.4mm; border-radius: 50%; background: var(--accent);
  border: 0.4mm solid ${encre}; font-size: 10pt; font-weight: 700; flex-shrink: 0;
}

.resultat { display: flex; gap: 3mm; align-items: center; }
.fiche {
  flex: 1; position: relative; border: 0.45mm solid ${encre}; border-radius: 3mm;
  background: #FFFFFF; padding: 3.4mm 3mm 2.4mm;
}
.exemple {
  position: absolute; top: -2.6mm; left: 3mm; background: var(--fond, ${fond});
  font-size: 10pt; padding: 0 1.6mm; border: 0.35mm dashed ${encre}; border-radius: 1.5mm;
}
.fiche-corps { display: flex; gap: 2.6mm; align-items: center; }
.vignette { width: 17mm; height: 16mm; flex-shrink: 0; border: 0.35mm solid ${encre}; border-radius: 2mm; background: ${fond}; }
dl { display: flex; flex-direction: column; gap: 0.4mm; font-size: 12pt; }
dt.nom { font-family: 'Fredoka'; font-weight: 600; font-size: 13pt; }
dd b { font-family: 'Fredoka'; font-weight: 600; font-size: 10.5pt; }
.mascotte { width: 40mm; height: 28mm; flex-shrink: 0; }

.action {
  display: flex; gap: 4mm; align-items: center;
  background: var(--accent); border: 0.5mm solid ${encre}; border-radius: 4mm 3mm 4.5mm 2.5mm;
  padding: 2.6mm;
}
.qr { width: 31mm; height: 31mm; flex-shrink: 0; background: #FFFFFF; border: 0.45mm solid ${encre}; border-radius: 1.5mm; padding: 0.3mm; }
.action-texte { display: flex; flex-direction: column; gap: 1.2mm; }
.cta { font-family: 'Fredoka'; font-weight: 700; font-size: 19pt; line-height: 1.02; }
.cta-sous { font-size: 13pt; line-height: 1.15; }
.plateformes {
  align-self: flex-start; font-family: 'Fredoka'; font-weight: 600; font-size: 10.5pt;
  background: #FFFFFF; border: 0.4mm solid ${encre}; border-radius: 1.5mm; padding: 0.2mm 2mm;
}

.pied { margin-top: auto; display: flex; justify-content: space-between; align-items: baseline; }
.site { font-family: 'Fredoka'; font-weight: 600; font-size: 12.5pt; }
.bon { font-size: 12.5pt; }
`

function page(titre, corps, extraCss = '') {
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><title>${titre}</title>
<style>${CSS}${extraCss}</style></head><body>${corps}</body></html>`
}

// A5 : une page par émotion.
const a5 = page('Flyers Tiroir A5', EMOTIONS.map(flyer).join('\n'), `
@page { size: 148mm 210mm; margin: 0; }
@media screen { body { display: flex; flex-wrap: wrap; gap: 8mm; padding: 8mm; } }
@media print { body { background: none; } .flyer { break-after: page; } }
`)

// A4 paysage, deux poses identiques, fond blanc (imprimante maison) et repères de coupe.
const a4 = page('Planche A4 deux poses', EMOTIONS.map(e => `
<div class="planche">${flyer(e)}${flyer(e)}<i class="coupe haut-c"></i><i class="coupe bas-c"></i></div>`).join('\n'), `
@page { size: 297mm 210mm; margin: 0; }
body { background: none; }
.planche { width: 297mm; height: 210mm; display: flex; position: relative; break-after: page; --fond: #FFFFFF; }
.planche .flyer { flex: none; }
.planche .flyer + .flyer { margin-left: 1mm; }
.coupe { position: absolute; left: 148.5mm; width: 0; height: 5mm; border-left: 0.2mm solid #000; }
.haut-c { top: 0; } .bas-c { bottom: 0; }
`)

writeFileSync(join(SORTIE, 'flyer.html'), a5)
const a4Fichier = join(SORTIE, '.planche.html')
writeFileSync(a4Fichier, a4)

// require (et non import) : trouve aussi un Playwright installé globalement.
const { chromium } = createRequire(import.meta.url)('playwright')
const nav = await chromium.launch()
const p = await nav.newPage()

await p.goto(pathToFileURL(join(SORTIE, 'flyer.html')).href)
await p.evaluate(() => document.fonts.ready)
await p.pdf({ path: join(SORTIE, 'flyers-A5.pdf'), width: '148mm', height: '210mm', printBackground: true, preferCSSPageSize: true })

// Vérifie que rien ne déborde du format.
const debords = await p.evaluate(() => [...document.querySelectorAll('.flyer')].map(f => {
  const pied = f.querySelector('.pied').getBoundingClientRect(), b = f.getBoundingClientRect()
  return { emotion: f.dataset.emotion, margeBasMm: ((b.bottom - pied.bottom) / 96 * 25.4).toFixed(1) }
}))
console.log('marge sous le pied :', debords.map(d => `${d.emotion} ${d.margeBasMm} mm`).join(', '))

// Aperçus écran.
const ecran = await nav.newPage({ deviceScaleFactor: 2 })
await ecran.goto(pathToFileURL(join(SORTIE, 'flyer.html')).href)
await ecran.evaluate(() => document.fonts.ready)
for (const e of EMOTIONS) {
  await ecran.locator(`.flyer[data-emotion="${e}"]`).screenshot({ path: join(SORTIE, `apercu-${e}.png`) })
}

await p.goto(pathToFileURL(a4Fichier).href)
await p.evaluate(() => document.fonts.ready)
await p.pdf({ path: join(SORTIE, 'planche-A4-2poses.pdf'), width: '297mm', height: '210mm', printBackground: true, preferCSSPageSize: true })

await nav.close()
console.log('→', SORTIE)
