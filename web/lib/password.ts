// Règle commune des mots de passe du site : inscription, changement dans
// « Mon compte », réinitialisation. 12 caractères au moins (seule règle
// bloquante) ; la robustesse est indiquée, pas imposée, pour qu'une phrase
// de quelques mots reste le choix le plus simple.
//
// Supabase Auth garde sa propre longueur minimale (tableau de bord,
// Authentication → Providers → Email) : à régler aussi à 12, sinon un
// client qui contourne le site peut encore choisir un mot de passe court.

export const MIN_PASSWORD_LENGTH = 12

export type PasswordStrength = 'tooShort' | 'weak' | 'fair' | 'strong'

// Mots qu'on retrouve en tête des listes de mots de passe fuités, plus le
// nom du service. Comparés sans accents, sans casse ni chiffres autour.
const COMMON = [
  'password', 'motdepasse', 'azerty', 'qwerty', 'qwertz', 'abcdef', 'admin',
  'welcome', 'bienvenue', 'soleil', 'iloveyou', 'jetaime', 'contrasena',
  'passwort', 'senha', 'tiroir', 'letmein', 'football', 'dragon', 'monkey',
]

const SEQUENCES = ['0123456789', 'abcdefghijklmnopqrstuvwxyz', 'azertyuiop', 'qwertyuiop']

function normalize(pw: string): string {
  return pw.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

/** Vrai si le mot de passe repose surtout sur un mot ou une suite connue. */
function isPredictable(pw: string): boolean {
  const n = normalize(pw)
  if (new Set(n).size < 5) return true
  const letters = n.replace(/[^a-z]/g, '')
  if (COMMON.some(w => letters.includes(w) && letters.length - w.length < 6)) return true
  return SEQUENCES.some(seq => {
    for (let i = 0; i + 6 <= seq.length; i++) if (n.includes(seq.slice(i, i + 6))) return true
    return false
  })
}

export function passwordStrength(pw: string): PasswordStrength {
  if (pw.length < MIN_PASSWORD_LENGTH) return 'tooShort'
  if (isPredictable(pw)) return 'weak'
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^a-zA-Z0-9]/].filter(r => r.test(pw)).length
  const lengthBonus = pw.length >= 20 ? 3 : pw.length >= 16 ? 2 : 0
  const points = classes + lengthBonus
  if (points >= 4) return 'strong'
  if (points === 3) return 'fair'
  return 'weak'
}

export const isLongEnough = (pw: string) => pw.length >= MIN_PASSWORD_LENGTH
