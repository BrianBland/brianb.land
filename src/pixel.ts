// The board as pixel art. Everything lands on a coarse grid of art pixels,
// in a fixed set of inks: wires go through a rasterizer that keeps 45° runs
// exact, labels use the panel's own font or a 3 × 5 one for small print, and
// whatever is still drawn as vectors gets snapped to the inks afterwards.
import { glyph } from './display.ts'
import type { Point } from './signals.ts'

export const pixel = { on: typeof location === 'undefined' || !new URLSearchParams(location.search).has('vector') }

const inks = [
  // The panel's ramp.
  '04090e', '060e15', '081620', '0a1d27', '0c2530', '0e303a', '103f48', '12505a',
  '16646b', '207e7e', '33968b', '53ae96', '70c4a3', '93dcaf', 'bbf0c7', 'e2ffdc', '55ffad',
  // Board greens and blues.
  '04131a', '0c2e2e', '12413c', '246353', '367460', '649985', '245467', '60defa',
  // Copper, gold and solder.
  '1c1408', '3a2a12', '594023', '7f5631', 'a77d49', 'c79a59', 'ffc568', 'ffe6ac',
  // Graphite packages and silkscreen.
  '0a1015', '121c23', '1b292e', '2a3a42', '475259', '8a9894', 'd3e2dd',
  // Heat, faults and the die.
  'ffbd69', 'fff5cb', 'ff695d', '2c1014', '44386c', '6e4c75',
].map((h) => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4), 16)])

let lut: Uint32Array | null = null
/** Nearest ink for every 15-bit colour, as little-endian RGBA. */
function table() {
  if (lut) return lut
  lut = new Uint32Array(32768)
  for (let i = 0; i < 32768; i++) {
    const r = ((i >> 10) << 3) | 4,
      g = (((i >> 5) & 31) << 3) | 4,
      b = ((i & 31) << 3) | 4
    let best = 0,
      min = Infinity
    for (let k = 0; k < inks.length; k++) {
      const [R, G, B] = inks[k]
      const d = (r - R) ** 2 * 0.3 + (g - G) ** 2 * 0.59 + (b - B) ** 2 * 0.11
      if (d < min) {
        min = d
        best = k
      }
    }
    const [R, G, B] = inks[best]
    lut[i] = 0xff000000 | (B << 16) | (G << 8) | R
  }
  return lut
}

/** Snap a canvas, or a part of it, to the inks. */
export function snap(ctx: CanvasRenderingContext2D, x = 0, y = 0, w = ctx.canvas.width, h = ctx.canvas.height) {
  if (w <= 0 || h <= 0) return
  const image = ctx.getImageData(x, y, w, h)
  const data = new Uint32Array(image.data.buffer)
  const t = table()
  for (let i = 0; i < data.length; i++) {
    const c = data[i]
    data[i] = t[((c & 0xf8) << 7) | ((c >> 6) & 0x3e0) | ((c >> 19) & 0x1f)]
  }
  ctx.putImageData(image, x, y)
}

/** Map a point through the context's transform, to device pixels. */
function device(ctx: CanvasRenderingContext2D, x: number, y: number): Point {
  const m = ctx.getTransform()
  return [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]
}
/** Device pixels per unit of the current transform. */
const scale = (ctx: CanvasRenderingContext2D) => Math.hypot(ctx.getTransform().a, ctx.getTransform().b)

/**
 * Rasterize a polyline already in device pixels. Straight runs stay straight
 * and near-45° runs become exact 45° steps; whatever rounding leaves over is
 * laid on the side where it merges into the neighbouring straight run, so
 * bends never pick up a stray one-pixel jog.
 */
export function raster(points: Point[]): Int16Array {
  const p = points.map(([x, y]) => [Math.round(x), Math.round(y)])
  const out: number[] = []
  const push = (x: number, y: number) => {
    const n = out.length
    if (n && out[n - 2] === x && out[n - 1] === y) return
    out.push(x, y)
  }
  const axis = (i: number) => {
    // 'x' or 'y' if segment i runs straight along that axis.
    if (i < 0 || i >= p.length - 1) return ''
    const dx = p[i + 1][0] - p[i][0],
      dy = p[i + 1][1] - p[i][1]
    return dy === 0 && dx ? 'x' : dx === 0 && dy ? 'y' : ''
  }
  if (p.length) push(p[0][0], p[0][1])
  for (let i = 0; i < p.length - 1; i++) {
    let [x, y] = p[i]
    const [x1, y1] = p[i + 1]
    const dx = x1 - x,
      dy = y1 - y
    const ax = Math.abs(dx),
      ay = Math.abs(dy),
      sx = Math.sign(dx),
      sy = Math.sign(dy)
    const straight = (n: number, ux: number, uy: number) => {
      for (let k = 0; k < n; k++) push((x += ux), (y += uy))
    }
    if (!ax || !ay) straight(Math.max(ax, ay), sx, sy)
    else if (Math.min(ax, ay) / Math.max(ax, ay) >= 0.7) {
      const n = Math.min(ax, ay),
        major = ax > ay ? 'x' : 'y'
      const rest = Math.max(ax, ay) - n
      const [ux, uy] = major === 'x' ? [sx, 0] : [0, sy]
      const first = rest && axis(i - 1) === major && axis(i + 1) !== major
      if (first) straight(rest, ux, uy)
      straight(n, sx, sy)
      if (!first) straight(rest, ux, uy)
    } else {
      // Anything else: Bresenham.
      let err = ax - ay
      while (x !== x1 || y !== y1) {
        const e2 = 2 * err
        if (e2 > -ay) {
          err -= ay
          x += sx
        }
        if (e2 < ax) {
          err += ax
          y += sy
        }
        push(x, y)
      }
    }
  }
  return Int16Array.from(out)
}

