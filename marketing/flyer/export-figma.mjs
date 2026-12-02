// Exporte les dessins du flyer en SVG (accent = #FF00FF, à lier à la variable
// « accent » dans Figma). Sortie : sortie/figma/*.svg
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import QRCode from 'qrcode'
import { EMOTIONS, etapePhoto, etapeRange, etapeRetrouve, vignette, mascotte } from './dessins.mjs'
const D = join(dirname(fileURLToPath(import.meta.url)), 'sortie/figma')
mkdirSync(D, { recursive: true })
const ecrire = (n, s) => writeFileSync(join(D, n + '.svg'), s)
ecrire('etape-1-photo', etapePhoto()); ecrire('etape-2-range', etapeRange()); ecrire('etape-3-retrouve', etapeRetrouve())
ecrire('vignette', vignette())
for (const e of EMOTIONS) ecrire('mascotte-' + e, mascotte(e))
const m = QRCode.create('https://tiroir.app', { errorCorrectionLevel: 'M' }).modules
let d = ''; for (let y = 0; y < m.size; y++) for (let x = 0; x < m.size; x++) if (m.get(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`
const n = m.size + 8
ecrire('qr', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" width="${n}" height="${n}"><rect width="${n}" height="${n}" fill="#FFFFFF"/><path d="${d}" fill="#000000"/></svg>`)
