import { describe, expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import {
  MODERATION_CATEGORIES,
  MODERATION_DEFAULTS,
  MODERATION_STATUSES,
  adminMaySeeThumbnail,
  canRequestReview,
  decide,
  isSellable,
  isShareable,
  isVisibleToOwner,
  isRecidiveAlert,
  loadModerationConfig,
} from '../../supabase/functions/_shared/moderation'

// Chaque test porte le nom de la règle qu'il vérifie : la liste des tests
// se lit comme la liste des règles (docs/moderation-conformite.md).

describe('filtre : du verdict à la décision', () => {
  test('une photo sans rien à signaler est autorisée', () => {
    expect(decide({ kind: 'clear' }).status).toBe('ok')
  })

  test.each(['nudity', 'weapons', 'drugs'] as const)('%s : la photo est bloquée, sans alerte admin', (c) => {
    const d = decide({ kind: 'flagged', categories: [c] })
    expect(d.status).toBe('blocked')
    expect(d.categories).toEqual([c])
    expect(d.alertAdmin).toBe(false)
    expect(d.contestable).toBe(true)
    expect(d.openCase).toBeNull()
  })

  test('apologie du terrorisme ou violence extrême : bloquée, avec alerte admin', () => {
    const d = decide({ kind: 'flagged', categories: ['violent_extremism'] })
    expect(d.status).toBe('blocked')
    expect(d.alertAdmin).toBe(true)
    expect(d.openCase).toBe('alerte')
  })

  test('soupçon de contenu pédocriminel, procédure validée : mise sous scellé, compte gelé, alerte, aucune contestation', () => {
    const d = decide({ kind: 'flagged', categories: ['child_safety'] }, { childSafetyEnabled: true })
    expect(d).toEqual({
      status: 'legal_hold',
      categories: ['child_safety'],
      alertAdmin: true,
      freezeAccount: true,
      contestable: false,
      openCase: 'child_safety',
    })
  })

  test('soupçon de contenu pédocriminel, avant validation de l’avocat : bloquée quand même, alerte, aucune contestation, pas de gel', () => {
    const d = decide({ kind: 'flagged', categories: ['child_safety'] })
    expect(d).toEqual({
      status: 'blocked',
      categories: ['child_safety'],
      alertAdmin: true,
      freezeAccount: false,
      contestable: false,
      openCase: 'child_safety',
    })
  })

  test('la règle « contenus pédocriminels » passe avant toutes les autres', () => {
    const d = decide({ kind: 'flagged', categories: ['nudity', 'child_safety', 'weapons'] }, { childSafetyEnabled: true })
    expect(d.status).toBe('legal_hold')
    expect(d.categories).toEqual(['child_safety'])
    expect(d.freezeAccount).toBe(true)
    const sansValidation = decide({ kind: 'flagged', categories: ['nudity', 'child_safety', 'weapons'] })
    expect(sansValidation.categories).toEqual(['child_safety'])
    expect(sansValidation.contestable).toBe(false)
  })

  test('aucune autre catégorie ne gèle le compte', () => {
    for (const c of MODERATION_CATEGORIES.filter((c) => c !== 'child_safety')) {
      expect(decide({ kind: 'flagged', categories: [c] }).freezeAccount).toBe(false)
    }
  })

  test('plusieurs catégories : toutes sont gardées, dans un ordre stable', () => {
    expect(decide({ kind: 'flagged', categories: ['drugs', 'nudity'] }).categories).toEqual(['nudity', 'drugs'])
  })

  test('un refus du modèle est traité comme un soupçon : bloquée et signalée à l’admin', () => {
    const d = decide({ kind: 'refused' })
    expect(d.status).toBe('blocked')
    expect(d.alertAdmin).toBe(true)
    expect(d.contestable).toBe(true)
  })

  test('service de modération indisponible : acceptée en privé, statut « non vérifiée »', () => {
    const d = decide({ kind: 'unavailable' })
    expect(d.status).toBe('unverified')
    expect(isVisibleToOwner(d.status)).toBe(true)
    expect(isShareable(d.status)).toBe(false)
    expect(isSellable(d.status)).toBe(false)
  })

  test('une liste de catégories vide revient à « rien à signaler »', () => {
    expect(decide({ kind: 'flagged', categories: [] }).status).toBe('ok')
  })
})

describe('qui voit quoi', () => {
  test('seule une photo vérifiée « ok » peut être partagée ou vendue', () => {
    for (const s of MODERATION_STATUSES) {
      expect(isShareable(s)).toBe(s === 'ok')
      expect(isSellable(s)).toBe(s === 'ok')
    }
  })

  test('une photo bloquée, contestée ou sous scellé n’apparaît pas dans le tiroir', () => {
    expect(isVisibleToOwner('blocked')).toBe(false)
    expect(isVisibleToOwner('in_review')).toBe(false)
    expect(isVisibleToOwner('legal_hold')).toBe(false)
    expect(isVisibleToOwner('ok')).toBe(true)
    expect(isVisibleToOwner('unverified')).toBe(true)
  })

  test('la règle du tiroir est la même côté base (RLS) et côté code', () => {
    const sql = readFileSync(
      path.join(__dirname, '../../supabase/migrations/20261209120000_moderation_modele.sql'),
      'utf8',
    )
    const visibles = MODERATION_STATUSES.filter(isVisibleToOwner).map((s) => `'${s}'`).join(', ')
    const policies = sql.match(/moderation_status IN \(([^)]*)\)\s*\n\s*\);/g) ?? []
    expect(policies).toHaveLength(2)
    for (const p of policies) expect(p).toContain(`(${visibles})`)
  })

  test('l’admin ne voit jamais de miniature pour un soupçon de contenu pédocriminel', () => {
    expect(adminMaySeeThumbnail('child_safety')).toBe(false)
  })

  test('l’admin ne voit pas de miniature quand la catégorie est inconnue (refus du modèle)', () => {
    expect(adminMaySeeThumbnail(null)).toBe(false)
    expect(adminMaySeeThumbnail('autre chose')).toBe(false)
  })

  test('l’admin voit une miniature pour juger une contestation ordinaire', () => {
    expect(adminMaySeeThumbnail('weapons')).toBe(true)
  })
})

