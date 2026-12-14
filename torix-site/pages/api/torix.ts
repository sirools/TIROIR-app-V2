// Les réponses de Torix : reçoit la conversation, renvoie la réponse au fil de
// l'eau, une ligne JSON par morceau. Rien n'est stocké, et aucun message du
// visiteur n'est écrit dans les journaux.
import Anthropic from '@anthropic-ai/sdk'
import type { NextApiRequest, NextApiResponse } from 'next'
import { MAX_QUESTION, type TorixEvent, type Turn } from '../../components/talk'
import { SYSTEM } from '../../lib/torixPrompt'

export const config = { api: { bodyParser: { sizeLimit: '64kb' } }, maxDuration: 60 }

const MODEL = 'claude-opus-5-5'
const MAX_TURNS = 13 // question en cours comprise
const MAX_ANSWER = 6000

// Freins, par instance du serveur : ils arrêtent les rafales. Le vrai plafond de
// dépense se règle dans la console Anthropic (voir README).
const WINDOW = 10 * 60 * 1000
const PER_VISITOR = 20
const PER_DAY = 1000
const recent = new Map<string, number[]>()
let day = ''
let today = 0
function tooMany(ip: string): boolean {
  const now = Date.now()
  const date = new Date(now).toISOString().slice(0, 10)
  if (date !== day) { day = date; today = 0 }
  if (recent.size > 2000) recent.clear()
  const times = (recent.get(ip) ?? []).filter(t => now - t < WINDOW)
  if (times.length >= PER_VISITOR || today >= PER_DAY) return true
  recent.set(ip, [...times, now])
  today++
  return false
}

/** La conversation envoyée par la page, ou null si elle n'a pas la bonne forme. */
function readTurns(value: unknown): Turn[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 200) return null
  const turns: Turn[] = []
  for (const item of value) {
    const role = item?.role
    const text = typeof item?.text === 'string' ? item.text.trim() : ''
    if ((role !== 'user' && role !== 'assistant') || !text) return null
    if (text.length > (role === 'user' ? MAX_QUESTION : MAX_ANSWER)) return null
    turns.push({ role, text })
  }
  if (turns[turns.length - 1].role !== 'user') return null
  const kept = turns.slice(-MAX_TURNS)
  while (kept[0].role !== 'user') kept.shift()
  return kept
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'failed' })
  const site = req.headers['sec-fetch-site']
  if (!req.headers['content-type']?.startsWith('application/json') || (site && site !== 'same-origin')) {
    return res.status(403).json({ error: 'failed' })
  }
  const turns = readTurns(req.body?.turns)
  if (!turns) return res.status(400).json({ error: 'failed' })

  if (!process.env.ANTHROPIC_API_KEY) {
    console.error('torix : ANTHROPIC_API_KEY manquante')
    return res.status(503).json({ error: 'closed' })
  }
  const ip = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',')[0].trim()
  if (tooMany(ip)) return res.status(429).json({ error: 'busy' })

  const send = (event: TorixEvent) => { res.write(`${JSON.stringify(event)}\n`) }
  const open = () => {
    if (res.headersSent) return
    // no-transform : sans lui, la compression retiendrait la réponse jusqu'à la fin.
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store, no-transform' })
  }

  const client = new Anthropic({ timeout: 45_000, maxRetries: 1 })
  const stream = client.beta.messages.stream({
    model: MODEL,
    max_tokens: 3000,
    output_config: { effort: 'low' },
    // Si un filtre de sécurité refuse à tort, l'API retente avec un autre modèle.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
    messages: turns.map(turn => ({ role: turn.role, content: turn.text })),
  })
  // Le visiteur ferme la page : on arrête de produire (et de payer) la réponse.
  res.on('close', () => { if (!res.writableEnded) stream.abort() })

  try {
    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        open()
        send({ text: event.delta.text })
      }
    }
    const message = await stream.finalMessage()
    open()
    send({ end: message.stop_reason === 'refusal' ? 'refused' : message.stop_reason === 'max_tokens' ? 'cut' : 'done' })
    res.end()
  } catch (error) {
    if (error instanceof Anthropic.APIUserAbortError) return res.end()
    const busy = error instanceof Anthropic.RateLimitError
    console.error('torix :', error instanceof Anthropic.APIError ? `API ${error.status ?? 'injoignable'}` : 'réponse interrompue')
    if (!res.headersSent) return res.status(busy ? 429 : 502).json({ error: busy ? 'busy' : 'failed' })
    send({ end: 'failed' })
    res.end()
  }
}
