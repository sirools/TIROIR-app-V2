// Torix répond ici, dans le navigateur du visiteur : aucun message ne part sur
// internet. Le modèle (modele.json) reconnaît le sujet et la langue ; la réponse
// vient de reponses.ts. © Clément Ougier, tous droits réservés (LICENCE.md).
import type { Lang } from '../components/copy'
import type { Turn } from '../components/talk'
import modele from './modele.json'
import { indices } from './mots.mjs'
import { IDEE, INCONNU, REPONSES, SUITE, URGENCE } from './reponses'

const SUR = 0.45 // en dessous, Torix dit qu'il ne sait pas
const TRES_SUR = 0.9 // au-dessus, une question interrompt l'aide sur une idée

const place = new Map(modele.indices.map((indice, i) => [indice, i]))
const poids = Int8Array.from(atob(modele.poids), c => c.charCodeAt(0))
const C = modele.classes.length

function comprendre(question: string): { sujet: string; lang: Lang | null; chance: number } {
  const connus = indices(question).map(i => place.get(i)).filter(i => i !== undefined)
  const norme = Math.hypot(...connus.map(i => modele.rarete[i])) || 1
  const scores = modele.biais.map((b, c) =>
    connus.reduce((somme, i) => somme + (modele.rarete[i] / norme) * poids[i * C + c] * modele.echelle, b))
  const max = Math.max(...scores)
  const exp = scores.map(s => Math.exp(s - max))
  const total = exp.reduce((a, b) => a + b, 0)

  const sujets: Record<string, number> = {}
  const langues: Record<string, number> = { fr: 0, en: 0 }
  modele.classes.forEach((classe, c) => {
    const [sujet, lang] = classe.split(' ')
    sujets[sujet] = (sujets[sujet] ?? 0) + exp[c] / total
    langues[lang] += exp[c] / total
  })
  const [sujet, chance] = Object.entries(sujets).sort((a, b) => b[1] - a[1])[0]
  // Un mot comme « ok » ne dit rien de la langue : celle de la page l'emporte.
  const lang = langues.fr > 0.85 ? 'fr' : langues.en > 0.85 ? 'en' : null
  return connus.length ? { sujet, lang, chance } : { sujet: 'hors', lang: null, chance: 1 }
}

// Vérifié avant tout le reste, sans passer par le modèle.
const DANGER = /suicid|depress|deprim|me tuer|mettre fin a mes jours|en finir avec la vie|envie de mourir|veux mourir|kill myself|end my life|want to die|hurt myself|me faire du mal|on me frappe|il me frappe|elle me frappe/

/** La réponse de Torix à la dernière question de la conversation. */
export function repondre(turns: Turn[], page: Lang): string {
  const question = turns[turns.length - 1].text
  const plat = question.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
  const { sujet, lang: lue, chance } = comprendre(question)
  const lang = lue ?? page
  if (DANGER.test(plat)) return URGENCE[lang]

  // Une aide sur une idée est-elle en cours ? La dernière question posée le dit.
  const precedente = turns[turns.length - 2]?.text
  for (const l of ['fr', 'en'] as const) {
    const etape = IDEE[l].questions.indexOf(precedente ?? '')
    if (etape < 0) continue
    if (chance >= TRES_SUR && !['hors', 'idee', 'suite', 'objets', 'conseil'].includes(sujet) && question.trim().endsWith('?')) break
    if (etape < 2) return IDEE[l].questions[etape + 1]
    const dites = [turns[turns.length - 5], turns[turns.length - 3], turns[turns.length - 1]]
    if (dites.every(Boolean)) return IDEE[l].resume(dites.map(d => d.text.trim()) as [string, string, string])
  }

  if (chance < SUR || sujet === 'hors') return INCONNU[lang]
  if (sujet === 'idee') return IDEE[lang].questions[0]
  if (sujet === 'suite') return SUITE[lang]
  return REPONSES[sujet]?.[lang] ?? INCONNU[lang]
}
