// Atelier Gobelins (strategie/atelier-gobelins.md, voie A) : comptes
// étudiants créés d'avance sur la PRÉ-PROD, sans aucun e-mail.
//
// Module sans dépendance (testé par __tests__/atelierAccounts.test.ts) ;
// le script qui s'en sert : scripts/preprod-atelier-comptes.ts.
//
// - Adresses en `.invalid` (domaine réservé, RFC 2606) : aucun e-mail ne
//   peut y arriver, et personne ne donne d'adresse personnelle.
// - Lot étiqueté dans `user_metadata.seed_batch` : la remise à zéro ne
//   touche qu'aux comptes qui portent l'étiquette ET l'adresse du lot.
// - Pré-prod seulement : réf. de la pré-prod exigée, réf. de la prod refusée.

export const PREPROD_REF = 'qjcwunmfhgkflebguoxo'
export const PROD_REF = 'jsduaelevpwflvwhhhvx'
export const BATCH = 'atelier-gobelins'
export const ACCOUNT_DOMAIN = 'atelier.tiroir.invalid'
export const MAX_ACCOUNTS = 40

/** Lève une erreur si l'adresse Supabase n'est pas celle de la pré-prod. */
export function assertPreprod(supabaseUrl: string): void {
  let host = ''
  try { host = new URL(supabaseUrl).hostname } catch { /* refusé plus bas */ }
  if (host.includes(PROD_REF)) throw new Error('Base de PROD : refusé.')
  if (host !== `${PREPROD_REF}.supabase.co`) throw new Error(`Pré-prod seulement (${PREPROD_REF}.supabase.co).`)
}

export function accountEmail(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > MAX_ACCOUNTS) throw new Error(`Numéro de compte hors limites (1 à ${MAX_ACCOUNTS}).`)
  return `etudiant${String(n).padStart(2, '0')}@${ACCOUNT_DOMAIN}`
}

// Sans caractères qui se confondent à l'écrit (0/o, 1/l/i) : se recopie
// depuis une carte imprimée sur un téléphone.
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'

/** 12 caractères en trois groupes (ex. « k7mq-x3pa-9fhw ») : ~59 bits. */
export function generatePassword(randomInt: (max: number) => number): string {
  const groups: string[] = []
  for (let g = 0; g < 3; g++) {
    let s = ''
    for (let i = 0; i < 4; i++) s += ALPHABET[randomInt(ALPHABET.length)]
    groups.push(s)
  }
  return groups.join('-')
}

/** Métadonnées d'un compte du lot : le code rattache le compte à la promotion (déclencheur attach_student_cohort). */
export function accountMetadata(cohortCode: string) {
  const code = cohortCode.trim().toUpperCase()
  if (!/^[A-Z0-9-]{4,32}$/.test(code)) throw new Error('Code de promotion invalide (majuscules, chiffres, tirets, 4 à 32).')
  return { student_cohort_code: code, locale: 'fr', seed_batch: BATCH }
}

type UserLike = { email?: string | null; user_metadata?: Record<string, unknown> | null }

/** Compte du lot : l'étiquette ET l'adresse, jamais l'une sans l'autre. */
export function isBatchAccount(u: UserLike): boolean {
  const email = (u.email ?? '').toLowerCase()
  return u.user_metadata?.seed_batch === BATCH && /^etudiant\d{2}@/.test(email) && email.endsWith(`@${ACCOUNT_DOMAIN}`)
}

/** Les cartes ne doivent jamais finir dans le dépôt (mots de passe en clair). */
export function assertOutsideRepo(cardsPath: string, repoRoot: string): void {
  const norm = (p: string) => p.replace(/\/+$/, '')
  const root = norm(repoRoot)
  if (!cardsPath.startsWith('/')) throw new Error('Chemin des cartes : absolu, hors du dépôt.')
  if (norm(cardsPath) === root || cardsPath.startsWith(`${root}/`)) throw new Error('Les cartes contiennent des mots de passe : hors du dépôt.')
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function loginUrl(site: string): string {
  return `${site.replace(/\/+$/, '')}/login?next=${encodeURIComponent('/etudiants/atelier')}`
}

/** Planche de cartes à imprimer (A4, 8 par page). */
export function cardsHtml(site: string, accounts: { email: string; password: string }[]): string {
  const url = escapeHtml(loginUrl(site))
  const cards = accounts.map(a => `
    <div class="carte">
      <p class="titre">Tiroir — atelier Gobelins</p>
      <p>Ouvre <strong>${url}</strong></p>
      <p>Adresse : <code>${escapeHtml(a.email)}</code></p>
      <p>Mot de passe : <code>${escapeHtml(a.password)}</code></p>
      <p class="note">Compte de démonstration, supprimé après l’atelier. Ne mets que des photos d’objets.</p>
    </div>`).join('')
  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><title>Cartes — atelier Gobelins</title>
<style>
  @page { size: A4; margin: 10mm; }
  body { font-family: -apple-system, system-ui, sans-serif; margin: 0; }
  .planche { display: grid; grid-template-columns: 1fr 1fr; gap: 6mm; }
  .carte { border: 1px dashed #999; padding: 5mm; height: 60mm; box-sizing: border-box; break-inside: avoid; font-size: 11pt; }
  .titre { font-weight: 700; margin: 0 0 3mm; }
  .carte p { margin: 0 0 2mm; word-break: break-all; }
  code { font-size: 13pt; }
  .note { font-size: 8.5pt; color: #555; }
</style></head>
<body><div class="planche">${cards}</div></body></html>
`
}
