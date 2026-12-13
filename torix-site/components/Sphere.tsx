// La sphère de l'accueil : des filaments de lumière qui coulent sur un globe
// sombre. Dessinée en WebGL, sans bibliothèque. Sans WebGL, il reste le halo
// posé en CSS par le parent. Mouvement réduit : une seule image, fixe.
import { useEffect, useRef } from 'react'

const VERT = `
attribute vec4 a;      // xyz sur la sphère, w : place le long du filament (0 à 1)
attribute float seed;
uniform float time, size;
uniform vec2 turn;
varying float light;
void main() {
  float cy = cos(turn.x), sy = sin(turn.x), cx = cos(turn.y), sx = sin(turn.y);
  vec3 p = a.xyz;
  p = vec3(cy * p.x + sy * p.z, p.y, cy * p.z - sy * p.x);
  p = vec3(p.x, cx * p.y - sx * p.z, sx * p.y + cx * p.z);
  float rim = pow(1.0 - abs(p.z), 2.6);
  float flow = fract(a.w - time * 0.07 + seed);
  float pulse = smoothstep(0.75, 1.0, flow);
  float ends = smoothstep(0.0, 0.12, a.w) * smoothstep(1.0, 0.85, a.w);
  light = ends * (p.z > 0.0 ? 1.0 : 0.3) * (0.15 + rim * 0.95 + pulse * 0.5);
  gl_Position = vec4(p.xy * 0.9, 0.0, 1.0);
  gl_PointSize = size * (0.8 + pulse * 1.4);
}`
const FRAG = `
precision mediump float;
uniform float dots;
varying float light;
void main() {
  float k = light * dots;
  if (dots > 1.0) k *= smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5));
  vec3 c = mix(vec3(0.03, 0.20, 1.0), vec3(0.45, 0.85, 1.0), clamp(light * 0.8, 0.0, 1.0));
  gl_FragColor = vec4(c * k, k * 0.6);
}`

type V3 = [number, number, number]
// Petit générateur à graine fixe : la même sphère à chaque visite.
function random(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
}

/** Filaments : on suit, sur la sphère, la pente d'un relief fait de vagues. */
function filaments(lines: number, steps: number) {
  const rnd = random(23)
  const waves = Array.from({ length: 12 }, (_, i) => {
    const f = 2.2 + i * 0.5
    const k: V3 = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]
    const len = Math.hypot(...k) || 1
    return { k: [(k[0] / len) * f, (k[1] / len) * f, (k[2] / len) * f] as V3, o: rnd() * 6.28, a: 1 / (f * f) }
  })
  const data = new Float32Array(lines * steps * 2 * 5)
  let n = 0
  for (let l = 0; l < lines; l++) {
    const z = rnd() * 2 - 1
    const t = rnd() * Math.PI * 2
    const r = Math.sqrt(1 - z * z)
    let p: V3 = [r * Math.cos(t), r * Math.sin(t), z]
    const seed = rnd()
    for (let s = 0; s < steps; s++) {
      const g: V3 = [0, 0, 0]
      for (const w of waves) {
        const c = Math.cos(w.k[0] * p[0] + w.k[1] * p[1] + w.k[2] * p[2] + w.o) * w.a
        g[0] += w.k[0] * c; g[1] += w.k[1] * c; g[2] += w.k[2] * c
      }
      const d = g[0] * p[0] + g[1] * p[1] + g[2] * p[2]
      const v: V3 = [g[0] - d * p[0], g[1] - d * p[1], g[2] - d * p[2]]
      // Un peu de rotation autour de la pente : les filaments s'enroulent.
      const c: V3 = [p[1] * v[2] - p[2] * v[1], p[2] * v[0] - p[0] * v[2], p[0] * v[1] - p[1] * v[0]]
      const q: V3 = [v[0] + c[0] * 0.8, v[1] + c[1] * 0.8, v[2] + c[2] * 0.8]
      const len = Math.hypot(...q) || 1
      const h = 0.017 * Math.min(1, len * 2.5)
      const e: V3 = [p[0] + (q[0] / len) * h, p[1] + (q[1] / len) * h, p[2] + (q[2] / len) * h]
      const m = Math.hypot(...e)
      const next: V3 = [e[0] / m, e[1] / m, e[2] / m]
      data.set([...p, s / steps, seed, ...next, (s + 1) / steps, seed], n)
      n += 10
      p = next
    }
  }
  return data
}

