// Time of day and weather. The real-time clock and the weather registers
// live in RAM like every other device, so the inspector can set the hour or
// start a storm, and the firmware nudges the weather along on its own.
import { M } from './machine.ts'
import { toLab, fromLab } from './palette.ts'
import { random } from './landscape.ts'

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/**
 * A clock that keeps local time until someone sets it, and can run fast.
 * Timelapse 0 stops the clock, 1 is real time and n > 1 runs n minutes per second,
 * so 6 shows a whole day in four minutes and 30 in 48 seconds. Dropping back
 * to real time keeps the time it reached; writing FF rejoins the browser's
 * clock and reads back as 1.
 */
export class Clock {
  seconds = 0
  /** The calendar day, at local midnight. */
  date = new Date(0)
  private written = -1
  private dated = -1
  constructor(now?: Date) {
    this.resync(now)
  }
  /** Back to the browser's local time. */
  resync(now = new Date()) {
    this.seconds = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()
    this.written = this.dated = -1
    this.date = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  }
  advance(r: Uint8Array, dt: number) {
    // Writing FF to the rate latches the wall clock, then runs in real time.
    if (r[M.timelapse] === 0xff) {
      this.resync()
      r[M.timelapse] = 1
    }
    // An edit to the hour, minute or second register sets the clock.
    const set = r[M.hour] * 3600 + r[M.minute] * 60 + r[M.second]
    if (this.written >= 0 && set !== this.written) this.seconds = set % 86400
    // So does an edit to the date.
    const day = r[M.day] | (r[M.month] << 8) | (r[M.year] << 16)
    if (this.dated >= 0 && day !== this.dated) {
      this.date = new Date(2000 + r[M.year], (r[M.month] + 11) % 12, Math.max(1, r[M.day]))
    }
    const rate = r[M.timelapse]
    const next = this.seconds + dt * (rate <= 1 ? rate : rate * 60)
    if (next >= 86400) this.date.setDate(this.date.getDate() + 1)
    this.seconds = next % 86400
    const s = Math.floor(this.seconds)
    r[M.hour] = Math.floor(s / 3600)
    r[M.minute] = Math.floor(s / 60) % 60
    r[M.second] = s % 60
    this.written = r[M.hour] * 3600 + r[M.minute] * 60 + r[M.second]
    r[M.day] = this.date.getDate()
    r[M.month] = this.date.getMonth() + 1
    r[M.year] = this.date.getFullYear() - 2000
    r[M.weekday] = this.date.getDay()
    this.dated = r[M.day] | (r[M.month] << 8) | (r[M.year] << 16)
  }
  get text() {
    const s = Math.floor(this.seconds)
    return String(Math.floor(s / 3600)).padStart(2, '0') + ':' + String(Math.floor(s / 60) % 60).padStart(2, '0')
  }
}

/** The weather register's precipitation field, bits 3 and 4. */
export const Precip = { rain: 0, snow: 1, hail: 2, glyphs: 3 } as const
/** Draws one character from font RAM into the current path, px per font pixel. */
export type Glyph = (ctx: CanvasRenderingContext2D, code: number, x: number, y: number, px: number) => void

export type Daylight = {
  /** Hours since midnight. */
  hour: number
  /** Sine of the sun's elevation: 1 at noon, -1 at midnight. */
  sun: number
  /** 0 at night, 1 in full day. */
  light: number
  /** Golden hour, peaking as the sun meets the horizon. */
  warmth: number
  rain: number
  fog: number
  wind: number
  /** What falls: rain, snow, hail or glyphs. */
  precip: number
  aurora: boolean
  fireflies: boolean
  meteors: boolean
  /** Caldera's fog is volcanic smoke: dark, not pale. */
  smoke: boolean
}
/** The sky for the RTC's time, or for the hour given. */
export function daylight(
  r: Uint8Array,
  hour = (r[M.hour] % 24) + (r[M.minute] % 60) / 60 + (r[M.second] % 60) / 3600,
): Daylight {
  const sun = Math.sin(((hour - 6) / 12) * Math.PI)
  return {
    hour,
    sun,
    light: smooth(-0.2, 0.4, sun),
    warmth: Math.exp(-(((sun - 0.02) / 0.2) ** 2)),
    rain: r[M.rain] / 255,
    fog: r[M.fog] / 255,
    // Wind is signed around 128: negative blows west.
    wind: (r[M.wind] - 128) / 64,
    precip: (r[M.weather] >> 3) & 3,
    aurora: (r[M.weather] & 0x20) !== 0,
    fireflies: (r[M.weather] & 0x40) !== 0,
    meteors: (r[M.weather] & 0x80) !== 0,
    smoke: (r[M.world] & 3) === 3,
  }
}
/** A key that changes when the palette grade should be recomputed. */
export const gradeKey = (d: Daylight) =>
  Math.round(d.light * 48) * 10000 + Math.round(d.warmth * 32) * 100 + Math.round(d.rain * 16) + (d.smoke ? 1e7 : 0)

