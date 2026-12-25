import { cssColors, gradedPalette } from './palette.ts'
import { weather } from './weather.ts'
import { Repaint } from './repaint.ts'
import { sky } from './sky.ts'
import { Machine, M, Event, LINE_MAX, SCREEN_SIZE } from './machine.ts'
import { Lapse } from './content/pages.ts'
import { landscape, random, type Extras } from './landscape.ts'
import { daylight, gradeForDay, gradeKey, daySky, aurora, windows, skyPath, Weather, type Daylight } from './environment.ts'

const glyphs: Record<string, number[]> = {
  A: [12, 30, 51, 51, 51, 63, 51, 51, 51],
  C: [30, 51, 48, 48, 48, 48, 48, 51, 30],
  D: [60, 54, 51, 51, 51, 51, 51, 54, 60],
  E: [63, 48, 48, 48, 62, 48, 48, 48, 63],
  F: [63, 48, 48, 48, 62, 48, 48, 48, 48],
  G: [30, 51, 48, 48, 55, 51, 51, 51, 30],
  H: [51, 51, 51, 51, 63, 51, 51, 51, 51],
  I: [63, 12, 12, 12, 12, 12, 12, 12, 63],
  J: [31, 3, 3, 3, 3, 3, 51, 51, 30],
  K: [51, 51, 54, 60, 56, 60, 54, 51, 51],
  L: [48, 48, 48, 48, 48, 48, 48, 48, 63],
  M: [33, 51, 63, 63, 45, 33, 33, 33, 33],
  N: [51, 51, 59, 59, 63, 55, 55, 51, 51],
  O: [30, 51, 51, 51, 51, 51, 51, 51, 30],
  P: [62, 51, 51, 51, 62, 48, 48, 48, 48],
  Q: [30, 51, 51, 51, 51, 51, 55, 30, 3],
  R: [62, 51, 51, 51, 62, 60, 54, 51, 51],
  S: [30, 51, 48, 48, 30, 3, 3, 51, 30],
  T: [63, 12, 12, 12, 12, 12, 12, 12, 12],
  U: [51, 51, 51, 51, 51, 51, 51, 51, 30],
  V: [51, 51, 51, 51, 51, 51, 30, 30, 12],
  W: [33, 33, 33, 33, 45, 63, 63, 51, 33],
  X: [51, 51, 30, 12, 12, 12, 30, 51, 51],
  Y: [51, 51, 51, 30, 12, 12, 12, 12, 12],
  Z: [63, 3, 6, 6, 12, 24, 24, 48, 63],
  c: [0, 0, 0, 30, 51, 48, 48, 51, 30],
  e: [0, 0, 0, 30, 51, 63, 48, 48, 31],
  f: [7, 12, 12, 63, 12, 12, 12, 12, 12],
  g: [0, 0, 31, 51, 51, 31, 3, 51, 30],
  h: [48, 48, 48, 62, 51, 51, 51, 51, 51],
  j: [6, 6, 0, 14, 6, 6, 6, 54, 28],
  k: [48, 48, 48, 51, 54, 60, 60, 54, 51],
  m: [0, 0, 0, 54, 63, 45, 45, 45, 45],
  o: [0, 0, 0, 30, 51, 51, 51, 51, 30],
  p: [0, 0, 62, 51, 51, 51, 62, 48, 48],
  q: [0, 0, 31, 51, 51, 51, 31, 3, 3],
  s: [0, 0, 0, 31, 48, 30, 3, 3, 62],
  t: [0, 12, 12, 63, 12, 12, 12, 12, 7],
  u: [0, 0, 0, 51, 51, 51, 51, 51, 31],
  v: [0, 0, 0, 51, 51, 51, 51, 30, 12],
  w: [0, 0, 0, 33, 45, 45, 45, 63, 18],
  x: [0, 0, 0, 51, 30, 12, 12, 30, 51],
  y: [0, 0, 51, 51, 51, 31, 3, 3, 30],
  z: [0, 0, 0, 63, 6, 12, 24, 48, 63],
  0: [30, 51, 51, 55, 63, 59, 51, 51, 30],
  1: [12, 28, 60, 12, 12, 12, 12, 12, 63],
  2: [30, 51, 3, 6, 12, 24, 48, 48, 63],
  3: [62, 3, 3, 3, 30, 3, 3, 3, 62],
  4: [6, 14, 30, 54, 54, 63, 6, 6, 6],
  5: [63, 48, 48, 48, 62, 3, 3, 3, 62],
  6: [30, 48, 48, 48, 62, 51, 51, 51, 30],
  7: [63, 3, 6, 6, 12, 12, 24, 24, 24],
  8: [30, 51, 51, 51, 30, 51, 51, 51, 30],
  9: [30, 51, 51, 51, 31, 3, 3, 3, 30],
  '-': [0, 0, 0, 0, 63, 0, 0, 0, 0],
  _: [0, 0, 0, 0, 0, 0, 0, 0, 63],
  '!': [12, 12, 12, 12, 12, 12, 0, 12, 12],
  '?': [30, 51, 3, 6, 12, 12, 0, 12, 12],
  ':': [0, 0, 12, 12, 0, 0, 12, 12, 0],
  '/': [3, 3, 6, 6, 12, 24, 24, 48, 48],
  '@': [30, 33, 47, 45, 45, 47, 32, 33, 30],
  B: [60, 34, 33, 34, 60, 34, 33, 33, 62],
  b: [32, 32, 32, 46, 49, 33, 33, 49, 46],
  r: [0, 0, 0, 46, 49, 32, 32, 32, 32],
  i: [8, 0, 0, 24, 8, 8, 8, 8, 30],
  a: [0, 0, 0, 30, 1, 31, 33, 35, 29],
  n: [0, 0, 0, 46, 49, 33, 33, 33, 33],
  '.': [0, 0, 0, 0, 0, 0, 0, 12, 12],
  l: [24, 8, 8, 8, 8, 8, 8, 8, 6],
  d: [1, 1, 1, 29, 35, 33, 33, 35, 29],
  '>': [0, 32, 16, 8, 4, 8, 16, 32, 0],
  '<': [0, 1, 2, 4, 8, 4, 2, 1, 0],
  ',': [0, 0, 0, 0, 0, 0, 12, 12, 24],
  "'": [12, 12, 24, 0, 0, 0, 0, 0, 0],
  '"': [51, 51, 51, 0, 0, 0, 0, 0, 0],
  '(': [6, 12, 24, 24, 24, 24, 24, 12, 6],
  ')': [24, 12, 6, 6, 6, 6, 6, 12, 24],
  '[': [30, 24, 24, 24, 24, 24, 24, 24, 30],
  ']': [30, 6, 6, 6, 6, 6, 6, 6, 30],
  '+': [0, 0, 12, 12, 63, 12, 12, 0, 0],
  '=': [0, 0, 0, 63, 0, 63, 0, 0, 0],
  '*': [0, 0, 51, 30, 63, 30, 51, 0, 0],
  '#': [0, 18, 63, 18, 18, 63, 18, 0, 0],
  '%': [49, 51, 6, 6, 12, 24, 24, 51, 35],
  '&': [28, 54, 54, 28, 59, 54, 54, 54, 27],
  ';': [0, 0, 12, 12, 0, 0, 12, 12, 24],
  '|': [12, 12, 12, 12, 12, 12, 12, 12, 12],
  '~': [0, 0, 0, 25, 63, 38, 0, 0, 0],
  // Status icons, below the printable range: a note and a die.
  '\x0e': [6, 7, 5, 4, 4, 28, 60, 24, 0],
  '\x0f': [63, 33, 49, 33, 45, 33, 35, 33, 63],
}
export const NOTE = 14,
  DIE = 15
