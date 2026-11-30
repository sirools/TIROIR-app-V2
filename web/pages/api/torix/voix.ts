// Torix Voix : un couplet (ou la seconde de silence) → un MP3, par Google
// Cloud Text-to-Speech, voix Standard. Réservé au propriétaire de Torix ;
// tout autre appelant reçoit un 404 (requireTorixOwnerApi).
//
// La clé, GOOGLE_TTS_API_KEY, reste sur le serveur (variable Vercel,
// restreinte à l'API Text-to-Speech) : elle ne part jamais au navigateur.
// La page appelle cette route une fois par couplet, puis assemble le
// fichier complet elle-même : chaque réponse reste petite et un couplet
// raté se relance seul.
import type { NextApiRequest, NextApiResponse } from 'next'
import { requireTorixOwnerApi } from '../../../lib/adminAuth'
import {
  assembler,
  erreurRequete,
  morceaux,
  SSML_SILENCE,
  VITESSES,
  VOIX,
  type VoixRequete,
} from '../../../lib/torixVoix'

const ENDPOINT = 'https://texttospeech.googleapis.com/v1/text:synthesize'

type Echec = { status: number; error: string; code: string }

/** Ce que Google répond, traduit en message clair pour la page. */
function echecGoogle(status: number, body: string): Echec {
  if (status === 429 || /RESOURCE_EXHAUSTED/.test(body)) {
    return { status: 429, code: 'quota', error: 'Quota Google Text-to-Speech dépassé. Réessaie dans un moment, ou vérifie les quotas dans la console Google Cloud.' }
  }
  if (status === 400 && /voice|Voice/.test(body)) {
    return { status: 502, code: 'voix', error: 'Google ne connaît pas cette voix. Choisis-en une autre.' }
  }
  if (status === 401 || status === 403) {
    return { status: 502, code: 'cle', error: 'Google refuse la clé : vérifie GOOGLE_TTS_API_KEY et que l’API Text-to-Speech est activée.' }
  }
  return { status: 502, code: 'google', error: `Google Text-to-Speech a répondu ${status}. Réessaie.` }
}

async function synthese(key: string, r: VoixRequete, input: { text: string } | { ssml: string }): Promise<Uint8Array | Echec> {
  let res: Response
  try {
    res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key },
      body: JSON.stringify({
        input,
        voice: { languageCode: VOIX[r.langue].languageCode, name: r.voix },
        audioConfig: { audioEncoding: 'MP3', speakingRate: VITESSES[r.vitesse], pitch: r.hauteur },
      }),
      signal: AbortSignal.timeout(25_000),
    })
  } catch {
    return { status: 504, code: 'reseau', error: 'Google Text-to-Speech ne répond pas. Réessaie.' }
  }
  if (!res.ok) return echecGoogle(res.status, await res.text().catch(() => ''))
  const { audioContent } = (await res.json()) as { audioContent?: string }
  if (!audioContent) return { status: 502, code: 'google', error: 'Google a renvoyé un son vide. Réessaie.' }
  return new Uint8Array(Buffer.from(audioContent, 'base64'))
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const user = await requireTorixOwnerApi(req, res)
  if (!user) return
  if (req.method !== 'POST') return res.status(405).end()

  const r = (req.body ?? {}) as Partial<VoixRequete>
  const invalide = erreurRequete(r)
  if (invalide) return res.status(400).json({ code: 'requete', error: invalide })
  const requete = r as VoixRequete

  const key = process.env.GOOGLE_TTS_API_KEY?.trim()
  if (!key) {
    return res.status(503).json({ code: 'config', error: 'La synthèse vocale n’est pas configurée : GOOGLE_TTS_API_KEY manque côté serveur.' })
  }

  // Caractères envoyés à Google (ce qu'il facture), balises SSML comprises.
  const inputs = requete.silence
    ? [{ ssml: SSML_SILENCE }]
    : morceaux(requete.texte.trim()).map(text => ({ text }))
  const caracteres = inputs.reduce((n, i) => n + ('ssml' in i ? i.ssml.length : i.text.length), 0)

  const sons: Uint8Array[] = []
  for (const input of inputs) {
    const son = await synthese(key, requete, input)
    if (!(son instanceof Uint8Array)) return res.status(son.status).json({ code: son.code, error: son.error })
    sons.push(son)
  }

  const mp3 = assembler(sons)
  res.setHeader('Content-Type', 'audio/mpeg')
  res.setHeader('X-Torix-Caracteres', String(caracteres))
  return res.status(200).send(Buffer.from(mp3))
}