/**
 * Grades the palette for the time of day. Night is the palette as authored.
 * Day lifts the shadows toward a pale sky, dawn and dusk warm the highlights,
 * and rain greys everything down. Over the caldera the sun only half lifts
 * the dark, through a warm ash haze.
 */
export function gradeForDay(palette: Uint8Array, d: Daylight) {
  const daylight = d.smoke ? 0.45 : 1
  const warmth = d.smoke ? Math.max(d.warmth, 0.6 * d.light) : d.warmth
  if (d.light < 0.01 && d.warmth < 0.01 && d.rain < 0.01) return palette
  for (let i = 0; i < 32; i++) {
    if (i === 16 || i === 17) continue
    const k = i * 3
    let [L, a, b] = toLab(palette[k], palette[k + 1], palette[k + 2])
    const lift = daylight * d.light * (0.3 - 0.1 * d.rain)
    L = L + lift * (1 - L) * (0.55 + 0.45 * (1 - L))
    const chroma = (1 - 0.25 * daylight * d.light) * (1 - 0.5 * d.rain)
    a *= chroma
    b = b * chroma - 0.02 * d.light * (1 - warmth)
    a += 0.045 * warmth * L
    b += 0.07 * warmth * L
    L *= 1 - 0.14 * d.rain
    palette.set(fromLab(L, a, b), k)
  }
  return palette
}

// ---------------------------------------------------------------- overlays

/** Lights on in a share of windows that follows the hour. */
const occupancy = [
  0.16, 0.12, 0.09, 0.08, 0.09, 0.18, 0.36, 0.42, 0.24, 0.14, 0.12, 0.12, 0.13, 0.12, 0.12, 0.14, 0.22, 0.46,
  0.7, 0.82, 0.8, 0.68, 0.48, 0.28,
]
const hash = (a: number, b: number) => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35)
  h ^= h >>> 15
  h = Math.imul(h, 0x2c1b3c6d)
  return ((h ^ (h >>> 12)) >>> 0) / 4294967296
}

/**
 * Windows go on and off through the evening. Each window keeps its state for
 * a while, then decides again, so a timelapse makes the city breathe.
 */
export function windows(
  ctx: CanvasRenderingContext2D,
  sites: number[],
  d: Daylight,
  ink: string[],
  edge: number,
  minutes: number,
) {
  if (!sites.length) return
  const h0 = Math.floor(d.hour) % 24
  const f = d.hour - Math.floor(d.hour)
  const share = occupancy[h0] * (1 - f) + occupancy[(h0 + 1) % 24] * f
  const dark = 1 - d.light
  ctx.save()
  for (let i = 0; i < sites.length; i += 4) {
    const [x, y, wall, lit] = [sites[i], sites[i + 1], sites[i + 2], sites[i + 3]]
    const n = i >> 2
    const epoch = Math.floor((minutes + hash(n, 7) * 90) / 90)
    const on = hash(n, epoch) < share
    ctx.globalAlpha = 1
    ctx.fillStyle = ink[on ? lit : wall]
    if (on && dark < 0.5) ctx.globalAlpha = 0.45 + dark
    ctx.fillRect(x, y, 1, 1)
    // Lit windows near the shore smear across the water at night.
    if (on && dark > 0.3 && edge - y < edge * 0.45 && hash(n, 3) < 0.5) {
      const ry = 2 * edge - y + Math.floor(hash(n, epoch + 1) * 3)
      ctx.globalAlpha = 0.28 * dark
      ctx.fillRect(x - (n & 1), ry, 2, 1)
    }
  }
  ctx.restore()
}