/** A polyline in the context's coordinates, rasterized to device pixels. */
export function rasterIn(ctx: CanvasRenderingContext2D, points: Point[]) {
  return raster(points.map(([x, y]) => device(ctx, x, y)))
}

/** Plot rasterized pixels with a square brush, ignoring the transform. */
export function plot(ctx: CanvasRenderingContext2D, pixels: Int16Array, color: string, brush = 1) {
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.fillStyle = color
  const o = (brush - 1) >> 1
  for (let i = 0; i < pixels.length; i += 2) ctx.fillRect(pixels[i] - o, pixels[i + 1] - o, brush, brush)
  ctx.restore()
}

/** A stroke width in the context's units, as an odd brush in device pixels. */
export function brush(ctx: CanvasRenderingContext2D, width: number) {
  const n = Math.max(1, Math.round(width * scale(ctx)))
  return n > 1 && n % 2 === 0 ? n + 1 : n
}

/**
 * Dashes along rasterized pixels: `on` and `period` in the same units as
 * `step`, the length of one pixel, and `offset` like lineDashOffset.
 */
export function dash(
  ctx: CanvasRenderingContext2D,
  pixels: Int16Array,
  step: number,
  on: number,
  period: number,
  offset: number,
) {
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  for (let i = 0, k = 0; i < pixels.length; i += 2, k++) {
    const phase = (((k * step + offset) % period) + period) % period
    if (phase < on) ctx.fillRect(pixels[i], pixels[i + 1], 1, 1)
  }
  ctx.restore()
}

/** A via: a ring of four pixels round a dark drill hole. */
export function via(ctx: CanvasRenderingContext2D, x: number, y: number) {
  const [X, Y] = device(ctx, x, y).map(Math.round)
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.fillStyle = '#49786d'
  ctx.fillRect(X - 1, Y, 3, 1)
  ctx.fillRect(X, Y - 1, 1, 3)
  ctx.fillStyle = '#04131a'
  ctx.fillRect(X, Y, 1, 1)
  ctx.restore()
}

/** A rectangle outline on whole device pixels. */
export function frame(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const [X0, Y0] = device(ctx, x, y).map(Math.round)
  const [X1, Y1] = device(ctx, x + w, y + h).map(Math.round)
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.fillRect(X0, Y0, X1 - X0, 1)
  ctx.fillRect(X0, Y1 - 1, X1 - X0, 1)
  ctx.fillRect(X0, Y0, 1, Y1 - Y0)
  ctx.fillRect(X1 - 1, Y0, 1, Y1 - Y0)
  ctx.restore()
}

/** Where a grid of LEDs lands for a box in device pixels: origin and pitch. */
export function grid(X0: number, Y0: number, X1: number, Y1: number, cols: number, rows: number) {
  const px = Math.max(2, Math.round((X1 - X0) / cols)),
    py = Math.max(2, Math.round((Y1 - Y0) / rows))
  return { ox: Math.round((X0 + X1 - px * cols) / 2), oy: Math.round((Y0 + Y1 - py * rows) / 2), px, py }
}

/**
 * A grid of LEDs filling a box in the context's coordinates, on whole
 * pixels: pitch rounded from the box, one pixel of gap between lights.
 */
export function leds(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  cols: number,
  rows: number,
  color: (col: number, row: number) => string,
) {
  const [X0, Y0] = device(ctx, x, y)
  const [X1, Y1] = device(ctx, x + w, y + h)
  const { ox, oy, px, py } = grid(X0, Y0, X1, Y1, cols, rows)
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < cols; col++) {
      ctx.fillStyle = color(col, row)
      ctx.fillRect(ox + col * px, oy + row * py, px - 1, py - 1)
    }
  ctx.restore()
}

