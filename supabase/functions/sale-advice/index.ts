// ================================================================
// sale-advice/index.ts — « Demander conseil à Torix » sur une vente.
//
// POST /functions/v1/sale-advice   Auth : JWT du vendeur
// Body : { object_id: string, locale?: 'fr'|'en'|'es'|'de' }
// Réponse : un flux NDJSON, une ligne par événement, pour que la page
// remplisse la liste pendant que Torix travaille :
//   {"e":"search","q":"…"}           une recherche web lancée
//   {"e":"line","line":{…}}          une idée (lieu, conseil) vérifiée
//   {"e":"sources","sources":[…]}    pour en savoir plus : les pages vues
//   {"e":"done","advice":{…},"updated_at":"…","cached":bool}
//   {"e":"error","code":"…"}
//
// Un appel Claude Haiku avec recherche web (3 recherches au plus), en flux.
// Gardé dans sale_advice : les acheteurs lisent la même réponse, sans
// nouvel appel. Refait au plus une fois par jour et par objet. Compté comme
// une estimation dans le quota du vendeur (même nature : recherche web).
// Règles pures et garde-fou des liens : _shared/saleAdvice.ts.
// ================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { refundAi, refusal, spendAi } from '../_shared/aiSpend.ts'
import { logAiUsage } from '../_shared/aiUsage.ts'
import {
  ADVICE_COOLDOWN_MS, ADVICE_LOCALES, type AdviceLocale, type AdvicePlace, type AdviceSource,
  addLine, adviceMessage, adviceSystem, emptyAdvice, parseLine, pickSources, platformOf, repairSystem,
  searchedResults, splitLines,
} from '../_shared/saleAdvice.ts'

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const CLAUDE_API_URL = 'https://api.anthropic.com/v1/messages'
const CLAUDE_MODEL = 'claude-haiku-4-5'
const ANTHROPIC_VERSION = '2023-06-01'

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS_HEADERS })
  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return error(401, 'AUTH_MISSING')
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const { data: { user } } = await admin.auth.getUser(authHeader.replace('Bearer ', ''))
  if (!user) return error(401, 'AUTH_INVALID')

  const body = await req.json().catch(() => null)
  const objectId = typeof body?.object_id === 'string' ? body.object_id : ''
  if (!/^[0-9a-f-]{36}$/i.test(objectId)) return error(400, 'INVALID_INPUT')
  const locale: AdviceLocale = ADVICE_LOCALES.includes(body?.locale) ? body.locale : 'fr'

  const { data: obj } = await admin.from('objects')
    .select('id, title, description, attributes, quantity, sale_price, sale_price_lot, market_value, value_currency')
    .eq('id', objectId).eq('user_id', user.id).maybeSingle()
  if (!obj) return error(404, 'OBJECT_NOT_FOUND')

  // Une fois par jour : la réponse gardée est rendue, sans rien dépenser.
  const { data: kept } = await admin.from('sale_advice').select('seller, buyer, locale, updated_at').eq('object_id', objectId).maybeSingle()
  if (kept && kept.locale === locale && Date.now() - new Date(kept.updated_at).getTime() < ADVICE_COOLDOWN_MS) {
    return ndjson([{ e: 'done', advice: { seller: kept.seller, buyer: kept.buyer }, updated_at: kept.updated_at, cached: true }])
  }

  const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } }, auth: { persistSession: false },
  })
  const { spend, error: spendError } = await spendAi(userClient, 'estimate_value')
  if (spendError || !spend) return error(500, 'INTERNAL_ERROR')
  if (!spend.ok) { const r = refusal(spend); return error(r.status, r.code) }
  const refundQuota = () => refundAi({ service: admin, user: userClient }, spend)

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
  if (!apiKey) { await refundQuota(); return error(500, 'CONFIG_ERROR') }

  const encoder = new TextEncoder()
  // La personne ferme la fenêtre : le flux est annulé, l'appel au modèle
  // aussi, et le quota rendu — rien n'est gardé.
  const cancelled = new AbortController()
  const stream = new ReadableStream({
    cancel() { cancelled.abort() },
    async start(controller) {
      const send = (ev: unknown) => controller.enqueue(encoder.encode(`${JSON.stringify(ev)}\n`))
      const startedAt = Date.now()
      const usage = { input_tokens: 0, output_tokens: 0 }
      let searches = 0
      const seen: string[] = []
      const results: AdviceSource[] = []
      const advice = emptyAdvice()
      let raw = ''
      try {
        const res = await fetch(CLAUDE_API_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': ANTHROPIC_VERSION },
          signal: cancelled.signal,
          body: JSON.stringify({
            model: CLAUDE_MODEL, max_tokens: 2000, stream: true, system: adviceSystem(locale),
            tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3 }],
            messages: [{
              role: 'user',
              content: adviceMessage({
                title: obj.title, description: obj.description, attributes: obj.attributes, quantity: obj.quantity,
                price: obj.sale_price_lot ?? obj.sale_price, currency: obj.value_currency === '€' ? 'EUR' : obj.value_currency,
                marketValue: obj.market_value,
              }),
            }],
          }),
        })
        if (!res.ok || !res.body) {
          const e = await res.json().catch(() => ({}))
          throw new Error(`Claude API ${res.status}: ${e?.error?.message ?? res.statusText}`)
        }

        // Flux SSE d'Anthropic : recherches (server_tool_use), résultats
        // (web_search_tool_result, d'un bloc), puis le texte, ligne à ligne.
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
        let sse = '', text = '', toolInput = ''
        let inTool = false
        const flush = (final: boolean) => {
          const { lines, rest } = final ? { lines: [text], rest: '' } : splitLines(text)
          text = rest
          for (const l of lines) {
            raw += `${l}\n`
            const line = parseLine(l, seen)
            if (line && addLine(advice, line)) send({ e: 'line', line })
          }
        }
        for (;;) {
          const { value, done } = await reader.read()
          if (done) break
          sse += value
          const events = sse.split('\n\n')
          sse = events.pop() ?? ''
          for (const block of events) {
            const data = block.split('\n').find(l => l.startsWith('data: '))
            if (!data) continue
            const ev = JSON.parse(data.slice(6))
            if (ev.type === 'message_start') usage.input_tokens = ev.message?.usage?.input_tokens ?? 0
            else if (ev.type === 'content_block_start') {
              const b = ev.content_block
              if (b?.type === 'server_tool_use') { inTool = true; toolInput = '' }
              if (b?.type === 'web_search_tool_result' && Array.isArray(b.content)) {
                for (const r of searchedResults(b.content)) { seen.push(r.url); results.push(r) }
              }
            } else if (ev.type === 'content_block_delta') {
              if (ev.delta?.type === 'input_json_delta') toolInput += ev.delta.partial_json ?? ''
              if (ev.delta?.type === 'text_delta') { text += ev.delta.text ?? ''; flush(false) }
            } else if (ev.type === 'content_block_stop' && inTool) {
              inTool = false
              try { const q = JSON.parse(toolInput || '{}').query; if (typeof q === 'string') send({ e: 'search', q: q.slice(0, 120) }) } catch { /* recherche sans requête lisible */ }
            } else if (ev.type === 'message_delta') {
              usage.output_tokens = ev.usage?.output_tokens ?? usage.output_tokens
              if (ev.usage?.input_tokens) usage.input_tokens = Math.max(usage.input_tokens, ev.usage.input_tokens)
              searches = ev.usage?.server_tool_use?.web_search_requests ?? searches
            }
          }
        }
        flush(true)

        // Réponse sortie du format (Torix a discuté au lieu de lister) :
        // un petit appel sans recherche la remet en lignes, à partir des
        // mêmes pages. Les lieux ne viennent toujours que des pages vues.
        let repaired = false
        if (!advice.seller.places.length && raw.trim()) {
          repaired = true
          const fix = await fetch(CLAUDE_API_URL, {
            method: 'POST', signal: cancelled.signal,
            headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': ANTHROPIC_VERSION },
            body: JSON.stringify({
              model: CLAUDE_MODEL, max_tokens: 1800, system: repairSystem(locale),
              messages: [{ role: 'user', content: `Objet : ${obj.title}\n\nRéponse à récrire :\n${raw.slice(0, 6000)}\n\nPages trouvées :\n${results.slice(0, 30).map(r => `- ${r.title} — ${r.url}`).join('\n')}` }],
            }),
          }).then(r => r.ok ? r.json() : null).catch(() => null)
          if (fix) {
            usage.input_tokens += fix.usage?.input_tokens ?? 0
            usage.output_tokens += fix.usage?.output_tokens ?? 0
            const fixed = (fix.content ?? []).filter((b: { type: string }) => b.type === 'text').map((b: { text: string }) => b.text).join('')
            for (const l of fixed.split('\n')) {
              const line = parseLine(l, seen)
              if (line && addLine(advice, line)) send({ e: 'line', line })
            }
          }
        }
        // Dernier recours : les pages trouvées elles-mêmes, une par site.
        if (!advice.seller.places.length) {
          for (const r of pickSources(results, 6)) {
            const line = { t: 'place' as const, place: { platform: platformOf(r.url), name: r.title, url: r.url, why: '', verified: true } }
            if (addLine(advice, line)) send({ e: 'line', line })
          }
        }
        // Pour en savoir plus : les pages vues, une par site.
        advice.seller.sources = pickSources(results)
        if (advice.seller.sources.length) send({ e: 'sources', sources: advice.seller.sources })

        const ok = advice.seller.places.length > 0 || advice.buyer.checks.length > 0
        logAiUsage(admin, {
          userId: user.id, feature: 'sale_advice', model: CLAUDE_MODEL, usage, webSearches: searches,
          durationMs: Date.now() - startedAt,
          meta: { object_id: objectId, locale, searches, urls_seen: seen.length, places: advice.seller.places.length,
            verified: advice.seller.places.filter((p: AdvicePlace) => p.verified).length, repaired,
            ...(repaired || !ok ? { raw: raw.slice(0, 1500) } : {}) },
        })
        if (!ok) { await refundQuota(); send({ e: 'error', code: 'PARSE_ERROR' }); controller.close(); return }

        const updated_at = new Date().toISOString()
        const { error: saveError } = await admin.from('sale_advice').upsert({
          object_id: objectId, user_id: user.id, locale, seller: advice.seller, buyer: advice.buyer, model: CLAUDE_MODEL, updated_at,
        }, { onConflict: 'object_id' })
        if (saveError) console.error('[sale-advice] save', saveError.message)
        send({ e: 'done', advice, updated_at, cached: false })
      } catch (err) {
        if (cancelled.signal.aborted) {
          // Annulée : rien n'est gardé, le quota est rendu, le coût déjà engagé reste mesuré.
          await refundQuota()
          logAiUsage(admin, {
            userId: user.id, feature: 'sale_advice', model: CLAUDE_MODEL, usage, webSearches: searches,
            durationMs: Date.now() - startedAt, meta: { object_id: objectId, locale, searches, cancelled: true },
          })
          return
        }
        console.error('[sale-advice]', err)
        // Des idées déjà envoyées ne sont pas perdues pour autant : on ne rend le quota que si rien n'est sorti.
        if (!advice.seller.places.length && !advice.buyer.checks.length) await refundQuota()
        try { send({ e: 'error', code: 'INTERNAL_ERROR' }) } catch { /* flux fermé */ }
      }
      try { controller.close() } catch { /* flux déjà annulé */ }
    },
  })
  return new Response(stream, { status: 200, headers: { ...CORS_HEADERS, 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' } })
})

function ndjson(events: unknown[]) {
  return new Response(events.map(e => `${JSON.stringify(e)}\n`).join(''), {
    status: 200, headers: { ...CORS_HEADERS, 'Content-Type': 'application/x-ndjson; charset=utf-8' },
  })
}
function error(status: number, code: string) {
  return new Response(JSON.stringify({ error: { code } }), { status, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } })
}