/**
 * Path covering the sky above each column's horizon, as one outline along the
 * hills. A rect for each step would cut every row of open sky into about a
 * hundred pieces, and make clipping to it slow.
 */
export function skyPath(horizon: Uint16Array) {
  const path = new Path2D()
  path.moveTo(0, 0)
  for (let x = 0; x < horizon.length; ) {
    let end = x + 1
    while (end < horizon.length && horizon[end] === horizon[x]) end++
    path.lineTo(x, horizon[x])
    path.lineTo(end, horizon[x])
    x = end
  }
  path.lineTo(horizon.length, 0)
  return path
}

/**
 * Daytime sky, sunrise and sunset glow, and the sun itself, behind the hills,
 * each into its own layer: the wash and the sun go over the sky, the glow is
 * laid on in screen.
 */
export function daySky(
  [wash, glow, top]: [CanvasRenderingContext2D, CanvasRenderingContext2D, CanvasRenderingContext2D],
  w: number,
  h: number,
  d: Daylight,
  sky: Path2D,
  ink: string[],
) {
  if (d.light < 0.01 && d.warmth < 0.01) return
  for (const ctx of [wash, glow, top]) ctx.clip(sky)
  // A pale wash hides the stars by day. Over the caldera it is an ash haze,
  // dark overhead and glowing red toward the vent.
  const gradient = wash.createLinearGradient(0, 0, 0, h * 0.75)
  gradient.addColorStop(0, ink[d.smoke ? 3 : 9])
  gradient.addColorStop(1, ink[d.smoke ? 9 : 13])
  wash.globalAlpha = d.light * (0.5 - 0.2 * d.rain)
  wash.fillStyle = gradient
  wash.fillRect(0, 0, w, h)
  // Golden hour glows along the horizon on the sun's side.
  const sx = w * (0.15 + 0.7 * ((d.hour - 6) / 12))
  const sy = h * (0.62 - 0.5 * Math.max(-0.2, d.sun))
  if (d.warmth > 0.01) {
    const g = glow.createRadialGradient(sx, h * 0.62, 0, sx, h * 0.62, w * 0.7)
    g.addColorStop(0, `rgba(255,170,96,${0.55 * d.warmth * (1 - 0.6 * d.rain)})`)
    g.addColorStop(0.45, `rgba(255,110,90,${0.2 * d.warmth * (1 - 0.6 * d.rain)})`)
    g.addColorStop(1, 'rgba(255,110,90,0)')
    glow.fillStyle = g
    glow.fillRect(0, 0, w, h)
  }
  if (d.sun > -0.15 && d.rain < 0.6) {
    const r = Math.max(2, Math.round(Math.min(w, h) * 0.03))
    const halo = top.createRadialGradient(sx, sy, r * 0.5, sx, sy, r * 5)
    const tint = d.warmth > 0.3 ? '255,196,140' : '235,255,240'
    halo.addColorStop(0, `rgba(${tint},0.5)`)
    halo.addColorStop(1, `rgba(${tint},0)`)
    top.globalAlpha = 1 - d.rain
    top.fillStyle = halo
    top.fillRect(sx - r * 5, sy - r * 5, r * 10, r * 10)
    top.fillStyle = d.warmth > 0.3 ? 'rgb(255,214,160)' : ink[15]
    // A pixel disc, one LCD cell at a time.
    for (let j = -r; j <= r; j++) {
      const half = Math.round(Math.sqrt(r * r - j * j))
      top.fillRect(Math.round(sx - half), Math.round(sy + j), 2 * half + 1, 1)
    }
  }
}

/** The aurora's light over black, which screen leaves alone. */
let veil: HTMLCanvasElement | undefined
/**
 * Aurora, drawn into the sky only, in panel cells. It hangs in curtains that
 * ripple through the night. They are over a thousand slivers of light, slow
 * to draw one by one, so they're worked out in memory and laid on in one
 * stroke.
 */
