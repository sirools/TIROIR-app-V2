// Coffre du fondateur : chiffrement des pièces justificatives dans le
// navigateur, avant tout envoi. Le serveur, la base et le seau ne voient que
// des blocs illisibles ; la phrase secrète et la clé ne quittent jamais le
// navigateur (la clé vit en mémoire, le temps de la session de la page).
//
// - Clé : PBKDF2-SHA256 (600 000 itérations, sel aléatoire de 16 octets) →
//   AES-GCM 256, non exportable.
// - Témoin : un texte connu chiffré avec la clé, stocké avec le sel, pour
//   dire « phrase incorrecte » sans jamais stocker la phrase.
// - Bloc : « TRX1 » + IV (12 octets) + chiffré de
//   [longueur de l'en-tête (4 octets)] [en-tête JSON {name, type}] [fichier].
//
// Phrase oubliée = documents perdus : aucune porte de secours, par conception.
// Module sans dépendance (WebCrypto), testable sous Node.

const MAGIC = new Uint8Array([0x54, 0x52, 0x58, 0x31]) // « TRX1 »
const CHECK = 'coffre-tiroir-ok'
export const ITERATIONS = 600_000

const enc = new TextEncoder()
const dec = new TextDecoder()
const subtle = () => globalThis.crypto.subtle

export const toB64 = (b: Uint8Array) => {
  let s = ''
  for (const x of b) s += String.fromCharCode(x)
  return btoa(s)
}
export const fromB64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0))

/** TypeScript 5.7 distingue les tableaux selon leur tampon : WebCrypto accepte les deux. */
const buf = (u: Uint8Array) => u as unknown as BufferSource

const random = (n: number) => globalThis.crypto.getRandomValues(new Uint8Array(n))

export async function deriveKey(passphrase: string, salt: Uint8Array, iterations = ITERATIONS): Promise<CryptoKey> {
  const base = await subtle().importKey('raw', buf(enc.encode(passphrase.normalize('NFC'))), 'PBKDF2', false, ['deriveKey'])
  return subtle().deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: buf(salt), iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export type CoffreHeader = { salt: string; checkIv: string; checkCt: string; iterations: number }

/** Premier usage : sel neuf et témoin, à enregistrer côté serveur. */
export async function createCoffre(passphrase: string): Promise<{ header: CoffreHeader; key: CryptoKey }> {
  const salt = random(16)
  const key = await deriveKey(passphrase, salt)
  const iv = random(12)
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv: buf(iv) }, key, buf(enc.encode(CHECK))))
  return { header: { salt: toB64(salt), checkIv: toB64(iv), checkCt: toB64(ct), iterations: ITERATIONS }, key }
}

/** Ouvre le coffre ; null si la phrase est incorrecte. */
export async function openCoffre(passphrase: string, h: CoffreHeader): Promise<CryptoKey | null> {
  const key = await deriveKey(passphrase, fromB64(h.salt), h.iterations)
  try {
    const pt = await subtle().decrypt({ name: 'AES-GCM', iv: buf(fromB64(h.checkIv)) }, key, buf(fromB64(h.checkCt)))
    return dec.decode(pt) === CHECK ? key : null
  } catch {
    return null
  }
}

export async function encryptFile(key: CryptoKey, file: { name: string; type: string; bytes: Uint8Array }): Promise<Uint8Array> {
  const header = enc.encode(JSON.stringify({ name: file.name.slice(0, 200), type: file.type.slice(0, 100) }))
  const plain = new Uint8Array(4 + header.length + file.bytes.length)
  new DataView(plain.buffer).setUint32(0, header.length)
  plain.set(header, 4)
  plain.set(file.bytes, 4 + header.length)
  const iv = random(12)
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv: buf(iv) }, key, buf(plain)))
  const out = new Uint8Array(MAGIC.length + iv.length + ct.length)
  out.set(MAGIC, 0)
  out.set(iv, MAGIC.length)
  out.set(ct, MAGIC.length + iv.length)
  return out
}

export async function decryptFile(key: CryptoKey, blob: Uint8Array): Promise<{ name: string; type: string; bytes: Uint8Array }> {
  if (blob.length < 4 + 12 + 16 || !MAGIC.every((b, i) => blob[i] === b)) throw new Error('FORMAT')
  const iv = blob.slice(4, 16)
  const plain = new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: buf(iv) }, key, buf(blob.slice(16))))
  const n = new DataView(plain.buffer).getUint32(0)
  const header = JSON.parse(dec.decode(plain.slice(4, 4 + n))) as { name: string; type: string }
  return { name: header.name, type: header.type, bytes: plain.slice(4 + n) }
}

// ── Cases du dossier ─────────────────────────────────────────────────────

export type Slot = { id: string; label: string; hint?: string; group: string }

/** Pièces d'un dossier de crédit immobilier (courtier, banque). */
export function coffreSlots(now = new Date()): Slot[] {
  const y = now.getFullYear()
  const avis: Slot[] = [0, 1, 2, 3].map(i => ({
    id: `avis-${y - i}`,
    label: `Avis d’imposition ${y - i}`,
    hint: `revenus ${y - i - 1}`,
    group: 'Impôts',
  }))
  return [
    ...avis,
    { id: 'identite', label: 'Pièce d’identité', group: 'Identité' },
    { id: 'domicile', label: 'Justificatif de domicile', hint: 'moins de 3 mois', group: 'Identité' },
    { id: 'situation', label: 'PACS, mariage ou livret de famille', group: 'Identité' },
    { id: 'contrat-travail', label: 'Contrat de travail', group: 'Revenus' },
    { id: 'bulletins', label: 'Bulletins de salaire', hint: 'les 3 derniers', group: 'Revenus' },
    { id: 'revenus-co', label: 'Revenus du co-emprunteur', hint: 'bulletins, attestations France Travail…', group: 'Revenus' },
    { id: 'activite', label: 'Activité indépendante', hint: 'déclarations de chiffre d’affaires, bilans', group: 'Revenus' },
    { id: 'releves-perso', label: 'Relevés de comptes personnels', hint: 'les 3 derniers mois', group: 'Comptes' },
    { id: 'releves-pro', label: 'Relevés du compte pro', hint: 'les 3 derniers mois', group: 'Comptes' },
    { id: 'epargne', label: 'Épargne et PERCO', hint: 'relevés à jour', group: 'Comptes' },
    { id: 'credits', label: 'Tableaux d’amortissement des crédits en cours', group: 'Comptes' },
    { id: 'garantie', label: 'Titre de propriété du bien en garantie', group: 'Projet' },
    { id: 'compromis', label: 'Compromis de vente', group: 'Projet' },
    { id: 'autres', label: 'Autres pièces', group: 'Projet' },
  ]
}

export const isSlotId = (s: unknown): s is string => typeof s === 'string' && /^[a-z0-9-]{1,40}$/.test(s)