export default function Sphere({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const gl = canvas?.getContext('webgl', { alpha: true, antialias: true, powerPreference: 'low-power' })
    if (!canvas || !gl) return

    const program = gl.createProgram()!
    for (const [type, source] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return
    gl.useProgram(program)

    const small = window.matchMedia('(max-width: 800px)').matches
    const data = filaments(small ? 1000 : 2000, 52)
    const count = data.length / 5
    const buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
    const a = gl.getAttribLocation(program, 'a')
    const seed = gl.getAttribLocation(program, 'seed')
    gl.enableVertexAttribArray(a)
    gl.enableVertexAttribArray(seed)
    gl.vertexAttribPointer(seed, 1, gl.FLOAT, false, 20, 16)
    const u = (name: string) => gl.getUniformLocation(program, name)
    const [uTime, uSize, uTurn, uDots] = [u('time'), u('size'), u('turn'), u('dots')]
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)

    const still = window.matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0
    let visible = true
    let time = 4
    let last = 0
    const aim = { x: 0, y: 0 }
    const look = { x: 0, y: 0 }

    const draw = () => {
      const dpr = canvas.width / (canvas.clientWidth || 1)
      look.x += (aim.x - look.x) * 0.04
      look.y += (aim.y - look.y) * 0.04
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.uniform1f(uTime, time)
      gl.uniform2f(uTurn, time * 0.06 + look.x * 0.35, 0.3 + look.y * 0.25)
      gl.uniform1f(uSize, 1.7 * dpr)
      gl.vertexAttribPointer(a, 4, gl.FLOAT, false, 20, 0)
      gl.vertexAttribPointer(seed, 1, gl.FLOAT, false, 20, 16)
      gl.uniform1f(uDots, 0.55)
      gl.drawArrays(gl.LINES, 0, count)
      // Un grain de lumière tous les quatre segments.
      gl.vertexAttribPointer(a, 4, gl.FLOAT, false, 160, 0)
      gl.vertexAttribPointer(seed, 1, gl.FLOAT, false, 160, 16)
      gl.uniform1f(uDots, 1.3)
      gl.drawArrays(gl.POINTS, 0, Math.floor(count / 8))
    }
    const loop = (now: number) => {
      time += Math.min(0.05, (now - last) / 1000)
      last = now
      draw()
      frame = requestAnimationFrame(loop)
    }
    const restart = () => {
      cancelAnimationFrame(frame)
      if (still.matches) draw()
      else if (visible && !document.hidden) {
        last = performance.now()
        frame = requestAnimationFrame(loop)
      }
    }
    const resize = new ResizeObserver(() => {
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      canvas.width = Math.round(canvas.clientWidth * dpr)
      canvas.height = Math.round(canvas.clientHeight * dpr)
      draw()
    })
    const seen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      restart()
    })
    const onMove = (e: PointerEvent) => {
      aim.x = (e.clientX / window.innerWidth) * 2 - 1
      aim.y = (e.clientY / window.innerHeight) * 2 - 1
    }
    resize.observe(canvas)
    seen.observe(canvas)
    still.addEventListener('change', restart)
    document.addEventListener('visibilitychange', restart)
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      resize.disconnect()
      seen.disconnect()
      still.removeEventListener('change', restart)
      document.removeEventListener('visibilitychange', restart)
      window.removeEventListener('pointermove', onMove)
      gl.deleteBuffer(buffer)
      gl.deleteProgram(program)
    }
  }, [])

  return <canvas ref={ref} className={className} aria-hidden="true" />
}