export function aurora(ctx: CanvasRenderingContext2D, w: number, h: number, d: Daylight, horizon: Uint16Array, ink: string[], time: number) {
  const night = Math.max(0, 1 - d.light / 0.6) * (1 - d.rain) * (1 - 0.6 * d.fog)
  if (!d.aurora || night < 0.02) return
  // The longest curtain, hung from the lowest point, reaches 0.44 of the way down.
  const image = new ImageData(w, Math.ceil(h * 0.44) + 1),
    light = image.data
  new Uint32Array(light.buffer).fill(0xff000000)
  const tint = ink[20].match(/\d+/g)!.map(Number)
  for (let x = 0; x < w; x++) {
    const wave = 0.5 + 0.5 * Math.sin(x * 0.045 + time * 0.35) * Math.sin(x * 0.013 - time * 0.21 + 1)
    const top = h * (0.05 + 0.05 * Math.sin(x * 0.03 + time * 0.2))
    const length = h * (0.12 + 0.22 * wave)
    // Bright at the hem, fading upward, in a few dithered steps.
    for (let k = 0; k < 6; k++) {
      const alpha = night * wave * 0.65 * (1 - k / 6) ** 1.5
      const y = Math.round(top + length * (1 - (k + 1) / 6))
      const end = Math.min(horizon[x], y + Math.max(1, Math.round(length / 6)))
      for (let j = y; j < end; j++)
        for (let c = 0, o = (j * w + x) * 4; c < 3; c++, o++) light[o] += tint[c] * alpha * (1 - light[o] / 255)
    }
  }
  veil ??= document.createElement('canvas')
  veil.width = w
  veil.height = image.height
  veil.getContext('2d', { willReadFrequently: true })!.putImageData(image, 0, 0)
  ctx.save()
  ctx.globalCompositeOperation = 'screen'
  ctx.drawImage(veil, 0, 0)
  ctx.restore()
}

/**
 * How far down the panel a drop lands, between the shore and the bottom
 * edge. It comes from the drop's speed and shade rather than its column, so
 * landings scatter instead of lining up.
 */
const ground = (a: number, b: number) => 0.8 + 0.17 * ((a * 7.13 + b * 3.71) % 1)

const rng = random(2203)
const drops = Array.from({ length: 360 }, () => [rng(), rng(), rng(), rng()])
const banks = Array.from({ length: 9 }, () => [rng(), rng(), rng(), rng()])