/** A glyph of the panel font, nine rows of six bits, for drawing elsewhere. */
export const glyph = (c: string): number[] | undefined => glyphs[c]
export const canvas = () => document.createElement('canvas')
/**
 * A 2D context kept in memory. The panel is small and drawn in many little
 * strokes; on the GPU each one costs more than its pixels, and every layer
 * drawn into another would make it wait. In memory the frame goes to the
 * glass as one small upload.
 */
export const memory = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true })!
// Store just the installed glyphs so the sound chip can map a full
// eight-bar score into the address space below the font.
export const fontChars = Object.keys(glyphs).sort().join('')
export function initFont(r: Uint8Array) {
  for (let i = 0; i < fontChars.length; i++) r.set(glyphs[fontChars[i]], M.font + i * 9)
}
/** Font pixels per character cell in the text grid. */
export const ADVANCE = 7,
  LEADING = 11
/** Where the text grid sits on the panel, in LCD cells. */
export type TextGrid = {
  x: number
  y: number
  cols: number
  rows: number
  /** Font pixels per LCD cell. */
  units: number
  /** Per-row shift in LCD cells: home centres each line of its menu. */
  indent: number[]
  /** The address line, for taps that open the keyboard. */
  prompt: { x: number; y: number; w: number; h: number }
  /** Controls in the corner: music, shuffle and the clock. Empty when hidden. */
  status: { x: number; y: number; w: number; h: number; action: 'music' | 'shuffle' | 'clock' }[]
}
const rand = random(1894)
const lights = Array.from({ length: 72 }, () => [rand(), rand(), rand(), rand()])

