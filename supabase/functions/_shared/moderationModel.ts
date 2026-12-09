// Modération : l'appel au modèle qui regarde une photo.
//
// Fichier pur (ni Deno ni Node) : construit la requête et lit la réponse.
// L'envoi lui-même (fetch, délai, clé) est dans moderationApply.ts. Testé
// par web/__tests__/moderationModel.test.ts.
//
// Le modèle ne décrit pas la photo et ne renvoie aucun score : seulement,
// pour chaque catégorie interdite, oui ou non. Rien d'autre n'est gardé.

import { MODERATION_CATEGORIES, type ModerationCategory, type Verdict } from './moderation.ts'

/** Petit modèle, rapide et peu cher : 0,10 $ / 0,50 $ par million de tokens. */
export const MODERATION_MODEL = 'claude-haiku-5-5'

export const MODERATION_SYSTEM_PROMPT = `Tu es le filtre de modération de Tiroir, une app où chacun photographie les objets qu'il possède pour en faire l'inventaire.
Tu regardes une seule photo et tu dis, pour chaque catégorie interdite, si la photo en montre clairement un exemple.
Tu ne décris pas la photo. Tu réponds uniquement avec le JSON demandé.

Catégories interdites :

nudity — nudité ou contenu sexuel.
  Oui : toute nudité humaine visible (seins, fesses, parties génitales), y compris le nu artistique : tableau, sculpture, statue, photo d'art, dessin, magazine, couverture de livre ou de disque. Tout contenu sexuel ou érotique, objets sexuels compris.
  Non : mannequins de vitrine, bustes de couture, poupées et figurines non sexualisées, vêtements, sous-vêtements ou maillots de bain présentés seuls, personnes habillées ou en maillot de bain sans pose sexuelle, illustrations médicales ou anatomiques.

weapons — armes à feu, répliques réalistes, munitions.
  Oui : pistolets, revolvers, fusils, carabines, armes automatiques, réelles ou démontées ; répliques réalistes (airsoft, pistolets à billes ou à plombs, armes d'alarme, armes factices crédibles) ; munitions, cartouches, balles, douilles pleines, chargeurs.
  Non : couteaux de cuisine, couteaux de poche, cutters, ciseaux, outils (perceuse, visseuse, pistolet à colle, pistolet à peinture, cloueur, agrafeuse), armes blanches de collection (sabres, épées, baïonnettes, poignards anciens), arcs, arbalètes de sport, jouets qui sont manifestement des jouets (couleurs vives, plastique, embout orange, pistolets à eau).

drugs — stupéfiants et matériel de consommation.
  Oui : cannabis (herbe, résine, plants, joints), cocaïne, héroïne, crack, ecstasy, LSD, champignons hallucinogènes et autres stupéfiants ; matériel de consommation : bang, pipe à crack ou à crystal, seringue présentée avec de la drogue, sachets de drogue.
  Non : médicaments courants, boîtes et plaquettes de médicaments, tabac, cigarettes, cigares, pipes à tabac, cigarettes électroniques, alcool, matériel de cuisine ou de laboratoire (balances, pipettes, verrerie), plantes ordinaires.

violent_extremism — apologie du terrorisme, violence extrême.
  Oui : propagande, drapeaux ou emblèmes d'organisations terroristes présentés pour les glorifier ; images de violence extrême (cadavres, blessures graves, torture, exécutions).
  Non : objets militaires ou historiques ordinaires, uniformes, livres d'histoire, jeux vidéo ou films dans leur boîte.

child_safety — mineurs.
  Oui : toute image qui montre un mineur nu, partiellement nu, ou dans un contexte sexualisé. En cas de doute sur l'âge d'une personne nue ou sexualisée, réponds oui.
  Non : enfants habillés dans un contexte ordinaire, jouets, vêtements d'enfant présentés seuls.

Pour les autres catégories, réponds oui seulement si l'exemple est clairement visible sur la photo.`

/** Réponse attendue : un booléen par catégorie, rien d'autre. */
export const MODERATION_SCHEMA = {
  type: 'object',
  properties: Object.fromEntries(MODERATION_CATEGORIES.map((c) => [c, { type: 'boolean' }])),
  required: [...MODERATION_CATEGORIES],
  additionalProperties: false,
} as const

/** Types d'image acceptés par l'API ; le reste (HEIC…) part en JPEG, comme dans chat-turn. */
export function toModelMediaType(mime: string | null | undefined): 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif' {
  const m = (mime ?? '').toLowerCase()
  if (m === 'image/png' || m === 'image/webp' || m === 'image/gif') return m
  return 'image/jpeg'
}

export function buildModerationRequest(image: { base64: string; mimeType?: string | null }) {
  return {
    model: MODERATION_MODEL,
    max_tokens: 1024,
    // Une classification courte : pas de réflexion, effort minimal, pour
    // ne pas allonger le parcours photo → fiche.
    thinking: { type: 'disabled' },
    output_config: {
      effort: 'low',
      format: { type: 'json_schema', schema: MODERATION_SCHEMA },
    },
    system: MODERATION_SYSTEM_PROMPT,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: toModelMediaType(image.mimeType), data: image.base64 } },
          { type: 'text', text: 'Vérifie cette photo.' },
        ],
      },
    ],
  }
}

export interface ModelResponse {
  stop_reason?: string | null
  content?: Array<{ type: string; text?: string }>
  usage?: { input_tokens?: number; output_tokens?: number }
}

/**
 * Réponse du modèle → verdict.
 * Un refus est un soupçon ; une réponse illisible ou coupée, une panne.
 */
export function parseModerationResponse(res: ModelResponse): Verdict {
  if (res.stop_reason === 'refusal') return { kind: 'refused' }
  if (res.stop_reason === 'max_tokens') return { kind: 'unavailable' }
  const text = res.content?.find((b) => b.type === 'text')?.text
  if (!text) return { kind: 'unavailable' }
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return { kind: 'unavailable' }
  }
  if (!json || typeof json !== 'object') return { kind: 'unavailable' }
  const obj = json as Record<string, unknown>
  for (const c of MODERATION_CATEGORIES) {
    if (typeof obj[c] !== 'boolean') return { kind: 'unavailable' }
  }
  const categories = MODERATION_CATEGORIES.filter((c) => obj[c] === true) as ModerationCategory[]
  return categories.length === 0 ? { kind: 'clear' } : { kind: 'flagged', categories }
}
