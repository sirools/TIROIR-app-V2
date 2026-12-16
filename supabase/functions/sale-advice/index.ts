// ================================================================
// sale-advice/index.ts — « Demander conseil à Torix » sur une vente.
//
// POST /functions/v1/sale-advice   Auth : JWT du vendeur
// Body : { object_id: string, locale?: 'fr'|'en'|'es'|'de' }
//
// Un appel Claude Haiku avec recherche web (3 recherches au plus) : où se
// trouvent les acheteurs (groupes, forums, sites), à qui et comment vendre,
// et pour l'acheteur, quoi vérifier et quelles questions poser. Gardé dans
// sale_advice : les acheteurs lisent la même réponse, sans nouvel appel.
// Refait au plus une fois par jour et par objet. Compté comme une
// estimation dans le quota du vendeur (même nature : recherche web).
// Règles pures et garde-fou des liens : _shared/saleAdvice.ts.
// ================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { refundAi, refusal, spendAi } from '../_shared/aiSpend.ts'
import { logAiUsage } from '../_shared/aiUsage.ts'
import {
  ADVICE_COOLDOWN_MS, ADVICE_LOCALES, type AdviceLocale,
  adviceMessage, adviceSystem, parseAdvice, searchedUrls,
} from '../_shared/saleAdvice.ts'

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const CLAUDE_API_URL = 'https://api.anthropic.com/v1/messages'
const CLAUDE_MODEL = 'claude-haiku-4-5'
const ANTHROPIC_VERSION = '2023-06-01'
const MAX_TURNS = 4

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS_HEADERS })
  let refundQuota: () => Promise<unknown> = async () => {}
  try {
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
      return json({ seller: kept.seller, buyer: kept.buyer, updated_at: kept.updated_at, cached: true })
    }

    const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authHeader } }, auth: { persistSession: false },
    })
    const { spend, error: spendError } = await spendAi(userClient, 'estimate_value')
    if (spendError || !spend) return error(500, 'INTERNAL_ERROR')
    if (!spend.ok) { const r = refusal(spend); return error(r.status, r.code) }
    refundQuota = () => refundAi({ service: admin, user: userClient }, spend)

    const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
    if (!apiKey) { await refundQuota(); return error(500, 'CONFIG_ERROR') }

    const messages: Array<{ role: string; content: unknown }> = [{
      role: 'user',
      content: adviceMessage({
        title: obj.title, description: obj.description, attributes: obj.attributes, quantity: obj.quantity,
        price: obj.sale_price_lot ?? obj.sale_price, currency: obj.value_currency === '€' ? 'EUR' : obj.value_currency,
        marketValue: obj.market_value,
      }),
    }]
    const startedAt = Date.now()
    const usage = { input_tokens: 0, output_tokens: 0 }
    let searches = 0
    const seen: string[] = []
    let finalText = ''

    // La recherche web tourne chez Anthropic ; une réponse « pause_turn »
    // se reprend en renvoyant la conversation telle quelle.
    for (let turn = 0; turn < MAX_TURNS; turn++) {
      const res = await fetch(CLAUDE_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': ANTHROPIC_VERSION },
        body: JSON.stringify({
          model: CLAUDE_MODEL, max_tokens: 1500, system: adviceSystem(locale), messages,
          tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3 }],
        }),
      })
      if (!res.ok) {
        const e = await res.json().catch(() => ({}))
        throw new Error(`Claude API ${res.status}: ${e?.error?.message ?? res.statusText}`)
      }
      const out = await res.json()
      usage.input_tokens += out.usage?.input_tokens ?? 0
      usage.output_tokens += out.usage?.output_tokens ?? 0
      searches += out.usage?.server_tool_use?.web_search_requests ?? 0
      seen.push(...searchedUrls(out.content))
      messages.push({ role: 'assistant', content: out.content })
      if (out.stop_reason === 'pause_turn') continue
      finalText = (out.content ?? []).filter((b: { type: string }) => b.type === 'text').map((b: { text: string }) => b.text).join('')
      break
    }

    logAiUsage(admin, {
      userId: user.id, feature: 'sale_advice', model: CLAUDE_MODEL, usage, webSearches: searches,
      durationMs: Date.now() - startedAt, meta: { object_id: objectId, locale, searches, urls_seen: seen.length },
    })

    const advice = parseAdvice(finalText, seen)
    if (!advice) { await refundQuota(); return error(422, 'PARSE_ERROR') }

    const updated_at = new Date().toISOString()
    const { error: saveError } = await admin.from('sale_advice').upsert({
      object_id: objectId, user_id: user.id, locale, seller: advice.seller, buyer: advice.buyer, model: CLAUDE_MODEL, updated_at,
    }, { onConflict: 'object_id' })
    if (saveError) console.error('[sale-advice] save', saveError.message)
    return json({ ...advice, updated_at, cached: false })
  } catch (err) {
    console.error('[sale-advice]', err)
    await refundQuota()
    return error(500, 'INTERNAL_ERROR')
  }
})

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } })
}
function error(status: number, code: string) {
  return new Response(JSON.stringify({ error: { code } }), { status, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } })
}