export class Display {
  machine: Machine
  pixels = canvas()
  base = canvas()
  dirty = true
  revision = -1
  ink: string[] = []
  palette = new Uint8Array(96)
  terrain = -1
  skyByte = -1
  brush = new Repaint()
  painted = false
  age = 0
  /** CSS size of the panel. */
  w = 0
  h = 0
  dpr = 1
  /** Device pixels per LCD cell. */
  pitch = 1
  /** LCD cells per font pixel. */
  units = 1
  frame = canvas()
  frameContext = memory(this.frame)
  grid: TextGrid = { x: 0, y: 0, cols: 1, rows: 1, units: 1, indent: [], prompt: { x: 0, y: 0, w: 0, h: 0 }, status: [] }
  /** The link under the pointer, as an index into the link table, or -1. */
  hover = -1
  /** Local time shown in the corner of text pages. */
  clock = ''
  /** Whether the sound chip is audible, for the note icon. */
  music = false
  /** Minutes since midnight on the machine's clock, for slow scenery changes. */
  minutes = 0
  extras: Extras = { sites: [] }
  horizon = new Uint16Array()
  sky = new Path2D()
  grade = -1
  day: Daylight | null = null
  rain = new Weather()
  arch = -1
  /**
   * The base, then the sky and the stars apart, so the sky can turn, put
   * together pixel by pixel: far cheaper than clipping to the hills, and
   * redone only as the stars move.
   */
  private scene = canvas()
  private bits: { base: Uint32Array; sky: Uint32Array; stars: Uint32Array } | null = null
  private spun = -1
  /** Text drawn once into a layer per frame size, until something in it changes. */
  private texts = new Map<string, { layer: HTMLCanvasElement; key: string }>()
  /** Bumped whenever the inks change. */
  private inks = 0
  /** The day sky drawn once into layers, until the light changes. */
  private daylight = [canvas(), canvas(), canvas()]
  private lit = ''
  private dark = false
  constructor(machine: Machine) {
    this.machine = machine
    initFont(machine.ram)
  }

  /**
   * Size the panel. One LCD cell is one indexed pixel, and its pitch is a
   * whole number of device pixels so the subpixel grille never beats against
   * the screen. The pitch is the smallest that fits the video window in RAM.
   */
  resize(w: number, h: number, dpr = 1) {
    this.w = w
    this.h = h
    const dw = Math.round(w * dpr),
      dh = Math.round(h * dpr)
    const budget = M.icon - M.video
    let pitch = Math.max(1, Math.ceil(Math.sqrt((dw * dh) / budget)))
    while (Math.ceil(dw / pitch) * Math.ceil(dh / pitch) > budget) pitch++
    const fw = Math.ceil(dw / pitch),
      fh = Math.ceil(dh / pitch)
    this.pitch = pitch
    this.dpr = dpr
    if (this.pixels.width !== fw || this.pixels.height !== fh) {
      this.pixels.width = this.base.width = this.frame.width = fw
      this.pixels.height = this.base.height = this.frame.height = fh
      this.terrain = -1
    }
    // The prompt is drawn on the same grid, one or two cells per font pixel,
    // whichever keeps the line a comfortable share of the width.
    this.units = 204 * (pitch / dpr) <= 0.78 * w ? 2 : 1
    this.texts.clear()
    this.dirty = true
    return { width: w, height: h, dpr, pitch, cols: fw, rows: fh }
  }

  /** Draw the next panel image at one pixel per LCD cell. */
  render(time: number, still: boolean) {
    this.layout()
    const { width, height } = this.frame
    this.draw(this.frameContext, time, still, width, height)
    return this.frame
  }

  refresh() {
    const r = this.machine.ram
    const { width: w, height: h } = this.pixels
    const g = memory(this.pixels)
    const data = g.createImageData(w, h)
    this.palette.set(gradeForDay(gradedPalette(r), this.day ?? daylight(r)))
    this.ink = cssColors(this.palette)
    this.inks++
    for (let i = 0; i < w * h; i++) {
      const src = (r[M.video + i] & 31) * 3
      data.data[i * 4] = this.palette[src]
      data.data[i * 4 + 1] = this.palette[src + 1]
      data.data[i * 4 + 2] = this.palette[src + 2]
      data.data[i * 4 + 3] = 255
    }
    g.putImageData(data, 0, 0)
    this.layers(w, h)
    const ctx = memory(this.base)
    ctx.imageSmoothingEnabled = false
    const { width: bw, height: bh } = this.base
    ctx.clearRect(0, 0, bw, bh)
    ctx.drawImage(this.pixels, 0, 0)
    const shade = ctx.createLinearGradient(0, 0, 0, bh)
    shade.addColorStop(0, '#00050c52')
    shade.addColorStop(0.32, '#00000000')
    shade.addColorStop(0.8, '#00000000')
    shade.addColorStop(1, '#01070ded')
    ctx.fillStyle = shade
    ctx.fillRect(0, 0, bw, bh)
    const base = new Uint32Array(ctx.getImageData(0, 0, bw, bh).data.buffer)
    this.bits = this.bits && this.bits.sky.length === base.length ? { ...this.bits, base } : null
    this.scene.width = bw
    this.scene.height = bh
    this.spun = -1
    this.lit = ''
    this.dirty = false
    this.revision = this.machine.videoRevision
  }

