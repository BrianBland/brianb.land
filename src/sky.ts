import { random } from './landscape.ts'

const rng = random(773)
const flakes = Array.from({ length: 290 }, () => [rng(), rng(), rng(), rng()])
// Multiply a fixed curtain of fine rays by a slower travelling wave.
const ray = Array.from({ length: 2048 }, () => 0.65 + rng() * 0.35)
export function sky(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pitch: number,
  time: number,
  flags: number,
  ink: string[],
  /** 1 at night, 0 by day. */
  dark = 1,
  hour = 0,
  /** The sky above the hills, in LCD cells, and cells per canvas unit. */
  clip?: Path2D,
  cell = 1,
) {
  ctx.save()
  if (flags & 4) {
    ctx.globalCompositeOperation = 'screen'
    const t = time * 0.17
    const ribbon = ctx.createLinearGradient(0, -1, 0, 0)
    ribbon.addColorStop(0, 'transparent')
    ribbon.addColorStop(0.43, ink[7])
    ribbon.addColorStop(0.89, ink[10])
    ribbon.addColorStop(0.96, ink[20])
    ribbon.addColorStop(1, 'transparent')
    for (let j = 0; j < 2; j++) {
      for (let i = 0; i < w / pitch; i++) {
        const u = (i * pitch) / w
        const x = u * 7 + j * 1.7
        const f =
          Math.sin(x * 1.36 + t) + 0.36 * Math.sin(x * 3.1 - t * 0.56) + 0.145 * Math.cos(x * 5.7 + t)
        const fade = 0.25 + 0.75 * Math.pow(Math.abs(u - 0.48) * 1.8, 1.4)
        const bottom = h * (0.497 + j * 0.037 + f * 0.059 + 0.013 * Math.cos(x * 2 + t))
        const len = h * (0.23 + 0.054 * Math.sin(x * 2 + t) + 0.025 * ray[i % 2048])
        ctx.save()
        ctx.translate(i * pitch, Math.round(bottom / pitch) * pitch)
        ctx.scale(1, len)
        ctx.globalAlpha = dark * (j ? 0.31 : 0.44) * fade * ray[i % 2048] * (0.78 + 0.22 * Math.sin(x * 4 + t))
        ctx.fillStyle = ribbon
        ctx.fillRect(0, -1, pitch + 0.15, 1)
        ctx.restore()
      }
    }
  }
  ctx.globalCompositeOperation = 'source-over'
  // The moon rides opposite the sun and sets behind the hills.
  const moonHour = (hour + 12) % 24
  const rise = Math.sin(((moonHour - 6) / 12) * Math.PI)
  if (flags & 8 && rise > -0.15) {
    const ring = (flags & 3) === 1
    const x = w * (0.15 + 0.7 * ((moonHour - 6) / 12)),
      y = h * (0.62 - 0.5 * rise)
    if (clip) {
      ctx.save()
      ctx.scale(cell, cell)
      ctx.clip(clip)
      ctx.scale(1 / cell, 1 / cell)
    }
    const radius = Math.max(2, Math.round((Math.min(w, h) * (ring ? 0.088 : 0.036)) / pitch))
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(pitch, pitch)
    const glow = ctx.createRadialGradient(0, 0, radius * 0.55, 0, 0, radius * 2.8)
    glow.addColorStop(0, ink[10])
    glow.addColorStop(1, 'transparent')
    ctx.globalAlpha = 0.3 * dark
    ctx.fillStyle = glow
    ctx.fillRect(-radius * 3, -radius * 3, radius * 6, radius * 6)
    ctx.globalAlpha = 0.35 + 0.65 * dark
    for (let j = -radius; j <= radius; j++) {
      const half = Math.round(Math.sqrt(radius * radius - j * j))
      const cutY = j + Math.round(0.28 * radius)
      const cut =
        ring || Math.abs(cutY) > radius
          ? half
          : Math.round(0.4 * radius - Math.sqrt(radius * radius - cutY * cutY))
      ctx.fillStyle = ink[ring ? Math.round(11 - (2 * j) / radius) : 18]
      if (cut + half > 0) ctx.fillRect(-half, j, cut + half, 1)
    }
    if (ring)
      for (let i = -2 * radius; i <= 2 * radius; i++) {
        const lift = Math.sqrt(1 - ((i / radius) * 0.5) ** 2) * radius * 0.22
        const j = Math.round(-i * 0.32 + lift)
        ctx.fillStyle = ink[8]
        ctx.fillRect(i, j, 1, 2)
        ctx.fillStyle = ink[14]
        ctx.fillRect(i, j, 1, 1)
        if (Math.abs(i) > radius) ctx.fillRect(i, Math.round(-i * 0.32 - lift), 1, 1)
      }
    ctx.restore()
    if (clip) ctx.restore()
  }
  if (flags & 32) {
    ctx.fillStyle = ink[21]
    for (const [x, y, a, b] of flakes) {
      const v = (y + time * (0.024 + 0.055 * a)) % 1
      ctx.globalAlpha = 0.18 + 0.62 * b
      const size = Math.max(1, Math.floor((0.28 + a * 0.61) * pitch))
      ctx.fillRect(
        Math.floor(x * w + Math.sin(v * 11 + b * 60) * pitch * 4),
        Math.floor(v * h),
        size,
        size,
      )
    }
  }
  ctx.restore()
}
