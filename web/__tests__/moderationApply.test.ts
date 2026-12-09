import { describe, expect, test } from 'vitest'
import { MODERATION_DEFAULTS, type ModerationConfig } from '../../supabase/functions/_shared/moderation'
import {
  applyDecision,
  callModerationModel,
  quarantinePathFor,
  type ImageRow,
} from '../../supabase/functions/_shared/moderationApply'

// Faux client Supabase : garde en mémoire ce que le filtre écrit en base et
// dans le stockage, pour vérifier chaque règle sans réseau.
function fakeAdmin(opts: { priorBlocks?: number } = {}) {
  const writes: Array<{ table: string; op: string; row: Record<string, unknown>; where?: [string, unknown] }> = []
  const files: Record<string, Set<string>> = { 'object-images': new Set(['u1/o1/photo.jpg', 'u1/o1/photo_zoom.jpg']), 'moderation-quarantine': new Set() }
  let caseSeq = 0
  const from = (table: string) => ({
    update: (row: Record<string, unknown>) => ({
      eq: async (col: string, val: unknown) => { writes.push({ table, op: 'update', row, where: [col, val] }); return { error: null } },
    }),
    insert: (row: Record<string, unknown>) => {
      writes.push({ table, op: 'insert', row })
      const p = Promise.resolve({ error: null })
      return Object.assign(p, {
        select: () => ({ single: async () => ({ data: { id: `case-${++caseSeq}` }, error: null }) }),
      })
    },
    select: () => ({
      eq: () => ({
        in: async () => {
          const now = writes.filter((w) => w.table === 'moderation_events' && ['blocked', 'legal_hold'].includes(String(w.row.decision))).length
          return { count: (opts.priorBlocks ?? 0) + now, error: null }
        },
      }),
    }),
  })
  const storage = {
    from: (bucket: string) => ({
      download: async (path: string) => files[bucket]?.has(path)
        ? { data: new Blob(['x'], { type: 'image/jpeg' }), error: null }
        : { data: null, error: { message: 'absent' } },
      upload: async (path: string) => { files[bucket].add(path); return { error: null } },
      remove: async (paths: string[]) => { for (const p of paths) files[bucket].delete(p); return { error: null } },
    }),
  }
  return { admin: { from, storage }, writes, files }
}

const row: ImageRow = { id: 'img-1', user_id: 'u1', storage_path: 'u1/o1/photo.jpg', zoom_path: 'u1/o1/photo_zoom.jpg', mime_type: 'image/jpeg' }

function setup(config: Partial<ModerationConfig> = {}, priorBlocks = 0) {
  const f = fakeAdmin({ priorBlocks })
  const alerts: Array<{ subject: string; text: string }> = []
  const deps = {
    admin: f.admin,
    config: { ...MODERATION_DEFAULTS, ...config },
    sendAlert: async (subject: string, text: string) => { alerts.push({ subject, text }) },
    now: () => new Date('2026-12-09T10:00:00Z'),
  }
  return { ...f, alerts, deps }
}

const imageUpdate = (writes: ReturnType<typeof fakeAdmin>['writes']) => writes.find((w) => w.table === 'object_images' && w.op === 'update')!.row
const events = (writes: ReturnType<typeof fakeAdmin>['writes']) => writes.filter((w) => w.table === 'moderation_events').map((w) => w.row)
const cases = (writes: ReturnType<typeof fakeAdmin>['writes']) => writes.filter((w) => w.table === 'moderation_cases').map((w) => w.row)