describe('contestation', () => {
  test('une photo bloquée peut être contestée une fois', () => {
    expect(canRequestReview({ status: 'blocked', categories: ['weapons'], contestedAt: null })).toBe(true)
  })

  test('une seule contestation par photo', () => {
    expect(canRequestReview({ status: 'blocked', categories: ['weapons'], contestedAt: '2026-12-09T10:00:00Z' })).toBe(false)
    expect(canRequestReview({ status: 'in_review', categories: ['weapons'], contestedAt: null })).toBe(false)
  })

  test('aucune contestation pour un soupçon de contenu pédocriminel', () => {
    expect(canRequestReview({ status: 'legal_hold', categories: ['child_safety'], contestedAt: null })).toBe(false)
    expect(canRequestReview({ status: 'blocked', categories: ['child_safety'], contestedAt: null })).toBe(false)
  })

  test('rien à contester sur une photo autorisée', () => {
    expect(canRequestReview({ status: 'ok', categories: [], contestedAt: null })).toBe(false)
  })
})

describe('récidive', () => {
  test('alerte à l’admin au troisième blocage, une seule fois', () => {
    expect(isRecidiveAlert(2, 3)).toBe(false)
    expect(isRecidiveAlert(3, 3)).toBe(true)
    expect(isRecidiveAlert(4, 3)).toBe(false)
  })
})

describe('réglages', () => {
  test('sans variable d’environnement, les valeurs par défaut s’appliquent', () => {
    expect(loadModerationConfig({})).toEqual(MODERATION_DEFAULTS)
  })

  test('la brique « contenus pédocriminels » est fermée par défaut', () => {
    expect(loadModerationConfig({}).childSafetyEnabled).toBe(false)
    expect(loadModerationConfig({ MODERATION_CHILD_SAFETY_ENABLED: 'peut-être' }).childSafetyEnabled).toBe(false)
    expect(loadModerationConfig({ MODERATION_CHILD_SAFETY_ENABLED: '1' }).childSafetyEnabled).toBe(true)
  })

  test('les durées se règlent sans toucher au code', () => {
    const c = loadModerationConfig({
      MODERATION_BLOCKED_RETENTION_DAYS: '45',
      MODERATION_EVENTS_RETENTION_DAYS: '730',
      MODERATION_RECIDIVE_THRESHOLD: '5',
      SHARE_DEFAULT_DAYS: '14',
      MODERATION_ALERT_EMAIL: 'moderation@tiroir.app',
    })
    expect(c.blockedRetentionDays).toBe(45)
    expect(c.eventsRetentionDays).toBe(730)
    expect(c.recidiveThreshold).toBe(5)
    expect(c.shareDefaultDays).toBe(14)
    expect(c.alertEmail).toBe('moderation@tiroir.app')
  })

  test('une valeur invalide ou hors bornes reprend la valeur par défaut', () => {
    const c = loadModerationConfig({
      MODERATION_BLOCKED_RETENTION_DAYS: '-3',
      MODERATION_EVENTS_RETENTION_DAYS: '2', // moins de 30 jours : refusé
      MODERATION_RECIDIVE_THRESHOLD: 'trois',
      MODERATION_ALERT_EMAIL: 'pas une adresse',
    })
    expect(c.blockedRetentionDays).toBe(30)
    expect(c.eventsRetentionDays).toBe(365)
    expect(c.recidiveThreshold).toBe(3)
    expect(c.alertEmail).toBe('hello@tiroir.app')
  })
})

describe('la base et le code parlent des mêmes choses', () => {
  const sql = readFileSync(
    path.join(__dirname, '../../supabase/migrations/20261209120000_moderation_modele.sql'),
    'utf8',
  )

  test('mêmes statuts', () => {
    expect(sql).toContain(`CHECK (moderation_status IN (${MODERATION_STATUSES.map((s) => `'${s}'`).join(', ')}))`)
  })

  test('mêmes catégories', () => {
    expect(sql).toContain(`ARRAY[${MODERATION_CATEGORIES.map((c) => `'${c}'`).join(', ')}]::text[]`)
  })
})
