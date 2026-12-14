// Entraîne le modèle de Torix et écrit modele.json :
//   node moteur/entrainer.mjs
// Une régression logistique sur les indices de mots.mjs, entraînée ici même en
// quelques secondes, sans service extérieur ni bibliothèque.
import { writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { EPREUVE, EXEMPLES } from './exemples.mjs'
import { indices } from './mots.mjs'

const LANGUES = ['fr', 'en']
const PASSES = 400
const PAS = 2
const OUBLI = 2e-5

const sujets = Object.keys(EXEMPLES)
const classes = sujets.flatMap(sujet => LANGUES.map(langue => `${sujet} ${langue}`))
const exemples = sujets.flatMap(sujet => LANGUES.flatMap(langue =>
  EXEMPLES[sujet][langue].map(question => ({ classe: classes.indexOf(`${sujet} ${langue}`), question }))))

// Les indices vus au moins deux fois, et leur rareté.
const vus = new Map()
for (const { question } of exemples) for (const i of indices(question)) vus.set(i, (vus.get(i) ?? 0) + 1)
const gardes = [...vus].filter(([, n]) => n > 1).sort(([a], [b]) => (a < b ? -1 : 1))
const place = new Map(gardes.map(([indice], i) => [indice, i]))
const rarete = gardes.map(([, n]) => Math.log(1 + exemples.length / n))

function vecteur(question) {
  const paires = indices(question).filter(i => place.has(i)).map(i => [place.get(i), rarete[place.get(i)]])
  const norme = Math.hypot(...paires.map(([, v]) => v)) || 1
  return paires.map(([i, v]) => [i, v / norme])
}

const C = classes.length
const poids = new Float64Array(gardes.length * C)
const biais = new Float64Array(C)
function chances(x) {
  const scores = Array.from(biais)
  for (const [i, v] of x) for (let c = 0; c < C; c++) scores[c] += v * poids[i * C + c]
  const max = Math.max(...scores)
  const exp = scores.map(s => Math.exp(s - max))
  const total = exp.reduce((a, b) => a + b, 0)
  return exp.map(e => e / total)
}

const lot = exemples.map(e => ({ classe: e.classe, x: vecteur(e.question) }))
// Ordre mélangé, toujours le même : deux entraînements donnent le même modèle.
let graine = 7
const hasard = () => { graine = (graine * 16807) % 2147483647; return graine / 2147483647 }
for (let passe = 0; passe < PASSES; passe++) {
  for (let i = lot.length - 1; i > 0; i--) { const j = Math.floor(hasard() * (i + 1)); [lot[i], lot[j]] = [lot[j], lot[i]] }
  const pas = PAS / (1 + passe / 40)
  for (const { classe, x } of lot) {
    const p = chances(x)
    for (let c = 0; c < C; c++) {
      const ecart = p[c] - (c === classe ? 1 : 0)
      if (Math.abs(ecart) < 1e-5) continue
      biais[c] -= pas * 0.1 * ecart
      for (const [i, v] of x) poids[i * C + c] -= pas * (ecart * v + OUBLI * poids[i * C + c])
    }
  }
}

// Chaque poids tient sur un octet : le modèle se charge vite et tourne dans le
// navigateur du visiteur. ECHELLE ramène l'octet au poids.
const plus = poids.reduce((max, p) => Math.max(max, Math.abs(p)), 0)
const ECHELLE = plus / 127
const octets = Int8Array.from(poids, p => Math.round(p / ECHELLE))
for (let i = 0; i < poids.length; i++) poids[i] = octets[i] * ECHELLE
const fichier = JSON.stringify({
  classes,
  biais: Array.from(biais, b => Math.round(b * 1000) / 1000),
  indices: gardes.map(([indice]) => indice),
  rarete: rarete.map(r => Math.round(r * 1000) / 1000),
  echelle: ECHELLE,
  poids: Buffer.from(octets.buffer).toString('base64'),
})
writeFileSync(new URL('modele.json', import.meta.url), fichier)

let justes = 0
for (const [sujet, langue, question] of EPREUVE) {
  const p = chances(vecteur(question))
  const parSujet = sujets.map((nom, i) => [nom, p[2 * i] + p[2 * i + 1]]).sort((a, b) => b[1] - a[1])
  const ok = parSujet[0][0] === sujet
  if (ok) justes++
  console.log(`${ok ? 'ok ' : 'NON'} ${parSujet[0][1].toFixed(2)} ${parSujet[0][0].padEnd(12)} ${ok ? '' : `attendu ${sujet} · `}${langue} · ${question}`)
}
console.log(`\n${exemples.length} exemples, ${gardes.length} indices, ${justes} justes sur ${EPREUVE.length} questions jamais vues. ${Math.round(fichier.length / 1024)} Ko, ${Math.round(gzipSync(fichier).length / 1024)} Ko compressé.`)