  /** Separates the stars from the sky they were drawn on. */
  private layers(w: number, h: number) {
    const { sky, cover } = this.extras
    this.bits = null
    if (!sky || !cover) return
    const video = this.machine.ram.subarray(M.video, M.icon)
    const colour = (index: number) => {
      const a = (index & 31) * 3
      return 0xff000000 | (this.palette[a + 2] << 16) | (this.palette[a + 1] << 8) | this.palette[a]
    }
    const bits = { base: new Uint32Array(0), sky: new Uint32Array(w * h), stars: new Uint32Array(w * h) }
    for (let i = 0; i < w * h; i++) {
      if (cover[i]) continue
      bits.sky[i] = colour(sky[i])
      if (video[i] !== sky[i]) bits.stars[i] = colour(video[i])
    }
    this.bits = bits
  }

  /** Put the base, the sky and the stars, turned by spin, into the scene. */
  private compose(spin: number) {
    this.spun = spin
    const { width: pw, height: ph } = this.scene
    const c = memory(this.scene)
    const bits = this.bits
    if (!bits || !bits.base.length) {
      c.clearRect(0, 0, pw, ph)
      c.drawImage(this.base, 0, 0)
      return
    }
    const image = new ImageData(pw, ph)
    const out = new Uint32Array(image.data.buffer)
    out.set(bits.base)
    for (let x = 0; x < pw; x++) {
      const from = (((x - spin) % pw) + pw) % pw
      for (let y = 0, top = Math.min(ph, this.horizon[x] ?? 0); y < top; y++) {
        const star = bits.stars[y * pw + from]
        out[y * pw + x] = star >>> 24 ? star : bits.sky[y * pw + x]
      }
    }
    c.putImageData(image, 0, 0)
  }

  /**
   * Daylight over the sky: a wash, a glow laid on in screen, and the sun.
   * They only move with the clock and the weather, so they're drawn into
   * layers once and reused until the light changes.
   */
  private daySky(ctx: CanvasRenderingContext2D, day: Daylight) {
    const { width: pw, height: ph } = this.pixels
    const key = [day.light, day.warmth, day.rain, day.sun, day.hour / 10]
      .map((n) => n.toFixed(3))
      .join() + (day.smoke ? 's' : '')
    if (key !== this.lit) {
      this.lit = key
      this.dark = day.light < 0.01 && day.warmth < 0.01
      const layers = this.daylight.map((c) => {
        c.width = pw
        c.height = ph
        return memory(c)
      }) as [CanvasRenderingContext2D, CanvasRenderingContext2D, CanvasRenderingContext2D]
      daySky(layers, pw, ph, 1, day, this.sky, this.ink)
    }
    // At night there is no daylight to lay on.
    if (this.dark) return
    const [wash, glow, sun] = this.daylight
    ctx.drawImage(wash, 0, 0)
    ctx.globalCompositeOperation = 'screen'
    ctx.drawImage(glow, 0, 0)
    ctx.globalCompositeOperation = 'source-over'
    ctx.drawImage(sun, 0, 0)
  }

  /** Scene time: it only moves while the CPU runs, so a halt freezes the panel. */
  time = 0
  /** The CPU has stopped: hold the time of day where it was. */
  halted = false
  private still = canvas()
  /**
   * Draw the panel into a frame of another shape. The text is laid out for
   * the panel's own proportions, so render at those, then stretch the picture.
   */
  preview(ctx: CanvasRenderingContext2D, w: number, h: number, still: boolean) {
    // The panel may have been resized while only previews were drawn.
    this.layout()
    const { width: pw, height: ph } = this.pixels
    const k = Math.max(1, Math.round(Math.max(w, h) / Math.max(pw, ph)))
    if (this.still.width !== pw * k || this.still.height !== ph * k) {
      this.still.width = pw * k
      this.still.height = ph * k
    }
    this.draw(memory(this.still), this.time, still, pw * k, ph * k)
    ctx.save()
    ctx.resetTransform()
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(this.still, 0, 0, w, h)
    ctx.restore()
  }
  /** Photograph the scene the firmware is about to replace, and paint over it. */
  snapshot(still: boolean) {
    if (still) return
    const photo = canvas()
    photo.width = this.pixels.width
    photo.height = this.pixels.height
    this.draw(memory(photo), this.time, false, photo.width, photo.height, true)
    this.brush.start(photo.width, photo.height, photo, this.machine.ram[M.seed])
  }
  advance(dt: number, still: boolean) {
    this.time += dt
    if (!this.painted) {
      this.painted = true
      if (!still) this.brush.start(this.pixels.width, this.pixels.height)
    } else this.brush.elapsed += dt
    if (still) this.brush.elapsed = this.brush.duration
  }

