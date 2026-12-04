// Indicateur de robustesse sous un champ de mot de passe : inscription,
// « Mon compte », réinitialisation. La règle est dans lib/password.ts ;
// seule la longueur bloque l'envoi, la robustesse est un conseil.
import { MIN_PASSWORD_LENGTH, passwordStrength, type PasswordStrength as Level } from '../../lib/password'
import { fill, useCopy } from '../../locales'

const STEPS: Record<Level, number> = { tooShort: 0, weak: 1, fair: 2, strong: 3 }
const COLORS: Record<Level, string> = {
  tooShort: 'var(--muted)',
  weak: 'var(--error)',
  fair: 'var(--orange)',
  strong: 'var(--success)',
}

export default function PasswordStrength({ password }: { password: string }) {
  const { t: { account: { common: t } } } = useCopy()
  if (!password) return null
  const level = passwordStrength(password)
  const color = COLORS[level]
  return (
    <div style={{ marginTop: 2 }}>
      <div
        role="meter"
        aria-label={t.passwordStrengthLabel}
        aria-valuemin={0}
        aria-valuemax={3}
        aria-valuenow={STEPS[level]}
        aria-valuetext={fill(t.passwordStrength[level], { count: password.length, min: MIN_PASSWORD_LENGTH })}
        style={{ display: 'flex', gap: 4 }}
      >
        {[1, 2, 3].map(i => (
          <span
            key={i}
            style={{
              flex: 1, height: 4, borderRadius: 2,
              background: STEPS[level] >= i ? color : 'var(--border)',
            }}
          />
        ))}
      </div>
      <span aria-live="polite" style={{ display: 'block', fontSize: 12, marginTop: 4, color: level === 'tooShort' ? 'var(--muted)' : color }}>
        {fill(t.passwordStrength[level], { count: password.length, min: MIN_PASSWORD_LENGTH })}
      </span>
    </div>
  )
}
