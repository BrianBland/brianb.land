import { random } from './landscape.ts'
import { skyPath } from './environment.ts'

const rng = random(773)
const flakes = Array.from({ length: 290 }, () => [rng(), rng(), rng(), rng()])
// Multiply a fixed curtain of fine rays by a slower travelling wave.
const ray = Array.from({ length: 2048 }, () => 0.65 + rng() * 0.35)

const rgb = (css: string) => css.match(/\d+/g)!.slice(0, 3).map((n) => +n / 255)
/**
 * The curtains of light: two rows of columns, each a gradient from clear to
 * bright and back, laid on in screen. Hundreds of gradient strokes are slow
 * to draw, and the curtains drift slowly, so they're worked out into a layer
 * ten times a second and laid on in one stroke. Over an opaque
 * scene, screen with a premultiplied colour on black is the same blend.
 */
const curtain = { layer: null as HTMLCanvasElement | null, key: '', top: 0 }
const buffer = { light: new Float32Array(0) }
function curtains(ctx: CanvasRenderingContext2D, w: number, h: number, pitch: number, time: number, ink: string[], dark: number) {
  if (dark <= 0) return
  const step = Math.floor(time * 10)
  const key = [w, h, pitch, step, dark.toFixed(2), ink[7], ink[10], ink[20]].join()
  if (key !== curtain.key || !curtain.layer) {
    curtain.key = key
    curtain.layer ??= document.createElement('canvas')
    curtain.top = draw(curtain.layer, w, h, pitch, step / 10, ink, dark)
  }
  const layer = curtain.layer
  if (!layer.height) return
  ctx.save()
  ctx.globalCompositeOperation = 'screen'
  ctx.drawImage(layer, 0, curtain.top)
  ctx.restore()
}

/** The curtains into a layer covering only the rows they reach; returns its top. */
function draw(layer: HTMLCanvasElement, w: number, h: number, pitch: number, time: number, ink: string[], dark: number) {
  // Lay the columns out first, so only the rows they reach are touched.
  const t = time * 0.17
  const columns: [number, number, number, number][] = []
  let y0 = h,
    y1 = 0
  for (let j = 0; j < 2; j++) {
    for (let i = 0; i < w / pitch; i++) {
      const u = (i * pitch) / w
      const x = u * 7 + j * 1.7
      const f = Math.sin(x * 1.36 + t) + 0.36 * Math.sin(x * 3.1 - t * 0.56) + 0.145 * Math.cos(x * 5.7 + t)
      const fade = 0.25 + 0.75 * Math.pow(Math.abs(u - 0.48) * 1.8, 1.4)
      const bottom = h * (0.497 + j * 0.037 + f * 0.059 + 0.013 * Math.cos(x * 2 + t))
      const len = h * (0.23 + 0.054 * Math.sin(x * 2 + t) + 0.025 * ray[i % 2048])
      const alpha = dark * (j ? 0.31 : 0.44) * fade * ray[i % 2048] * (0.78 + 0.22 * Math.sin(x * 4 + t))
      const foot = Math.round(bottom / pitch) * pitch
      columns.push([i, foot, len, alpha])
      y0 = Math.min(y0, Math.max(0, Math.ceil(foot - len - 0.5)))
      y1 = Math.max(y1, Math.min(h, foot))
    }
  }
  if (y0 >= y1) {
    layer.height = 0
    return 0
  }
  layer.width = w
  layer.height = y1 - y0
  // Light accumulates like screen does: each ribbon brightens what's left.
  const size = w * (y1 - y0)
  if (buffer.light.length < size * 3) buffer.light = new Float32Array(size * 3)
  const light = buffer.light.subarray(0, size * 3).fill(0)
  // The ribbon's colour from foot (0) to tip (1), premultiplied, in 64 steps.
  const stops: [number, number[], number][] = [
    [0, [0, 0, 0], 0],
    [0.43, rgb(ink[7]), 1],
    [0.89, rgb(ink[10]), 1],
    [0.96, rgb(ink[20]), 1],
    [1, [0, 0, 0], 0],
  ]
  const ramp = new Float32Array(65 * 3)
  for (let k = 0; k <= 64; k++) {
    const t = k / 64
    let n = 0
    while (n < stops.length - 2 && t > stops[n + 1][0]) n++
    const [t0, c0, a0] = stops[n],
      [t1, c1, a1] = stops[n + 1]
    const f = (t - t0) / (t1 - t0)
    for (let c = 0; c < 3; c++) ramp[k * 3 + c] = c0[c] * a0 * (1 - f) + c1[c] * a1 * f
  }
  for (const [i, foot, len, alpha] of columns) {
    const head = foot - len
    const x0 = Math.max(0, Math.round(i * pitch)),
      x1 = Math.min(w, Math.round((i + 1) * pitch))
    for (let y = Math.max(y0, Math.ceil(head - 0.5)); y < Math.min(y1, foot); y++) {
      const k = Math.min(64, Math.max(0, Math.round(((y + 0.5 - head) / len) * 64))) * 3
      const r = ramp[k] * alpha,
        g = ramp[k + 1] * alpha,
        b = ramp[k + 2] * alpha
      for (let o = ((y - y0) * w + x0) * 3, end = ((y - y0) * w + x1) * 3; o < end; o += 3) {
        light[o] += r * (1 - light[o])
        light[o + 1] += g * (1 - light[o + 1])
        light[o + 2] += b * (1 - light[o + 2])
      }
    }
  }
  const image = new ImageData(w, y1 - y0),
    out = new Uint32Array(image.data.buffer)
  for (let p = 0, o = 0; p < light.length; p += 3, o++)
    out[o] =
      0xff000000 | (((light[p + 2] * 255 + 0.5) | 0) << 16) | (((light[p + 1] * 255 + 0.5) | 0) << 8) | ((light[p] * 255 + 0.5) | 0)
  layer.getContext('2d', { willReadFrequently: true })!.putImageData(image, 0, 0)
  return y0
}

export function sky(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pitch: number,
  time: number,
  flags: number,
  ink: string[],
  /** 1 at night, 0 by day. */
  dark: number,
  hour: number,
  /** The row where the hills start in each LCD column. */
  horizon: Uint16Array,
) {
  ctx.save()
  if (flags & 4) curtains(ctx, w, h, pitch, time, ink, dark)
  // The moon rides opposite the sun and sets behind the hills.
  const moonHour = (hour + 12) % 24
  const rise = Math.sin(((moonHour - 6) / 12) * Math.PI)
  if (flags & 8 && rise > -0.15) {
    const ring = (flags & 3) === 1
    const x = w * (0.15 + 0.7 * ((moonHour - 6) / 12)),
      y = h * (0.62 - 0.5 * rise)
    const radius = Math.max(2, Math.round((Math.min(w, h) * (ring ? 0.088 : 0.036)) / pitch))
    ctx.save()
    // Clipping to the hills is slow, so clip only while one reaches into the
    // glow, the widest thing drawn here, and only to the columns under it.
    const reach = radius * 3,
      from = Math.max(0, Math.floor(x / pitch - reach))
    const hills = horizon.subarray(from, Math.ceil(x / pitch + reach))
    if (hills.some((top) => top < y / pitch + reach)) {
      ctx.scale(pitch, pitch)
      ctx.translate(from, 0)
      ctx.clip(skyPath(hills))
      ctx.translate(-from, 0)
      ctx.scale(1 / pitch, 1 / pitch)
    }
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
    ctx.restore()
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