  draw(
    ctx: CanvasRenderingContext2D,
    time: number,
    still: boolean,
    w = this.frame.width,
    h = this.frame.height,
    photo = false,
  ) {
    const ram = this.machine.ram
    const terrain =
      (ram[M.world] & 0xd3) | (ram[M.seed] << 8) | (ram[M.height] << 16) | (ram[M.width] << 24)
    const arch = ram[M.roof] | (ram[M.towers] << 8) | (ram[M.blocks] << 16) | (ram[M.spread] << 24)
    if (terrain !== this.terrain || ram[M.sky] !== this.skyByte || arch !== this.arch) {
      this.skyByte = ram[M.sky]
      this.arch = arch
      this.terrain = terrain
      landscape(
        ram.subarray(M.video, M.icon),
        this.pixels.width,
        this.pixels.height,
        ram[M.world],
        ram[M.seed],
        ram[M.height],
        ram[M.width],
        ram[M.sky],
        (this.extras = { sites: [] }),
        ram.subarray(M.roof, M.roof + 4),
      )
      // Each column's horizon is where the terrain first covers the sky.
      const { width: pw, height: ph } = this.pixels
      const cover = this.extras.cover!
      this.horizon = new Uint16Array(pw)
      for (let x = 0; x < pw; x++) {
        let y = 0
        while (y < ph && !cover[y * pw + x]) y++
        this.horizon[x] = y
      }
      this.sky = skyPath(this.horizon, 1)
      this.dirty = true
    }
    // A halted CPU stops reading the RTC: the sun and stars hold where they were.
    const day = (this.day = daylight(ram, this.halted && this.day ? this.day.hour : undefined))
    const key = gradeKey(day)
    if (key !== this.grade) {
      this.grade = key
      this.dirty = true
    }
    if (this.dirty || this.revision !== this.machine.videoRevision) this.refresh()
    const r = this.machine.ram,
      ink = this.ink
    // The stars turn with the hour, westward across the sky.
    const spin = Math.floor((((day.hour / 24) * 2.5) % 1) * this.pixels.width)
    if (spin !== this.spun) this.compose(spin)
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(this.scene, 0, 0, w, h)
    const s = Math.sqrt((w * h) / (this.pixels.width * this.pixels.height))
    const speed = still ? 0 : time
    const dark = 1 - day.light
    ctx.save()
    ctx.scale(w / this.pixels.width, h / this.pixels.height)
    this.daySky(ctx, day)
    aurora(ctx, this.pixels.width, this.pixels.height, day, this.sky, ink, speed)
    windows(ctx, this.extras.sites, day, 1, ink, Math.floor(this.pixels.height * 0.79), this.minutes)
    ctx.restore()
    sky(ctx, w, h, s, speed, r[M.world], ink, dark, day.hour, this.sky, w / this.pixels.width)
    weather(ctx, w, h, s, speed, r, ink)
    for (const [x, y, a, b] of lights) {
      const shine = Math.max(0, Math.sin(speed * (1 + a * 2) + b * 24))
      ctx.globalAlpha = shine * 0.8
      ctx.fillStyle = ink[19]
      if (a < 0.56) {
        ctx.globalAlpha = Math.min(1, (ctx.globalAlpha * (r[M.sky] >> 4)) / 8) * dark
        ctx.fillRect(x * w, y * h * 0.57, s * 0.68, s * 0.68)
      } else if (r[M.world] & 128) {
        ctx.fillStyle = ink[11]
        ctx.fillRect(
          w * (0.26 + 0.47 * x) + s * Math.floor(2 * Math.cos(speed + b * 55)),
          (0.797 + y * 0.13) * h,
          s * (1 + a * 3),
          s * 0.65,
        )
      }
    }
    // A shooting star now and then on a starry night; a shower when the
    // weather register asks for one.
    const streak = (t: number, x: number, y: number, length: number) => {
      for (let i = 0; i < length; i++) {
        ctx.globalAlpha = Math.sin((t / 1.25) * Math.PI) * (1 - i / length) ** 2
        ctx.fillStyle = ink[i < 3 ? 15 : 11]
        ctx.fillRect(Math.floor(x / s - t * 50 + i) * s, Math.floor(y / s + t * 25 - i / 2) * s, s, s)
      }
    }
    if (!still && dark > 0.6 && day.rain < 0.2) {
      const meteor = (speed + 1.7) % 10
      if (meteor < 1.25 && r[M.sky] >> 4) streak(meteor, w * 0.74, h * 0.12, 28)
      if (day.meteors)
        for (let k = 0; k < 6; k++) {
          const clock = speed * 0.8 + k * 1.37
          const t = clock % 3.1
          if (t >= 1.25) continue
          const n = Math.floor(clock / 3.1) * 7 + k
          streak(t, w * (0.35 + 0.6 * ((n * 0.618) % 1)), h * (0.03 + 0.25 * ((n * 0.371) % 1)), 14 + ((n * 5) % 16))
        }
    }
    ctx.globalAlpha = 1
    this.rain.draw(ctx, w, h, s, time, day, ink, still, (c, code, x, y, px) => this.glyph(c, code, x, y, px))

    if (photo) return
    if (w === this.frame.width && h === this.frame.height) this.brush.draw(ctx, w, h)
    this.cachedText(ctx, w, h, s, still)
  }

