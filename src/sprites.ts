// The board's parts drawn as pixel art, straight onto the art-pixel grid:
// every rectangle on whole pixels, every colour one of the board's inks.
// Each part is laid out from its rectangle in art pixels, so it redraws
// cleanly at any board size; the details that live in a part's own drawing
// space (the CPU's 320 units, the DIMM's 400 × 136) keep those coordinates.
import { random } from './landscape.ts'
import { chips, chipX, CHIP_W } from './memory.ts'
import { measure, print, raster, type Paint } from './pixel.ts'
import type { Point } from './signals.ts'

type C = CanvasRenderingContext2D
/** A part's rectangle in art pixels. */
export type Box = { x: number; y: number; w: number; h: number }

const ink = {
  void: '#04090e',
  board: '#04131a',
  shadow: '#060e15',
  well: '#0a1015',
  graphite: '#1b292e',
  deep: '#121c23',
  edge: '#2a3a42',
  light: '#475259',
  silver: '#8a9894',
  silk: '#d3e2dd',
  goldDark: '#594023',
  gold: '#a77d49',
  goldLight: '#c79a59',
  goldBright: '#ffc568',
  shine: '#ffe6ac',
  pcb: '#246353',
  pcbLight: '#367460',
  pcbEdge: '#649985',
  pcbDark: '#12413c',
  teal: '#12505a',
  tealDark: '#103f48',
  tealMid: '#207e7e',
  tealLight: '#33968b',
  mint: '#93dcaf',
  purple: '#44386c',
}

/** Fill between pixel edges, rounding each edge on its own. */
function box(c: Paint, x0: number, y0: number, x1: number, y1: number, color: string) {
  const X0 = Math.round(x0),
    Y0 = Math.round(y0)
  const w = Math.round(x1) - X0,
    h = Math.round(y1) - Y0
  if (w <= 0 || h <= 0) return
  c.fillStyle = color
  c.fillRect(X0, Y0, w, h)
}
const dot = (c: Paint, x: number, y: number, color: string) => box(c, x, y, x + 1, y + 1, color)

/** A filled circle, centred between pixels when the diameter is even. */
function disc(c: Paint, cx: number, cy: number, r: number, color: string) {
  c.fillStyle = color
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
    const dy = y + 0.5 - cy
    if (Math.abs(dy) > r) continue
    const half = Math.sqrt(r * r - dy * dy)
    const x0 = Math.round(cx - half),
      x1 = Math.round(cx + half)
    if (x1 > x0) c.fillRect(x0, y, x1 - x0, 1)
  }
}

/**
 * A moulded package: dark outline with the corners nipped off, a lit top
 * and left edge, a shaded bottom and right.
 */
function plate(c: C, x0: number, y0: number, x1: number, y1: number, fill = ink.graphite, lit = ink.edge, shade = ink.deep) {
  x0 = Math.round(x0)
  y0 = Math.round(y0)
  x1 = Math.round(x1)
  y1 = Math.round(y1)
  box(c, x0 + 1, y0, x1 - 1, y1, ink.well)
  box(c, x0, y0 + 1, x1, y1 - 1, ink.well)
  box(c, x0 + 1, y0 + 1, x1 - 1, y1 - 1, fill)
  box(c, x0 + 1, y0 + 1, x1 - 1, y0 + 2, lit)
  box(c, x0 + 1, y0 + 1, x0 + 2, y1 - 1, lit)
  box(c, x0 + 2, y1 - 2, x1 - 1, y1 - 1, shade)
  box(c, x1 - 2, y0 + 2, x1 - 1, y1 - 1, shade)
}
/** A recess: shaded top and left, lit bottom and right. */
function well(c: C, x0: number, y0: number, x1: number, y1: number, fill = ink.shadow) {
  box(c, x0, y0, x1, y1, fill)
  box(c, x0, y0, x1, y0 + 1, ink.well)
  box(c, x0, y0, x0 + 1, y1, ink.well)
  box(c, x0 + 1, y1 - 1, x1, y1, ink.edge)
  box(c, x1 - 1, y0 + 1, x1, y1, ink.edge)
}

/**
 * A row of gull-wing leads along one side, pitch 3: two pixels of lead,
 * one of gap, lit at the tip and dark where they enter the package.
 * side: 0 top, 1 right, 2 bottom, 3 left. Leads run from the body edge out.
 */
