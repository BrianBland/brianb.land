import { cssColors, gradedPalette } from './palette.ts'
import { weather } from './weather.ts'
import { Repaint } from './repaint.ts'
import { sky } from './sky.ts'
import { Machine, M, title } from './machine.ts'
import { landscape, random } from './landscape.ts'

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
}
export const canvas = () => document.createElement('canvas')
// Store just the installed glyphs so the sound chip can map a full
// eight-bar score into the address space below the font.
export const fontChars = Object.keys(glyphs).sort().join('')
export function initFont(r: Uint8Array) {
  for (let i = 0; i < fontChars.length; i++) r.set(glyphs[fontChars[i]], M.font + i * 9)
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
  w = 0
  h = 0
  constructor(machine: Machine) {
    this.machine = machine
    initFont(machine.ram)
  }

  resize(w: number, h: number) {
    this.w = w
    this.h = h
    const fw = Math.max(48, Math.floor(Math.sqrt(((M.mirror - M.video) * w) / h)))
    const fh = Math.floor((M.mirror - M.video) / fw)
    if (this.pixels.width !== fw || this.pixels.height !== fh) {
      this.pixels.width = fw
      this.pixels.height = fh
      this.terrain = -1
    }
    this.base.width = w
    this.base.height = h
    this.dirty = true
  }

  refresh() {
    const r = this.machine.ram
    const { width: w, height: h } = this.pixels
    const g = this.pixels.getContext('2d')!
    const data = g.createImageData(w, h)
    this.palette.set(gradedPalette(r))
    this.ink = cssColors(this.palette)
    for (let i = 0; i < w * h; i++) {
      const src = (r[M.video + i] & 31) * 3
      data.data[i * 4] = this.palette[src]
      data.data[i * 4 + 1] = this.palette[src + 1]
      data.data[i * 4 + 2] = this.palette[src + 2]
      data.data[i * 4 + 3] = 255
    }
    g.putImageData(data, 0, 0)
    const ctx = this.base.getContext('2d')!
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(this.pixels, 0, 0, this.w, this.h)
    const shade = ctx.createLinearGradient(0, 0, 0, this.h)
    shade.addColorStop(0, '#00050c52')
    shade.addColorStop(0.32, '#00000000')
    shade.addColorStop(0.8, '#00000000')
    shade.addColorStop(1, '#01070ded')
    ctx.fillStyle = shade
    ctx.fillRect(0, 0, this.w, this.h)
    this.dirty = false
    this.revision = this.machine.videoRevision
  }

  reroll(time: number, still: boolean) {
    if (!still) {
      const photo = canvas()
      photo.width = this.pixels.width
      photo.height = this.pixels.height
      this.draw(photo.getContext('2d')!, time, false, photo.width, photo.height, true)
      this.brush.start(photo.width, photo.height, photo, this.machine.ram[M.seed])
    }
    this.machine.reroll()
    this.age = 0
  }
  advance(dt: number, time: number, still: boolean, busy: boolean) {
    if (!this.painted) {
      this.painted = true
      if (!still) this.brush.start(this.pixels.width, this.pixels.height)
    } else this.brush.elapsed += dt
    if (still) this.brush.elapsed = this.brush.duration
    if (this.machine.ram[M.mode] || !this.machine.ram[M.auto]) this.age = 0
    else if (!busy) {
      this.age += dt
      if (this.age >= this.machine.ram[M.auto] && !this.brush.active) this.reroll(time, still)
    }
  }

  draw(
    ctx: CanvasRenderingContext2D,
    time: number,
    still: boolean,
    w = this.w,
    h = this.h,
    photo = false,
  ) {
    const ram = this.machine.ram
    const terrain =
      (ram[M.world] & 0xd3) | (ram[M.seed] << 8) | (ram[M.height] << 16) | (ram[M.width] << 24)
    if (terrain !== this.terrain || ram[M.sky] !== this.skyByte) {
      this.skyByte = ram[M.sky]
      this.terrain = terrain
      landscape(
        ram.subarray(M.video, M.mirror),
        this.pixels.width,
        this.pixels.height,
        ram[M.world],
        ram[M.seed],
        ram[M.height],
        ram[M.width],
        ram[M.sky],
      )
      this.dirty = true
    }
    if (this.dirty || this.revision !== this.machine.videoRevision) this.refresh()
    const r = this.machine.ram,
      ink = this.ink
    ctx.drawImage(this.base, 0, 0, w, h)
    const s = Math.sqrt((w * h) / (this.pixels.width * this.pixels.height))
    const speed = still ? 0 : time
    sky(ctx, w, h, s, speed, r[M.world], ink)
    weather(ctx, w, h, s, speed, r, ink)
    for (const [x, y, a, b] of lights) {
      const shine = Math.max(0, Math.sin(speed * (1 + a * 2) + b * 24))
      ctx.globalAlpha = shine * 0.8
      ctx.fillStyle = ink[19]
      if (a < 0.56) {
        ctx.globalAlpha = Math.min(1, (ctx.globalAlpha * (r[M.sky] >> 4)) / 8)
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
    const meteor = (speed + 1.7) % 10
    if (meteor < 1.25 && !still && r[M.sky] >> 4) {
      for (let i = 0; i < 28; i++) {
        ctx.globalAlpha = Math.sin((meteor / 1.25) * Math.PI) * (1 - i / 28) ** 2
        ctx.fillStyle = ink[i < 3 ? 15 : 11]
        ctx.fillRect(
          Math.floor((w * 0.74) / s - meteor * 50 + i) * s,
          Math.floor((h * 0.12) / s + meteor * 25 - i / 2) * s,
          s,
          s,
        )
      }
    }
    ctx.globalAlpha = 1

    if (photo) return
    if (w === this.w && h === this.h) this.brush.draw(ctx, w, h)
    const px = Math.min(w * (w < 650 ? 0.00736 : 0.00565), h * 0.012, 10)
    const left = Math.round((w - px * 102) / 2)
    const top = Math.round(h * 0.402 - 4.5 * px)
    const accent = ink[r[M.tint] & 31]
    const glyph = (ch: number, offset: number, color: string) => {
      const x = left + offset * px
      const slot = fontChars.indexOf(String.fromCharCode(ch))
      const addr = M.font + slot * 9
      ctx.fillStyle = color
      ctx.shadowColor = color
      ctx.beginPath()
      for (let row = 0; row < 9; row++) {
        const bits = slot >= 0 ? r[addr + row] : ch >= 32 && ch < 127 ? 0 : ch
        for (let col = 0; col < 6; col++) {
          if ((bits & (32 >> col)) === 0) continue
          const a = Math.round(x + col * px),
            b = Math.round(top + row * px)
          ctx.rect(a, b, Math.round(x + (col + 1) * px) - a, Math.round(top + (row + 1) * px) - b)
        }
      }
      if (!glyphs[String.fromCharCode(ch)] && ch > 32 && ch < 127) {
        ctx.font = 'bold ' + px * 10 + 'px monospace'
        ctx.fillText(String.fromCharCode(ch), x, top + 9 * px, 6 * px)
      } else ctx.fill()
    }
    ctx.save()
    ctx.shadowBlur = px * 1.25
    ctx.globalAlpha = 0.65
    function line() {
      glyph(62, 0, accent)
      const length = Math.min(r[M.length], title.length)
      for (let j = 0; j < length; j++) glyph(r[M.terminal + j], 10 + j * 7.75, ink[17])
      const caret = Math.min(length, r[M.caret])
      if (!r[M.cursor] || length < title.length || caret < length || still) {
        ctx.fillStyle = accent
        ctx.shadowColor = accent
        ctx.fillRect(
          Math.round(left + (10 + caret * 7.75 - (caret < length ? 1.32 : 0)) * px),
          top,
          caret < length ? Math.max(2, Math.round(0.91 * px)) : Math.round(4.5 * px),
          Math.round(9 * px),
        )
      }
    }
    line()
    ctx.shadowBlur = 0
    ctx.globalAlpha = 1
    line()
    ctx.restore()
  }
}
