// API assureurs, version 1 : /api/insurers/v1/…
//
//   GET  /policyholders                    assurés au consentement actif
//   GET  /policyholders/{id}/inventory     objets partagés
//   POST /policyholders/{id}/claims        crée un rapport de sinistre
//   GET  /claims/{id}                      rapport en JSON
//   GET  /claims/{id}.pdf                  rapport en PDF
//
// Authentification : « Authorization: Bearer tir_live_… » (lib/insurersAuth.ts).
// Toute la logique est dans lib/insurersApi.ts ; ici, seulement le pont
// avec Next et Supabase. Documentation : docs/api-assureurs/openapi.yaml.
import type { NextApiRequest, NextApiResponse } from 'next'
import { adminSupabase } from '../../../../lib/supabase'
import { handleInsurerApi } from '../../../../lib/insurersApi'
import { pdfPhotoUrl, supabaseInsurerStore } from '../../../../lib/insurersStore'
import { buildClaimPdf, fetchImage } from '../../../../lib/insurersPdf'
import { notifyClaimCreated } from '../../../../lib/insurersEmails'

// pdfkit lit ses polices depuis le paquet : runtime Node, et tracing des
// fichiers (next.config.js, outputFileTracingIncludes).
export const config = { runtime: 'nodejs', api: { bodyParser: { sizeLimit: '256kb' } } }

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  res.setHeader('X-Content-Type-Options', 'nosniff')

  const { path, ...query } = req.query
  const db = adminSupabase()
  try {
    const result = await handleInsurerApi(
      {
        method: req.method ?? 'GET',
        path: Array.isArray(path) ? path : path ? [path] : [],
        headers: req.headers,
        query,
        body: req.body,
        ip: String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim() || req.socket.remoteAddress || null,
      },
      {
        store: supabaseInsurerStore(db),
        ipSalt: process.env.INSURERS_LOG_SALT ?? '',
        renderPdf: (claim, json, ctx) => buildClaimPdf(json, ctx, async (_item, i) => {
          const cover = claim.items[i]?.snapshot.photos[0]
          if (!cover) return null
          const url = await pdfPhotoUrl(db, cover.path)
          return url ? fetchImage(url) : null
        }),
        notifyClaim: (consent, insurer, claim) => notifyClaimCreated(db, consent, insurer, claim),
      },
    )
    for (const [k, v] of Object.entries(result.headers ?? {})) res.setHeader(k, v)
    if ('pdf' in result) {
      res.setHeader('Content-Type', 'application/pdf')
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`)
      return res.status(result.status).send(result.pdf)
    }
    return res.status(result.status).json(result.json)
  } catch (e) {
    console.error('[insurers] erreur', e)
    return res.status(500).json({ error: { code: 'internal_error', message: 'Internal error.' } })
  }
}