function leads(c: C, b: Box, side: number, length: number, pitch = 3, width = 2, from = 0, to = 1) {
  const along = side % 2 ? b.h : b.w
  const start = along * from,
    span = along * (to - from)
  const n = Math.max(1, Math.floor((span - 2) / pitch))
  const offset = Math.round(start + (span - n * pitch + (pitch - width)) / 2)
  for (let i = 0; i < n; i++) {
    const a = offset + i * pitch
    for (let k = 0; k < length; k++) {
      // Dark where the lead leaves the package, brightest at the foot.
      const color =
        k === 0 && length > 2
          ? ink.goldDark
          : k === length - 1
            ? length > 3 ? ink.goldBright : ink.goldLight
            : ink.gold
      const [x, y, w, h] =
        side === 0
          ? [b.x + a, b.y - 1 - k, width, 1]
          : side === 2
            ? [b.x + a, b.y + b.h + k, width, 1]
            : side === 3
              ? [b.x - 1 - k, b.y + a, 1, width]
              : [b.x + b.w + k, b.y + a, 1, width]
      box(c, x, y, x + w, y + h, color)
    }
  }
}

/** A hard drop shadow, one pixel down and right of the part. */
function drop(c: C, b: Box) {
  box(c, b.x + 1, b.y + 2, b.x + b.w + 1, b.y + b.h + 2, ink.void)
}