  /**
   * The text, glow and all, kept in a layer and redrawn only when what it
   * shows changes: its RAM, the hover, the clock or the light behind it.
   */
  private cachedText(ctx: CanvasRenderingContext2D, w: number, h: number, s: number, still: boolean) {
    const r = this.machine.ram
    let hash = 2166136261
    for (let i = M.terminal, end = M.font + fontChars.length * 9; i < end; i++) hash = Math.imul(hash ^ r[i], 16777619)
    for (let i = M.screen, end = M.screen + SCREEN_SIZE; i < end; i++) hash = Math.imul(hash ^ r[i], 16777619)
    const light = this.day && this.day.light > 0.05 ? this.day.light.toFixed(3) : 0
    const key = [hash, r[M.cursor], r[M.timelapse], r[M.auto], this.hover, this.music, this.clock, s, still, this.units, this.inks, light].join()
    const size = w + 'x' + h
    let cache = this.texts.get(size)
    if (!cache) {
      const layer = canvas()
      layer.width = w
      layer.height = h
      this.texts.set(size, (cache = { layer, key: '' }))
    }
    if (cache.key !== key) {
      cache.key = key
      const c = memory(cache.layer)
      c.clearRect(0, 0, w, h)
      this.text(c, w, h, s, still)
    }
    ctx.drawImage(cache.layer, 0, 0)
  }

  /**
   * Fit the text grid to the panel and tell the firmware when it changes.
   * Home shows a large address line with its menu beneath. Other pages dock
   * the address line at the top and fill the panel with text.
   */
  layout() {
    const r = this.machine.ram
    const { width: w, height: h } = this.frame
    const page = r[M.pageView] !== 0
    const margin = Math.max(3, Math.round(Math.min(w, h) * 0.035))
    let cols: number, rows: number, x: number, y: number
    if (page) {
      y = margin + 9 + Math.round(LEADING * 0.9)
      x = margin
      cols = Math.floor((w - 2 * margin + 1) / ADVANCE)
      rows = Math.floor((h - y - margin) / LEADING)
      cols = Math.min(cols, 72)
      x = Math.round((w - cols * ADVANCE) / 2)
    } else {
      cols = Math.min(40, Math.floor((w - 2 * margin) / ADVANCE))
      rows = 6
      x = 0
      y = Math.round(h * 0.402 + 4.5 * this.units + 9 * this.units)
    }
    cols = Math.max(8, cols)
    rows = Math.max(1, Math.min(rows, Math.floor(SCREEN_SIZE / cols), 255))
    if (r[M.cols] !== cols || r[M.rows] !== rows) {
      r[M.cols] = cols
      r[M.rows] = rows
      r[M.events] |= Event.resize
    }
    const grid = this.grid
    grid.cols = cols
    grid.rows = rows
    grid.y = y
    grid.units = 1
    if (page) {
      grid.x = x
      grid.indent = []
    } else {
      // Centre each line of the menu under the address line.
      const widths: number[] = []
      for (let row = 0; row < Math.min(rows, r[M.total]); row++) {
        let n = cols
        while (n && r[M.screen + row * cols + n - 1] === 32) n--
        widths.push(n)
      }
      const widest = Math.max(0, ...widths)
      grid.x = Math.round((w - widest * ADVANCE + 1) / 2)
      grid.indent = widths.map((n) => Math.floor(((widest - n) * ADVANCE) / 2))
    }
  }

  /** The link table entry drawn at an LCD cell, or -1. */
  linkAt(cx: number, cy: number) {
    const r = this.machine.ram,
      g = this.grid
    const row = Math.floor((cy - g.y) / LEADING),
      col = Math.floor((cx - g.x - (g.indent[row] ?? 0)) / ADVANCE)
    if (row < 0 || col < 0 || row >= g.rows || col >= g.cols) return { col, row, link: -1 }
    for (let i = 0; i < r[M.links]; i++) {
      const at = M.linkTable + i * 4
      if (r[at] === row && col >= r[at + 1] && col < r[at + 1] + r[at + 2]) return { col, row, link: i }
    }
    return { col, row, link: -1 }
  }