// A 3 × 5 font for the board's small print, three bits a row.
const micro: Record<string, number[]> = {}
for (const [c, rows] of Object.entries({
  A: '010 101 111 101 101', B: '110 101 110 101 110', C: '011 100 100 100 011', D: '110 101 101 101 110',
  E: '111 100 110 100 111', F: '111 100 110 100 100', G: '011 100 101 101 011', H: '101 101 111 101 101',
  I: '111 010 010 010 111', J: '001 001 001 101 010', K: '101 101 110 101 101', L: '100 100 100 100 111',
  M: '101 111 111 101 101', N: '110 101 101 101 101', O: '010 101 101 101 010', P: '110 101 110 100 100',
  Q: '010 101 101 110 011', R: '110 101 110 101 101', S: '011 100 010 001 110', T: '111 010 010 010 010',
  U: '101 101 101 101 111', V: '101 101 101 101 010', W: '101 101 111 111 101', X: '101 101 010 101 101',
  Y: '101 101 010 010 010', Z: '111 001 010 100 111',
  0: '111 101 101 101 111', 1: '010 110 010 010 111', 2: '110 001 010 100 111', 3: '110 001 010 001 110',
  4: '101 101 111 001 001', 5: '111 100 110 001 110', 6: '011 100 110 101 010', 7: '111 001 010 010 010',
  8: '010 101 010 101 010', 9: '010 101 011 001 110',
  ' ': '000 000 000 000 000', '/': '001 001 010 100 100', '.': '000 000 000 000 010',
  // Taller than the rest: the stroke runs a pixel past the S at each end.
  $: '010 011 100 010 001 110 010',
  '-': '000 000 111 000 000', ':': '000 010 000 010 000', '·': '000 000 010 000 000', '+': '000 010 111 010 000',
  '(': '010 100 100 100 010', ')': '010 001 001 001 010', '%': '101 001 010 100 101', '×': '000 101 010 101 000',
  '=': '000 111 000 111 000', ',': '000 000 000 010 100', "'": '010 010 000 000 000', '?': '110 001 010 000 010',
  '!': '010 010 010 000 010', '#': '101 111 101 111 101', '→': '010 001 111 001 010', '>': '100 010 001 010 100',
  '<': '001 010 100 010 001', '_': '000 000 000 000 111',
}))
  micro[c] = rows.split(' ').map((r) => parseInt(r, 2))
const same: Record<string, string> = { '–': '-', '—': '-', '•': '·' }
// Big print borrows the inspector font's extras where the panel has none.
const wide: Record<string, number[]> = {
  $: [12, 31, 48, 48, 30, 3, 3, 62, 12],
  '→': [0, 0, 12, 6, 63, 6, 12, 0, 0],
  '·': [0, 0, 0, 0, 12, 12, 0, 0, 0],
}

/**
 * Text on whole pixels. Big print, from about seven device pixels a letter,
 * uses the panel font; smaller print the 3 × 5 font. Follows the context's
 * font size, textAlign, textBaseline and fillStyle, like fillText.
 */
export function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number) {
  const size = parseFloat(/(\d+(?:\.\d+)?)px/.exec(ctx.font)?.[1] ?? '10') * scale(ctx)
  const big = size >= 6.5
  const [ch, advance] = big ? [9, 7] : [5, 4]
  const width = [...s].length * advance - 1
  let [X, Y] = device(ctx, x, y)
  X -= ctx.textAlign === 'center' ? width / 2 : ctx.textAlign === 'right' || ctx.textAlign === 'end' ? width : 0
  Y -= ctx.textBaseline === 'middle' ? ch / 2 : ctx.textBaseline === 'top' ? 0 : ch
  print(ctx, s, Math.round(X), Math.round(Y), big)
}

/**
 * Text at a top-left corner in device pixels, in the current fillStyle.
 * unit: device pixels per font pixel.
 */
export function print(ctx: CanvasRenderingContext2D, s: string, X: number, Y: number, big = false, unit = 1) {
  const [cw, ch, advance] = big ? [6, 9, 7] : [3, 5, 4]
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.shadowBlur = 0
  ctx.shadowColor = 'transparent'
  for (const c of [...s].map((c) => same[c] ?? c)) {
    const rows = big ? (glyph(c) ?? wide[c] ?? glyph(c.toUpperCase())) : micro[c.toUpperCase()]
    // A glyph taller than the cell overhangs it by a row at each end.
    const top = rows ? (ch - rows.length) / 2 : 0
    if (rows)
      for (let r = 0; r < rows.length; r++)
        for (let k = 0; k < cw; k++)
          if ((rows[r] >> (cw - 1 - k)) & 1) ctx.fillRect(X + k * unit, Y + (top + r) * unit, unit, unit)
    X += advance * unit
  }
  ctx.restore()
}

/** How wide a string prints, in pixels. */
export const measure = (s: string, big = false) => [...s].length * (big ? 7 : 4) - 1