/** The BB-32E: a quad flat pack with an exposed die, in 320 units a side. */
function cpu(c: C, b: Box, lead: number) {
  for (let side = 0; side < 4; side++) leads(c, b, side, lead)
  drop(c, b)
  plate(c, b.x, b.y, b.x + b.w, b.y + b.h)
  const u = b.w / 320
  const X = (v: number) => b.x + v * u,
    Y = (v: number) => b.y + v * u
  // Silkscreen frame and the pin-one mark.
  const f0 = Math.round(X(13)),
    f1 = Math.round(X(307))
  box(c, f0, Math.round(Y(13)), f1, Math.round(Y(13)) + 1, ink.edge)
  box(c, f0, Math.round(Y(307)) - 1, f1, Math.round(Y(307)), ink.edge)
  box(c, f0, Math.round(Y(13)), f0 + 1, Math.round(Y(307)), ink.edge)
  box(c, f1 - 1, Math.round(Y(13)), f1, Math.round(Y(307)), ink.edge)
  const mark = Math.max(3, Math.round(15 * u))
  for (let i = 0; i < mark; i++) box(c, X(22), Y(22) + i, X(22) + mark - i, Y(22) + i + 1, ink.goldLight)
  // Bond pads on a ring, wires in to the die, the die in a gold seal.
  const cx = X(160),
    cy = Y(134)
  const pad = Math.round(100 * u),
    seal = Math.round(84 * u)
  box(c, cx - pad, cy - pad, cx + pad, cy + pad, ink.deep)
  for (let side = 0; side < 4; side++)
    for (let a = -seal + 1; a < seal - 1; a += 2) {
      const color = (a + seal) % 8 < 2 ? ink.goldLight : ink.gold
      for (let k = seal; k < pad - 1; k++) {
        const [x, y] =
          side === 0 ? [cx + a, cy - k - 1] : side === 1 ? [cx + k, cy + a] : side === 2 ? [cx + a, cy + k] : [cx - k - 1, cy + a]
        dot(c, x, y, color)
      }
      const [x, y] =
        side === 0 ? [cx + a, cy - pad] : side === 1 ? [cx + pad - 1, cy + a] : side === 2 ? [cx + a, cy + pad - 1] : [cx - pad, cy + a]
      dot(c, x, y, ink.shine)
    }
  box(c, cx - seal, cy - seal, cx + seal, cy + seal, ink.goldLight)
  box(c, cx - seal + 1, cy - seal + 1, cx + seal, cy + seal, ink.goldDark)
  box(c, cx - seal + 1, cy - seal + 1, cx + seal - 1, cy + seal - 1, ink.teal)
  box(c, cx - seal + 1, cy - seal + 1, cx + seal - 1, cy - seal + 2, ink.purple)
  box(c, cx - seal + 1, cy - seal + 1, cx - seal + 2, cy + seal - 1, ink.purple)
  // Functional blocks. The first holds the register file, lit in draw().
  const rng = random(834)
  const blocks: [number, number, number, number, 'regs' | 'sram' | 'logic' | 'alu'][] = [
    [84, 58, 75, 37, 'regs'],
    [163, 58, 72, 37, 'sram'],
    [84, 100, 28, 66, 'logic'],
    [208, 100, 27, 66, 'logic'],
    [84, 172, 47, 36, 'sram'],
    [135, 172, 48, 36, 'alu'],
    [187, 172, 48, 36, 'logic'],
  ]
  for (const [x, y, w, h, kind] of blocks) {
    const x0 = Math.round(X(x)),
      y0 = Math.round(Y(y)),
      x1 = Math.round(X(x + w)),
      y1 = Math.round(Y(y + h))
    box(c, x0, y0, x1, y1, ink.tealDark)
    box(c, x0 + 1, y0 + 1, x1 - 1, y1 - 1, ink.well)
    for (let py = y0 + 2; py < y1 - 2; py++)
      for (let px = x0 + 2; px < x1 - 2; px++) {
        const i = px - x0,
          j = py - y0
        if (kind === 'sram') {
          if (i % 2 === 0 && j % 2 === 0) dot(c, px, py, (i + j) % 8 === 0 ? ink.tealLight : ink.tealMid)
        } else if (kind === 'alu') {
          if (i % 3 === 0) dot(c, px, py, j % 6 === 0 ? ink.goldLight : ink.tealMid)
        } else if (kind === 'logic') {
          if (j % 2 === 0 && rng() < 0.42) dot(c, px, py, rng() < 0.12 ? ink.gold : rng() < 0.5 ? ink.tealLight : ink.tealMid)
        }
      }
  }
  // The mark in its window.
  const w0 = Math.round(X(116)),
    w1 = Math.round(X(204)),
    h0 = Math.round(Y(100)),
    h1 = Math.round(Y(168))
  box(c, w0, h0, w1, h1, ink.tealDark)
  box(c, w0 + 1, h0 + 1, w1 - 1, h1 - 1, '#0a1d27')
  const logo = (points: Point[]) => {
    const pixels = raster(points.map(([x, y]) => [X(x), Y(y)]))
    c.fillStyle = ink.mint
    for (let i = 0; i < pixels.length; i += 2) c.fillRect(pixels[i], pixels[i + 1], 1, 1)
  }
  logo([[128, 149], [151, 118], [175, 149]])
  logo([[160, 130], [168, 120], [191, 149], [141, 149], [151, 136], [156, 142]])
  // Markings and a barcode.
  c.fillStyle = ink.silk
  const big = b.w >= 90
  print(c, 'BB-32E', Math.round(X(36)), Math.round(Y(275)) - (big ? 9 : 5), big)
  c.fillStyle = ink.silver
  // The serial, printed live, ends at X(300). Drop the revision if they'd touch.
  const room = Math.round(X(300)) - Math.round(X(37)) - measure('SN 00000000') - 4
  print(c, measure('RV32E · 01') <= room ? 'RV32E · 01' : 'RV32E', Math.round(X(37)), Math.round(Y(282)))
  // Bars one or two pixels wide, never touching: a gap after every bar.
  const bars = random(97)
  for (let x = Math.round(X(186)), end = Math.round(X(283)); x < end; ) {
    const bar = bars() < 0.35 ? 2 : 1
    if (x + bar > end) break
    box(c, x, Y(255), x + bar, Y(276), ink.silver)
    x += bar + (bars() < 0.3 ? 2 : 1)
  }
}

