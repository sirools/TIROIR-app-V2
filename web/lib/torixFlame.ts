// Mouvement de la flamme de Torix (composants/sales/TorixAdvice.tsx).
/**
 * Cap de la flamme au fil du temps : elle vacille autour du nord, entre le
 * vert et le violet d'une aurore boréale (palette de TorixOrb), puis, un
 * instant à chaque cycle, se tourne vers le sud — le petit feu, le cœur du
 * projet — avant de revenir. Plus vive quand Torix cherche.
 */
export function flameHeading(ms: number, busy = false): number {
  const cycle = busy ? 7000 : 11000
  const t = ms % cycle
  const sway = Math.sin(ms / (busy ? 420 : 760)) * 55 + Math.sin(ms / 1900) * 15
  const ease = (x: number) => x * x * (3 - 2 * x)
  const turn = cycle * 0.68, hold = cycle * 0.8, back = cycle * 0.9
  if (t < turn) return (sway + 360) % 360
  if (t < hold) return (sway + ease((t - turn) / (hold - turn)) * (180 - sway) + 360) % 360
  if (t < back) return 180 + Math.sin(ms / 300) * 12
  return (180 + ease((t - back) / (cycle - back)) * (sway + 360 - 180)) % 360
}
