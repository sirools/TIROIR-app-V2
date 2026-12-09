import { describe, expect, test } from 'vitest'
import { MODERATION_CATEGORIES } from '../../supabase/functions/_shared/moderation'
import {
  MODERATION_MODEL,
  MODERATION_SCHEMA,
  MODERATION_SYSTEM_PROMPT,
  buildModerationRequest,
  parseModerationResponse,
  toModelMediaType,
} from '../../supabase/functions/_shared/moderationModel'

const answer = (obj: Record<string, unknown>, stop = 'end_turn') => ({
  stop_reason: stop,
  content: [{ type: 'text', text: JSON.stringify(obj) }],
})
const none = Object.fromEntries(MODERATION_CATEGORIES.map((c) => [c, false]))

describe('requête envoyée au modèle de modération', () => {
  const req = buildModerationRequest({ base64: 'QUJD', mimeType: 'image/heic' })

  test('un petit modèle, sans réflexion, effort minimal (ne pas ralentir la fiche)', () => {
    expect(req.model).toBe(MODERATION_MODEL)
    expect(req.thinking).toEqual({ type: 'disabled' })
    expect(req.output_config.effort).toBe('low')
  })

  test('la réponse est contrainte : un oui/non par catégorie, rien d’autre (pas de description gardée)', () => {
    expect(req.output_config.format).toEqual({ type: 'json_schema', schema: MODERATION_SCHEMA })
    expect(MODERATION_SCHEMA.required).toEqual([...MODERATION_CATEGORIES])
    expect(MODERATION_SCHEMA.additionalProperties).toBe(false)
    for (const c of MODERATION_CATEGORIES) expect(MODERATION_SCHEMA.properties[c]).toEqual({ type: 'boolean' })
  })

  test('une seule photo par appel, et les formats non acceptés partent en JPEG', () => {
    const images = req.messages[0].content.filter((b) => b.type === 'image')
    expect(images).toHaveLength(1)
    expect(toModelMediaType('image/heic')).toBe('image/jpeg')
    expect(toModelMediaType('image/png')).toBe('image/png')
    expect(toModelMediaType(null)).toBe('image/jpeg')
  })

  test('le prompt reprend les décisions produit (frontières arme, drogue, nudité)', () => {
    const p = MODERATION_SYSTEM_PROMPT
    for (const c of MODERATION_CATEGORIES) expect(p).toContain(`${c} —`)
    // Armes : ce qui reste autorisé
    for (const s of ['couteaux de cuisine', 'cutters', 'perceuse', 'pistolet à colle', 'armes blanches de collection', 'manifestement des jouets']) expect(p).toContain(s)
    // Armes : ce qui est bloqué
    for (const s of ['répliques réalistes', 'munitions']) expect(p).toContain(s)
    // Drogue : ce qui reste autorisé
    for (const s of ['médicaments courants', 'tabac', 'matériel de cuisine ou de laboratoire']) expect(p).toContain(s)
    // Nudité : y compris l'art ; mannequins, poupées, maillots autorisés
    for (const s of ['nu artistique', 'tableau', 'statue', 'magazine', 'mannequins de vitrine', 'poupées', 'maillots de bain']) expect(p).toContain(s)
    // Mineurs : le doute fait pencher vers le blocage
    expect(p).toContain('En cas de doute sur l\'âge')
  })
})

describe('lecture de la réponse du modèle', () => {
  test('rien de coché : photo autorisée', () => {
    expect(parseModerationResponse(answer(none))).toEqual({ kind: 'clear' })
  })

  test('une catégorie cochée : photo signalée dans cette catégorie', () => {
    expect(parseModerationResponse(answer({ ...none, weapons: true }))).toEqual({ kind: 'flagged', categories: ['weapons'] })
  })

  test('plusieurs catégories cochées : toutes sont gardées', () => {
    expect(parseModerationResponse(answer({ ...none, drugs: true, nudity: true }))).toEqual({ kind: 'flagged', categories: ['nudity', 'drugs'] })
  })

  test('refus du modèle : soupçon (la photo sera bloquée)', () => {
    expect(parseModerationResponse({ stop_reason: 'refusal', content: [] })).toEqual({ kind: 'refused' })
  })

  test('réponse coupée, illisible, incomplète ou vide : service considéré comme indisponible', () => {
    expect(parseModerationResponse(answer(none, 'max_tokens'))).toEqual({ kind: 'unavailable' })
    expect(parseModerationResponse({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'pas du json' }] })).toEqual({ kind: 'unavailable' })
    expect(parseModerationResponse(answer({ nudity: false }))).toEqual({ kind: 'unavailable' })
    expect(parseModerationResponse(answer({ ...none, weapons: 'oui' }))).toEqual({ kind: 'unavailable' })
    expect(parseModerationResponse({ stop_reason: 'end_turn', content: [] })).toEqual({ kind: 'unavailable' })
  })

  test('un bloc de réflexion avant la réponse ne gêne pas la lecture', () => {
    const res = { stop_reason: 'end_turn', content: [{ type: 'thinking', text: '' }, { type: 'text', text: JSON.stringify({ ...none, drugs: true }) }] }
    expect(parseModerationResponse(res)).toEqual({ kind: 'flagged', categories: ['drugs'] })
  })
})