/** The BL64 stick: five chips on a green card, in 400 × 136 units. */
function dimm(c: C, b: Box) {
  const u = b.w / 400,
    v = b.h / 136
  const X = (n: number) => Math.round(b.x + n * u),
    Y = (n: number) => Math.round(b.y + n * v)
  box(c, X(-6), Y(116), X(406), Y(139), ink.void)
  drop(c, { ...b, h: Y(132) - b.y })
  plate(c, X(0), Y(0), X(400), Y(132), ink.pcb, ink.pcbEdge, ink.pcbDark)
  // Locating notches.
  for (const x of [X(0), X(400)]) disc(c, x, Y(62), Math.max(2, 7 * u), ink.board)
  box(c, X(165), Y(110), X(174), Y(134), ink.board)
  // Gold fingers, pitch 3, with their stubs.
  for (let x = X(8); x + 2 <= X(392); x += 3) {
    if (x + 2 > X(160) && x < X(180)) continue
    box(c, x, Y(114), x + 2, Y(131), ink.goldLight)
    box(c, x, Y(114), x + 2, Y(114) + 1, ink.goldBright)
    box(c, x, Y(131) - 1, x + 2, Y(131), ink.gold)
    box(c, x, Y(104), x + 1, Y(114), ink.pcbLight)
  }
  c.fillStyle = '#bbf0c7'
  const top = Math.max(Y(17) - 5, Y(0) + 2)
  print(c, 'BL64 / 64 KIB', X(20), top)
  print(c, 'A1', X(400) - 4 - 8, top)
  for (let i = 0; i < chips.length; i++) {
    for (let j = 0; j < 3; j++) box(c, X(250 + i * 19), Y(7) + j * 2, X(260 + i * 19), Y(7) + j * 2 + 1, ink.silver)
    const x = chipX(i)
    // Legs above and below the package.
    const legs = 10,
      l0 = X(x + 4),
      l1 = X(x + CHIP_W - 4)
    for (let j = 0; j < legs; j++) {
      const lx = Math.round(l0 + ((l1 - l0 - 1) * j) / (legs - 1))
      box(c, lx, Y(23), lx + 1, Y(101), ink.silver)
    }
    plate(c, X(x), Y(28), X(x + CHIP_W), Y(96))
    c.fillStyle = ink.silk
    // On a small stick the name takes the whole chip, cut short if it must.
    const left = X(x) + 2,
      right = X(x + CHIP_W) - 2
    let name: string = chips[i]
    while (name.length > 1 && measure(name) > right - left) name = name.slice(0, -1)
    const spare = right - 4 - X(x + 5) >= measure(name)
    print(c, name, spare ? X(x + 5) : left, Y(32))
    if (spare) dot(c, X(x + CHIP_W) - 3, Y(32), ink.light)
  }
}

/** A display module on its flex cable. Returns the screen, in art pixels. */
export function screenBox(b: Box, inset: number, label: number) {
  return { x: b.x + inset, y: b.y + inset, w: b.w - inset * 2, h: b.h - inset * 2 - label }
}
function monitor(c: C, b: Box, k: number) {
  // The flex: gold with dark ribs, clamped by a little plate.
  const f0 = Math.round(b.x + b.w * 0.34),
    f1 = Math.round(b.x + b.w * 0.66)
  const tail = Math.round(23 * k)
  box(c, f0, b.y + b.h, f1, b.y + b.h + tail, ink.gold)
  for (let x = f0 + 1; x < f1; x += 2) box(c, x, b.y + b.h, x + 1, b.y + b.h + tail, ink.goldDark)
  plate(c, b.x + b.w * 0.315, b.y + b.h + tail - 3, b.x + b.w * 0.685, b.y + b.h + tail + 1)
  drop(c, b)
  plate(c, b.x, b.y, b.x + b.w, b.y + b.h, ink.edge, ink.light, ink.graphite)
  well(c, b.x + 2, b.y + 2, b.x + b.w - 2, b.y + b.h - 2, '#02090e')
}

/** SND: a DIP with leads down both long sides and a meter window. */
function sound(c: C, b: Box, lead: number) {
  leads(c, b, 1, lead)
  leads(c, b, 3, lead)
  drop(c, b)
  plate(c, b.x, b.y, b.x + b.w, b.y + b.h)
  well(c, b.x + b.w * 0.1, b.y + b.h * 0.12, b.x + b.w * 0.9, b.y + b.h * 0.62)
}

/** XTAL and VREG share a package: leads top and bottom, a readout window. */
function timing(c: C, b: Box, lead: number) {
  leads(c, b, 0, lead)
  leads(c, b, 2, lead)
  drop(c, b)
  plate(c, b.x, b.y, b.x + b.w, b.y + b.h)
  well(c, b.x + b.w * 0.12, b.y + b.h * 0.14, b.x + b.w * 0.88, b.y + b.h * 0.53)
  dot(c, b.x + Math.max(2, Math.round(b.w * 0.08)), b.y + Math.round(b.h * 0.74), ink.light)
}