  private glyph(ctx: CanvasRenderingContext2D, ch: number, x: number, y: number, px: number) {
    const r = this.machine.ram
    const slot = fontChars.indexOf(String.fromCharCode(ch))
    const addr = M.font + slot * 9
    for (let row = 0; row < 9; row++) {
      // Characters without a glyph show their code as a bit pattern.
      const bits = slot >= 0 ? r[addr + row] : ch > 32 && ch < 127 ? (row === 8 ? 63 : 0) : ch
      if (ch === 32 && slot < 0) continue
      for (let col = 0; col < 6; col++) {
        if ((bits & (32 >> col)) === 0) continue
        const a = Math.round(x + col * px),
          b = Math.round(y + row * px)
        ctx.rect(a, b, Math.round(x + (col + 1) * px) - a, Math.round(y + (row + 1) * px) - b)
      }
    }
  }

  private text(ctx: CanvasRenderingContext2D, w: number, h: number, s: number, still: boolean) {
    const r = this.machine.ram,
      ink = this.ink
    const page = r[M.pageView] !== 0
    const accent = ink[r[M.tint] & 31]
    const g = this.grid
    const scale = w / this.frame.width
    const length = Math.min(r[M.length], LINE_MAX)
    const line = Array.from(r.subarray(M.terminal, M.terminal + length))
    const caret = Math.min(length, r[M.caret])
    // The address line: large on the home page, docked on other pages.
    let units = page ? 1 : this.units
    const room = (n: number, u: number) => (11 + n * 8 + 6) * u * s
    if (!page && room(Math.max(11, length), units) > w * 0.92) units = 1
    const px = units * s
    let left = page
      ? Math.round(g.x * scale)
      : Math.round((w - room(Math.max(11, length), units)) / 2)
    const top = page
      ? Math.round(Math.max(3, Math.round(Math.min(this.frame.width, this.frame.height) * 0.035)) * scale)
      : Math.round(h * 0.402 - 4.5 * px)
    if (left < 0) left = Math.round(2 * s)
    // Show the end of a line too long for the panel.
    const visible = Math.max(1, Math.floor((w - left - 17 * px) / (8 * px)))
    const first = Math.max(0, Math.min(caret, length) - visible + 1, length - visible)
    g.prompt = {
      x: left / scale,
      y: top / scale,
      w: (11 + 8 * Math.min(visible, Math.max(11, length)) + 6) * units,
      h: 9 * units,
    }
    const editing = r[M.edit] !== 0
    // By day the home text needs shade to stay legible: the terminal colours
    // of the warmer scenes sit close to their skies. It spans the address
    // line and the menu beneath it.
    const day = this.day
    if (!page && day && day.light > 0.05) {
      const bottom = (g.y + Math.min(g.rows, r[M.total]) * LEADING) * scale
      const cy = (top + bottom) / 2
      const shade = ctx.createRadialGradient(w / 2, cy, 0, w / 2, cy, w * 0.42)
      shade.addColorStop(0, `rgba(2,8,14,${0.8 * day.light})`)
      shade.addColorStop(0.55, `rgba(2,8,14,${0.5 * day.light})`)
      shade.addColorStop(1, 'rgba(2,8,14,0)')
      ctx.save()
      ctx.translate(0, cy)
      ctx.scale(1, Math.max(0.45, (bottom - top + 40 * s) / (w * 0.42 * 1.1)))
      ctx.translate(0, -cy)
      ctx.fillStyle = shade
      ctx.fillRect(0, cy - w, w, 2 * w)
      ctx.restore()
    }
    // Pages sit on a dimmed panel so the text reads over the scenery.
    if (page) {
      ctx.fillStyle = '#01060bcc'
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = ink[3]
      ctx.fillRect(0, Math.round(top + 9 * px + LEADING * 0.4 * s), w, Math.max(1, Math.round(s)))
    }
    const draw = (glow: boolean) => {
      ctx.shadowBlur = glow ? Math.max(1.5, px * 1.4) : 0
      ctx.globalAlpha = glow ? 0.65 : 1
      ctx.fillStyle = ctx.shadowColor = accent
      ctx.beginPath()
      this.glyph(ctx, 62, left, top, px)
      ctx.fill()
      ctx.fillStyle = ctx.shadowColor = ink[17]
      ctx.beginPath()
      for (let j = first; j < length; j++) this.glyph(ctx, line[j], left + (11 + (j - first) * 8) * px, top, px)
      ctx.fill()
      // A block cursor. Inside the line it covers its character, drawn in
      // reverse, and it stays solid while it moves.
      if (!r[M.cursor] || caret < length || still || editing) {
        const c = caret - first
        const x = Math.round(left + (11 + c * 8) * px)
        ctx.fillStyle = ctx.shadowColor = accent
        ctx.fillRect(x - Math.round(px), top - Math.round(px), Math.round(7 * px), Math.round(11 * px))
        if (caret < length && !glow) {
          ctx.fillStyle = ink[0]
          ctx.beginPath()
          this.glyph(ctx, line[caret], left + (11 + c * 8) * px, top, px)
          ctx.fill()
        }
      }
      // Text grid at one LCD cell per font pixel.
      const cols = r[M.cols],
        rows = Math.min(r[M.rows], r[M.total])
      if (cols !== g.cols) return
      const tx = g.x * scale,
        ty = g.y * scale
      const at = (col: number, row: number) =>
        [tx + (col * ADVANCE + (g.indent[row] ?? 0)) * s, ty + row * LEADING * s] as const
      // Body text is the terminal's own ink, so each scene's console reads as one colour.
      ctx.fillStyle = ctx.shadowColor = ink[17]
      ctx.beginPath()
      for (let row = 0; row < rows; row++)
        for (let col = 0; col < cols; col++) {
          const ch = r[M.screen + row * cols + col]
          if (ch !== 32) this.glyph(ctx, ch, ...at(col, row), s)
        }
      ctx.fill()
      // Links are underlined in the accent colour; the hovered or selected
      // link is drawn in reverse video.
      for (let i = 0; i < r[M.links]; i++) {
        const k = M.linkTable + i * 4
        const [row, col, n] = [r[k], r[k + 1], r[k + 2]]
        if (row >= rows) continue
        const [x, y] = at(col, row)
        const active = i === this.hover || i === r[M.selected]
        const width = (n * ADVANCE - 1) * s
        if (active) {
          ctx.fillStyle = ctx.shadowColor = accent
          ctx.fillRect(Math.round(x - s), Math.round(y - s), Math.round(width + 2 * s), Math.round(11 * s))
          if (!glow) {
            ctx.fillStyle = ink[0]
            ctx.beginPath()
            for (let j = 0; j < n; j++) this.glyph(ctx, r[M.screen + row * cols + col + j], x + j * ADVANCE * s, y, s)
            ctx.fill()
          }
        } else {
          ctx.fillStyle = ctx.shadowColor = accent
          ctx.beginPath()
          for (let j = 0; j < n; j++) this.glyph(ctx, r[M.screen + row * cols + col + j], x + j * ADVANCE * s, y, s)
          ctx.rect(Math.round(x), Math.round(y + 9.5 * s), Math.round(width), Math.max(1, Math.round(s)))
          ctx.fill()
        }
      }
      // A scroll bar when the page runs past the panel.
      if (page && r[M.total] > r[M.rows]) {
        const total = r[M.total],
          shown = r[M.rows]
        const height = shown * LEADING * s
        const bar = Math.max(4 * s, (height * shown) / total)
        const y = ty + ((height - bar) * r[M.scroll]) / (total - shown)
        ctx.fillStyle = ctx.shadowColor = ink[7]
        ctx.fillRect(Math.round(w - 3 * s), Math.round(y), Math.max(1, Math.round(s)), Math.round(bar))
      }
      // The status corner: music, a new landscape and the clock, drawn from
      // font RAM like everything else. A timelapse adds one fast-forward
      // chevron, and a faster one two.
      const rate = r[M.timelapse]
      const fast = rate > 1
      const chevrons = rate >= Lapse.fastest ? ' >>>' : rate >= Lapse.faster ? ' >>' : fast ? ' >' : ''
      const items: [string, 'music' | 'shuffle' | 'clock', string][] = [
        [String.fromCharCode(NOTE), 'music', ink[this.music ? 13 : 5]],
        [String.fromCharCode(DIE), 'shuffle', ink[r[M.auto] ? 11 : 6]],
        [this.clock + chevrons, 'clock', ink[fast ? 13 : page ? 11 : 9]],
      ]
      const width = items.reduce((n, [t]) => n + t.length * 8 + 8, -8)
      const margin = Math.max(3, Math.round(Math.min(this.frame.width, this.frame.height) * 0.035)) * scale
      let cx = w - (page ? g.x * scale : margin) - (width - 2) * s
      const cy = page ? top : margin
      g.status = []
      // On narrow pages the address line wins: the clock goes first, then the icons.
      const room = !page || cx > left + (11 + 8 * Math.min(visible, length) + 14) * px
      const shown = room ? items : items.slice(0, 2)
      if (!room) cx = w - g.x * scale - 22 * s
      if (!page || cx > left + (11 + 8 * Math.min(visible, length) + 6) * px)
        for (const [text, action, color] of shown) {
          g.status.push({ x: cx / scale - 3, y: cy / scale - 3, w: text.length * 8 + 4, h: 15, action })
          ctx.fillStyle = ctx.shadowColor = color
          ctx.beginPath()
          for (let j = 0; j < text.length; j++) this.glyph(ctx, text.charCodeAt(j), cx + j * 8 * s, cy, s)
          ctx.fill()
          cx += (text.length * 8 + 8) * s
        }
    }
    ctx.save()
    draw(true)
    draw(false)
    ctx.restore()
  }
}
