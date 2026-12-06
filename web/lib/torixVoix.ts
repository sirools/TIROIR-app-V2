// Torix Voix — faire dire des paroles à une voix de synthèse et les
// exporter en MP3 (pour un vocoder dans Ableton : la voix parle, elle ne
// chante pas). Page : pages/admin/torix-voix.tsx ; synthèse côté serveur :
// pages/api/torix/voix.ts (Google Cloud Text-to-Speech, voix Standard).
//
// Module sans dépendance Next ni navigateur, lu par la page et par l'API.
// Aucun savoir de Torix ici : seulement des réglages et des calculs.

export type VoixLangue = 'fr' | 'en'
export type VoixVitesse = 'lente' | 'normale'

export type Voix = { id: string; label: string }

/** Voix Standard seulement (budget) : jamais Wavenet, Neural2, Studio ni Chirp. */
export const VOIX: Record<VoixLangue, { languageCode: string; voix: Voix[] }> = {
  fr: {
    languageCode: 'fr-FR',
    voix: [
      { id: 'fr-FR-Standard-A', label: 'Voix A (féminine)' },
      { id: 'fr-FR-Standard-B', label: 'Voix B (masculine)' },
      { id: 'fr-FR-Standard-C', label: 'Voix C (féminine)' },
    ],
  },
  en: {
    languageCode: 'en-US',
    voix: [
      { id: 'en-US-Standard-C', label: 'Voix C (féminine)' },
      { id: 'en-US-Standard-D', label: 'Voix D (masculine)' },
      { id: 'en-US-Standard-F', label: 'Voix F (féminine)' },
    ],
  },
}

export const VITESSES: Record<VoixVitesse, number> = { lente: 0.85, normale: 1 }

/** Hauteur en demi-tons (Google accepte −20 à +20 ; on reste raisonnable). */
export const HAUTEUR_MIN = -6
export const HAUTEUR_MAX = 6

/** Plafond d'une génération, tous couplets confondus. */
export const MAX_CARACTERES = 5000

/** Google refuse plus de 5 000 octets par appel ; on garde de la marge. */
export const MAX_OCTETS_PAR_APPEL = 4500

/** Silence entre deux couplets dans le fichier complet, produit par Google. */
export const SSML_SILENCE = '<speak><break time="1s"/></speak>'

export type VoixRequete = {
  texte: string
  langue: VoixLangue
  voix: string
  vitesse: VoixVitesse
  hauteur: number
  /** Vrai : renvoie la seconde de silence, avec la même voix et le même format. */
  silence?: boolean
}

/** Une ligne vide (même faite d'espaces) sépare deux couplets. */
export function couplets(texte: string): string[] {
  return texte
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t]*\n/)
    .map(c => c.trim())
    .filter(Boolean)
}

/** Caractères facturés pour des couplets (Google compte les caractères envoyés). */
export const caracteres = (cs: string[]) => cs.reduce((n, c) => n + c.length, 0)

/** « Été brûlant ! » → « ete-brulant ». */
export function slug(titre: string): string {
  const s = titre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/œ/gi, 'oe')
    .replace(/æ/gi, 'ae')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '')
  return s || 'sans-titre'
}

/** Numéro sur deux chiffres, pour que 10 passe après 09 dans un dossier. */
export const nomCouplet = (titre: string, n: number) => `torix_${slug(titre)}_${String(n).padStart(2, '0')}.mp3`
export const nomComplet = (titre: string) => `torix_${slug(titre)}_complet.mp3`

const octets = (s: string) => new TextEncoder().encode(s).length

/**
 * Découpe un couplet trop long pour un seul appel (5 000 octets, un accent
 * en compte deux) : entre deux lignes d'abord, puis entre deux phrases, puis
 * entre deux mots. Un couplet court reste d'un seul tenant.
 */
export function morceaux(texte: string, max = MAX_OCTETS_PAR_APPEL): string[] {
  if (octets(texte) <= max) return [texte]
  // Phrases ou lignes, espaces compris : recollées, elles redonnent le texte.
  const phrases = texte.match(/[^.!?…;:\n]*(?:[.!?…;:]+|\n|$)\s*/g)!.filter(Boolean)
  const pieces = phrases.flatMap(p => (octets(p) <= max ? [p] : p.match(/\S+\s*/g)!))
  const out: string[] = []
  let cur = ''
  for (const p of pieces) {
    if (cur && octets(cur + p) > max) {
      out.push(cur.trim())
      cur = p
    } else {
      cur += p
    }
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}

/** Valide une requête de la page ; renvoie un message clair, ou null. */
export function erreurRequete(r: Partial<VoixRequete>): string | null {
  if (r.langue !== 'fr' && r.langue !== 'en') return 'Langue inconnue : FR ou EN.'
  if (!VOIX[r.langue].voix.some(v => v.id === r.voix)) return 'Voix inconnue pour cette langue.'
  if (r.vitesse !== 'lente' && r.vitesse !== 'normale') return 'Vitesse inconnue : lente ou normale.'
  if (typeof r.hauteur !== 'number' || !Number.isFinite(r.hauteur) || r.hauteur < HAUTEUR_MIN || r.hauteur > HAUTEUR_MAX) {
    return `Hauteur entre ${HAUTEUR_MIN} et +${HAUTEUR_MAX} demi-tons.`
  }
  if (r.silence) return null
  const texte = typeof r.texte === 'string' ? r.texte.trim() : ''
  if (!texte) return 'Le texte est vide : colle d’abord des paroles.'
  if (texte.length > MAX_CARACTERES) {
    return `Trop long : ${texte.length.toLocaleString('fr-FR')} caractères, ${MAX_CARACTERES.toLocaleString('fr-FR')} au plus par génération.`
  }
  return null
}

/** Saute une étiquette ID3v2 en tête de fichier, s'il y en a une. */
function sansId3(mp3: Uint8Array): Uint8Array {
  if (mp3.length < 10 || mp3[0] !== 0x49 || mp3[1] !== 0x44 || mp3[2] !== 0x33) return mp3
  const taille = ((mp3[6] & 0x7f) << 21) | ((mp3[7] & 0x7f) << 14) | ((mp3[8] & 0x7f) << 7) | (mp3[9] & 0x7f)
  const footer = mp3[5] & 0x10 ? 10 : 0
  return mp3.subarray(Math.min(mp3.length, 10 + taille + footer))
}

/**
 * Met des MP3 bout à bout. Tous viennent de la même voix et du même format
 * (Google, même réglage) : les trames s'enchaînent telles quelles. Les
 * étiquettes ID3 sont retirées pour ne pas se retrouver au milieu du son.
 */
export function assembler(parts: Uint8Array[]): Uint8Array {
  const nus = parts.map(sansId3)
  const out = new Uint8Array(nus.reduce((n, p) => n + p.length, 0))
  let i = 0
  for (const p of nus) {
    out.set(p, i)
    i += p.length
  }
  return out
}

/** Les couplets, séparés par la seconde de silence. */
export function assemblerAvecSilences(couplets: Uint8Array[], silence: Uint8Array): Uint8Array {
  return assembler(couplets.flatMap((c, i) => (i === 0 ? [c] : [silence, c])))
}