/** Rain, fog and lightning over everything. */
export class Weather {
  flash = 0
  bolt: number[] = []
  /** Set when the firmware calls a strike; the next frame draws it. */
  private pending = false
  strike() {
    this.pending = true
  }
  private last = 0
  draw(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    s: number,
    time: number,
    d: Daylight,
    ink: string[],
    still: boolean,
    glyph?: Glyph,
  ) {
    const dt = Math.min(0.1, Math.max(0, time - this.last))
    this.last = time
    ctx.save()
    if (d.fog > 0.01) {
      // Banks of fog drift with the wind, thickest in the valley.
      for (const [u, v, a, b] of banks) {
        const y = h * (0.42 + v * 0.42)
        const x = (((u + time * (0.004 + 0.01 * a) * (1 + 2 * Math.abs(d.wind))) % 1.6) - 0.3) * w
        const rx = w * (0.35 + 0.4 * b),
          ry = h * (0.06 + 0.07 * a)
        const bank = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
        bank.addColorStop(0, ink[d.smoke ? (d.light > 0.5 ? 6 : 4) : d.light > 0.5 ? 14 : 10])
        bank.addColorStop(1, 'transparent')
        ctx.save()
        ctx.translate(x, y)
        ctx.scale(rx, ry)
        ctx.globalAlpha = Math.min(1, d.fog * 1.4) * (0.32 + 0.2 * b)
        ctx.fillStyle = bank
        ctx.fillRect(-1, -1, 2, 2)
        ctx.restore()
      }
      const veil = ctx.createLinearGradient(0, h * 0.3, 0, h)
      veil.addColorStop(0, 'transparent')
      veil.addColorStop(0.5, ink[d.smoke ? 5 : d.light > 0.5 ? 12 : 8])
      veil.addColorStop(1, ink[d.smoke ? 3 : d.light > 0.5 ? 10 : 6])
      ctx.globalAlpha = d.fog * 0.5
      ctx.fillStyle = veil
      ctx.fillRect(0, 0, w, h)
    }
    this.fireflies(ctx, w, h, s, still ? 0 : time, d, ink)
    if (d.rain > 0.01) {
      ctx.globalAlpha = d.rain * (d.precip === Precip.snow ? 0.1 : 0.22)
      ctx.fillStyle = '#02070b'
      ctx.fillRect(0, 0, w, h)
      const t = still ? 0 : time
      if (d.precip === Precip.snow) this.snow(ctx, w, h, s, t, d, ink)
      else if (d.precip === Precip.glyphs && glyph) this.glyphs(ctx, w, h, s, t, d, ink, glyph)
      else this.drops(ctx, w, h, s, t, d, ink, d.precip === Precip.hail)
    }
    // Lightning, when the firmware calls it.
    if (this.pending) {
      this.pending = false
      if (still) return ctx.restore()
      this.flash = 1
      const r = Math.random
      let x = (0.2 + 0.6 * r()) * w,
        y = 0
      this.bolt = [x, y]
      while (y < h * (0.45 + 0.15 * r())) {
        x += (r() - 0.5) * 8 * s
        y += (2 + r() * 4) * s
        this.bolt.push(x, y)
      }
    }
    if (this.flash > 0) {
      // A double flicker, then fade.
      ctx.globalAlpha = this.flash > 0.72 || this.flash < 0.55 ? this.flash * 0.35 : 0.04
      ctx.fillStyle = ink[15]
      ctx.fillRect(0, 0, w, h)
      if (this.flash > 0.55) {
        ctx.globalAlpha = 1
        for (let i = 0; i + 3 < this.bolt.length; i += 2) {
          const [x1, y1, x2, y2] = this.bolt.slice(i, i + 4)
          const n = Math.max(1, Math.round(Math.abs(y2 - y1) / s))
          for (let k = 0; k < n; k++)
            ctx.fillRect(Math.round((x1 + ((x2 - x1) * k) / n) / s) * s, Math.round((y1 + ((y2 - y1) * k) / n) / s) * s, s, s)
        }
      }
      this.flash -= dt * 2.5
    }
    ctx.restore()
  }
  /** Rain: streaks one cell wide, slanted by the wind. Hail falls faster, shorter and brighter, and bounces. */
  private drops(c: CanvasRenderingContext2D, w: number, h: number, s: number, t: number, d: Daylight, ink: string[], hail: boolean) {
    const count = Math.floor(drops.length * Math.min(1, d.rain * (hail ? 0.8 : 1.2)))
    const slant = d.wind * 0.6
    c.fillStyle = hail ? ink[21] : ink[d.light > 0.5 ? 15 : 12]
    for (let i = 0; i < count; i++) {
      const [u, v, a, b] = drops[i]
      const fall = (v + t * (1.1 + a * 0.7) * (hail ? 1.7 : 1)) % 1.15
      const len = hail ? 2 : Math.max(2, Math.round((4 + 8 * a) * Math.min(1, h / 200)))
      const x0 = ((u + fall * slant * 0.3 + 2) % 1) * w
      const y0 = (fall - 0.1) * h
      c.globalAlpha = hail ? 0.55 + 0.4 * b : 0.18 + 0.32 * b
      for (let k = 0; k < len; k++)
        c.fillRect(Math.round((x0 + slant * k * s) / s) * s, Math.round(y0 / s + k) * s, s, s)
      // A splash where the drop lands; a hailstone bounces.
      if (fall > 0.96 && fall < 1.0 && b > 0.5) {
        const gy = Math.round((h * ground(a, b)) / s) * s
        c.globalAlpha = 0.5
        if (hail) c.fillRect(Math.round(x0 / s + (b > 0.75 ? 1 : -1)) * s, gy - Math.round((1 - fall) * 60) * s, s, s)
        else {
          c.fillRect(Math.round(x0 / s - 1) * s, gy, s, s)
          c.fillRect(Math.round(x0 / s + 1) * s, gy, s, s)
        }
      }
    }
  }
  /** Snow: slow flakes that wander as they fall and lean with the wind. */
  private snow(c: CanvasRenderingContext2D, w: number, h: number, s: number, t: number, d: Daylight, ink: string[]) {
    const count = Math.floor(drops.length * Math.min(1, d.rain * 1.2))
    c.fillStyle = ink[21]
    for (let i = 0; i < count; i++) {
      const [u, v, a, b] = drops[i]
      const fall = (v + t * (0.06 + 0.06 * a)) % 1.1
      const x = ((u + Math.sin(t * (0.5 + a) + b * 30) * 0.01 + fall * d.wind * 0.12 + 2) % 1) * w
      const size = b > 0.75 ? 2 : 1
      c.globalAlpha = 0.45 + 0.45 * b
      c.fillRect(Math.round(x / s) * s, Math.round(((fall - 0.05) * h) / s) * s, size * s, size * s)
    }
  }
  /**
   * The fourth kind of weather: characters from font RAM, falling like rain
   * and slanting with the wind. Each one flickers through characters as it
   * falls and breaks into pixels where it lands.
   */
  private glyphs(c: CanvasRenderingContext2D, w: number, h: number, s: number, t: number, d: Daylight, ink: string[], glyph: Glyph) {
    const count = Math.floor(drops.length * 0.35 * Math.min(1, d.rain * 1.2))
    const slant = d.wind * 0.6
    // Half an LCD cell per font pixel: a glyph about the size of a raindrop.
    const px = s / 2
    for (let i = 0; i < count; i++) {
      const [u, v, a, b] = drops[i]
      const fall = (v + t * (0.8 + a * 0.5)) % 1.15
      const x0 = ((u + fall * slant * 0.3 + 2) % 1) * w
      const y0 = (fall - 0.1) * h
      const landed = fall - 0.1 - ground(a, b)
      if (landed >= 0) {
        // Where it lands, it breaks into a few loose pixels for a moment.
        if (landed < 0.04) {
          c.globalAlpha = 0.5 * (1 - landed / 0.04)
          c.fillStyle = ink[11]
          const spread = 1 + Math.floor(landed * 50)
          for (const dx of [-spread, 0, spread]) c.fillRect(Math.round(x0 / s + dx) * s, Math.round(y0 / s - (dx ? 0 : 1)) * s, s, s)
        }
        continue
      }
      const code = 33 + Math.floor((b * 977 + Math.floor(t * (2 + 4 * a)) * 13) % 94)
      c.globalAlpha = 0.35 + 0.45 * b
      // The scene's own colours, like the rest of its weather.
      c.fillStyle = b > 0.8 ? ink[14] : ink[11]
      c.beginPath()
      glyph(c, code, Math.round(x0 / s) * s, Math.round(y0 / s) * s, px)
      c.fill()
    }
  }
  /** Fireflies on a summer night: green sparks that drift low and blink. */
  fireflies(c: CanvasRenderingContext2D, w: number, h: number, s: number, t: number, d: Daylight, ink: string[]) {
    const dark = Math.max(0, 1 - d.light / 0.5) * (1 - d.rain)
    if (!d.fireflies || dark < 0.05) return
    c.fillStyle = ink[16]
    for (let i = 0; i < 40; i++) {
      const [u, v, a, b] = drops[i + 200]
      // Each blinks on for a moment every few seconds.
      const phase = (t * (0.25 + 0.2 * a) + b * 7) % 1
      if (phase > 0.28) continue
      const glow = Math.sin((phase / 0.28) * Math.PI)
      const x = ((u + 0.03 * Math.sin(t * 0.3 + b * 20) + 1) % 1) * w
      const y = h * (0.62 + 0.25 * v + 0.02 * Math.sin(t * 0.5 + a * 30))
      c.globalAlpha = dark * glow * 0.9
      c.fillRect(Math.round(x / s) * s, Math.round(y / s) * s, s, s)
      c.globalAlpha = dark * glow * 0.25
      c.fillRect(Math.round(x / s - 1) * s, Math.round(y / s - 1) * s, 3 * s, 3 * s)
    }
  }
}