/** A stamped basket with screws in its corners round a cone and surround. */
function speaker(c: C, b: Box) {
  drop(c, b)
  plate(c, b.x, b.y, b.x + b.w, b.y + b.h, ink.edge, '#8a9894', ink.graphite)
  const screw = Math.max(1, Math.round(b.w * 0.05))
  for (const fx of [0.1, 0.9])
    for (const fy of [0.1, 0.9]) {
      const x = Math.round(b.x + b.w * fx - screw / 2),
        y = Math.round(b.y + b.h * fy - screw / 2)
      box(c, x, y, x + screw + 1, y + screw + 1, ink.goldLight)
      box(c, x, y + Math.floor((screw + 1) / 2), x + screw + 1, y + Math.floor((screw + 1) / 2) + 1, ink.goldDark)
    }
  const cx = b.x + b.w / 2,
    cy = b.y + b.h / 2,
    r = b.w * 0.46
  for (const [f, color] of [
    [1, ink.goldDark],
    [0.96, ink.goldLight],
    [0.91, ink.well],
    [0.84, ink.edge],
    [0.78, ink.deep],
    [0.7, ink.edge],
    [0.62, ink.graphite],
    [0.36, ink.edge],
    [0.3, ink.well],
  ] as const)
    disc(c, cx, cy, r * f, color)
}

/** The moving dust cap and the ring of the surround, over the cone. */
export function cap(c: Paint, b: Box, level: number) {
  const cx = b.x + b.w / 2,
    cy = b.y + b.h / 2
  const ring = (b.w * (24 + level * 7)) / 100
  c.globalAlpha = 0.32 + level * 0.68
  const R = Math.round(ring)
  for (let y = -R - 1; y <= R + 1; y++)
    for (let x = -R - 1; x <= R + 1; x++) {
      const d = Math.hypot(x + 0.5 - (cx % 1), y + 0.5 - (cy % 1))
      if (Math.abs(d - ring) < 0.5) dot(c, Math.floor(cx) + x, Math.floor(cy) + y, ink.goldBright)
    }
  c.globalAlpha = 1
  const r = (b.w * (14 + level * 4)) / 100
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      const dx = x + 0.5 - cx,
        dy = y + 0.5 - cy
      if (dx * dx + dy * dy > r * r) continue
      const light = (dx + dy) / r
      dot(c, x, y, light < -0.75 ? ink.shine : light < -0.1 ? ink.goldLight : light < 0.7 ? ink.gold : ink.goldDark)
    }
}

/** Draw part index i of the board, from its rectangle in art pixels. */
export function sprite(c: C, i: number, b: Box, k: number) {
  const lead = Math.max(3, Math.round(13 * k))
  if (i === 0) cpu(c, b, lead)
  else if (i === 1) dimm(c, b)
  else if (i === 2 || i === 3) monitor(c, b, k)
  else if (i === 4) sound(c, b, lead)
  else if (i === 5) speaker(c, b)
  else timing(c, b, Math.max(2, Math.round(lead * 0.72)))
}

/**
 * Background scatter on the art grid: little SOIC chips and columns of
 * chip resistors, turned in quarter turns.
 */
export function scatter(c: C, w: number, h: number, step: number, seed = 641) {
  const rng = random(seed)
  const count = Math.round((w * h * step * step) / 11300)
  for (let i = 0; i < count; i++) {
    const ox = Math.floor((rng() * w) / 8) * 8,
      oy = Math.floor((rng() * h) / 8) * 8
    const turn = Math.floor(rng() * 4)
    const at = (x: number, y: number, dx: number, dy: number, color: string) => {
      // A rectangle in the part's frame, turned about its origin.
      const corners = [
        [x, y],
        [x + dx, y + dy],
      ].map(([a, b]) => (turn === 0 ? [a, b] : turn === 1 ? [-b, a] : turn === 2 ? [-a, -b] : [b, -a]))
      const [[ax, ay], [bx, by]] = corners
      box(c, ox + Math.min(ax, bx), oy + Math.min(ay, by), ox + Math.max(ax, bx), oy + Math.max(ay, by), color)
    }
    if (rng() < 0.36) {
      for (let j = 0; j < 6; j++) at(1 + j * 2, 0, 1, 10, ink.pcbLight)
      at(0, 2, 12, 6, ink.shadow)
      at(1, 3, 1, 1, ink.pcb)
    } else {
      const n = 1 + Math.floor(rng() * 5)
      for (let j = 0; j < n; j++) {
        at(0, j * 3, 5, 2, ink.pcbLight)
        at(1, j * 3, 3, 2, ink.well)
      }
    }
  }
}