describe('appliquer la décision du filtre', () => {
  test('photo autorisée : statut « ok », date de vérification, une ligne au journal, rien d’autre', async () => {
    const s = setup()
    await applyDecision(s.deps, 'object_images', row, { kind: 'clear' })
    expect(imageUpdate(s.writes)).toMatchObject({ moderation_status: 'ok', moderation_checked_at: '2026-12-09T10:00:00.000Z' })
    expect(events(s.writes)).toEqual([expect.objectContaining({ decision: 'ok', source: 'auto', target_type: 'object_image', target_id: 'img-1' })])
    expect(cases(s.writes)).toHaveLength(0)
    expect(s.files['object-images'].has(row.storage_path)).toBe(true)
    expect(s.alerts).toHaveLength(0)
  })

  test('photo bloquée : le fichier et sa copie HD quittent le tiroir pour la quarantaine', async () => {
    const s = setup()
    const r = await applyDecision(s.deps, 'object_images', row, { kind: 'flagged', categories: ['weapons'] })
    expect(s.files['object-images'].size).toBe(0)
    expect(s.files['moderation-quarantine'].has(quarantinePathFor('object_images', row, row.storage_path))).toBe(true)
    expect(s.files['moderation-quarantine'].has(quarantinePathFor('object_images', row, row.zoom_path!))).toBe(true)
    expect(r.quarantinePath).toBe('object_images/img-1/photo.jpg')
    expect(imageUpdate(s.writes)).toMatchObject({ moderation_status: 'blocked', moderation_categories: ['weapons'], moderation_quarantine_path: 'object_images/img-1/photo.jpg' })
  })

  test('photo bloquée (arme, drogue, nudité) : journal, pas de dossier ni d’alerte, pas de gel', async () => {
    const s = setup()
    await applyDecision(s.deps, 'object_images', row, { kind: 'flagged', categories: ['drugs'] })
    expect(events(s.writes)).toEqual([expect.objectContaining({ decision: 'blocked', category: 'drugs' })])
    expect(cases(s.writes)).toHaveLength(0)
    expect(s.writes.some((w) => w.table === 'profiles')).toBe(false)
    expect(s.alerts).toHaveLength(0)
  })

  test('violence extrême : bloquée, dossier ouvert dans la file, alerte à l’admin', async () => {
    const s = setup()
    await applyDecision(s.deps, 'object_images', row, { kind: 'flagged', categories: ['violent_extremism'] })
    expect(cases(s.writes)).toEqual([expect.objectContaining({ kind: 'alerte', status: 'open', object_image_id: 'img-1', category: 'violent_extremism' })])
    expect(s.alerts).toHaveLength(1)
  })

  test('soupçon de contenu pédocriminel (procédure validée) : scellé, compte gelé, dossier « en attente de décision légale », alerte immédiate', async () => {
    const s = setup({ childSafetyEnabled: true })
    await applyDecision(s.deps, 'object_images', row, { kind: 'flagged', categories: ['child_safety'] })
    expect(imageUpdate(s.writes)).toMatchObject({ moderation_status: 'legal_hold' })
    expect(cases(s.writes)).toEqual([expect.objectContaining({ kind: 'child_safety', status: 'legal_pending', quarantine_path: 'object_images/img-1/photo.jpg' })])
    expect(s.writes.find((w) => w.table === 'profiles')?.row).toEqual({ moderation_frozen_at: '2026-12-09T10:00:00.000Z' })
    expect(events(s.writes).map((e) => e.decision)).toContain('account_frozen')
    expect(s.alerts).toHaveLength(1)
    expect(s.alerts[0].subject).toContain('pédocriminel')
  })

  test('soupçon de contenu pédocriminel (avant validation de l’avocat) : bloquée et alerte, sans gel', async () => {
    const s = setup({ childSafetyEnabled: false })
    await applyDecision(s.deps, 'object_images', row, { kind: 'flagged', categories: ['child_safety'] })
    expect(imageUpdate(s.writes)).toMatchObject({ moderation_status: 'blocked', moderation_categories: ['child_safety'] })
    expect(s.writes.some((w) => w.table === 'profiles')).toBe(false)
    expect(cases(s.writes)).toEqual([expect.objectContaining({ kind: 'child_safety', status: 'open' })])
    expect(s.alerts).toHaveLength(1)
  })

  test('l’alerte par e-mail ne contient jamais la photo ni son chemin', async () => {
    const s = setup({ childSafetyEnabled: true })
    await applyDecision(s.deps, 'object_images', row, { kind: 'flagged', categories: ['child_safety'] })
    const text = s.alerts[0].text + s.alerts[0].subject
    expect(text).not.toContain('photo.jpg')
    expect(text).not.toContain('quarantine')
    expect(text).toContain('https://backoffice.tiroir.app/admin/moderation')
  })

  test('refus du modèle : bloquée, dossier d’alerte sans catégorie', async () => {
    const s = setup()
    await applyDecision(s.deps, 'object_images', row, { kind: 'refused' })
    expect(imageUpdate(s.writes)).toMatchObject({ moderation_status: 'blocked' })
    expect(cases(s.writes)).toEqual([expect.objectContaining({ kind: 'alerte', category: null })])
  })

  test('service indisponible : la photo reste « non vérifiée », sans date, rien ne bouge', async () => {
    const s = setup()
    await applyDecision(s.deps, 'object_images', row, { kind: 'unavailable' })
    expect(imageUpdate(s.writes)).toMatchObject({ moderation_status: 'unverified', moderation_checked_at: null })
    expect(s.files['object-images'].has(row.storage_path)).toBe(true)
  })

  test('récidive : au troisième blocage du compte, dossier et alerte ; aucune suspension automatique', async () => {
    const s = setup({}, 2)
    await applyDecision(s.deps, 'object_images', row, { kind: 'flagged', categories: ['weapons'] })
    expect(cases(s.writes)).toEqual([expect.objectContaining({ kind: 'recidive', user_id: 'u1' })])
    expect(s.alerts).toHaveLength(1)
    expect(s.alerts[0].subject).toContain('Récidive')
    expect(s.writes.some((w) => w.table === 'profiles')).toBe(false)
  })

  test('récidive : pas d’alerte au deuxième ni au quatrième blocage', async () => {
    for (const prior of [1, 3]) {
      const s = setup({}, prior)
      await applyDecision(s.deps, 'object_images', row, { kind: 'flagged', categories: ['weapons'] })
      expect(cases(s.writes).filter((c) => c.kind === 'recidive')).toHaveLength(0)
    }
  })

  test('photo de brouillon IA : même traitement, rattachée au brouillon', async () => {
    const s = setup()
    await applyDecision(s.deps, 'ai_draft_images', row, { kind: 'flagged', categories: ['violent_extremism'] })
    expect(s.writes.some((w) => w.table === 'ai_draft_images' && w.op === 'update')).toBe(true)
    expect(cases(s.writes)[0]).toMatchObject({ draft_image_id: 'img-1' })
    expect(events(s.writes)[0]).toMatchObject({ target_type: 'draft_image' })
  })
})

describe('appel au modèle', () => {
  const ok = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status })

  test('réponse normale : verdict et tokens', async () => {
    const res = await callModerationModel({ base64: 'QUJD' }, 'k', {
      fetchImpl: ok({ stop_reason: 'end_turn', content: [{ type: 'text', text: '{"nudity":false,"weapons":true,"drugs":false,"violent_extremism":false,"child_safety":false}' }], usage: { input_tokens: 1500, output_tokens: 40 } }) as unknown as typeof fetch,
    })
    expect(res.verdict).toEqual({ kind: 'flagged', categories: ['weapons'] })
    expect(res.usage.input_tokens).toBe(1500)
  })

  test('erreur HTTP ou réseau : jamais d’exception, verdict « indisponible »', async () => {
    const http = await callModerationModel({ base64: 'QUJD' }, 'k', { fetchImpl: ok({ error: {} }, 529) as unknown as typeof fetch })
    expect(http.verdict).toEqual({ kind: 'unavailable' })
    const net = await callModerationModel({ base64: 'QUJD' }, 'k', { fetchImpl: (async () => { throw new Error('réseau') }) as unknown as typeof fetch })
    expect(net.verdict).toEqual({ kind: 'unavailable' })
  })

  test('délai dépassé : verdict « indisponible »', async () => {
    const slow = ((_: unknown, init: RequestInit) => new Promise((_r, reject) => {
      init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('abort'), { name: 'AbortError' })))
    })) as unknown as typeof fetch
    const res = await callModerationModel({ base64: 'QUJD' }, 'k', { fetchImpl: slow, timeoutMs: 20 })
    expect(res.verdict).toEqual({ kind: 'unavailable' })
  })
})
