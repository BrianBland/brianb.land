import { F, Machine, M, hex } from './machine.ts'
import { random } from './landscape.ts'
import { canvas, Display } from './display.ts'
import { chips, chipX, CHIP_W, GRID, TARGET, rows } from './memory.ts'

import { Timing } from './timing.ts'
import { Feedback } from './feedback.ts'
import { ports, Signals, wire, type Point, type Trace } from './signals.ts'
import * as px from './pixel.ts'
import { cap, scatter, sprite, type Box } from './sprites.ts'
export type Part = { x: number; y: number; w: number; h: number; name: string }

const mint = '#64ffbf',
  gold = '#ffcb79',
  blue = '#60defa'
const fonts = ' "IBM Plex Mono",monospace'

export class Board {
  /** The background's pixels, in inks, and the frame drawn over a copy. */
  base: Uint32Array = new Uint32Array(0)
  frame = new px.Pixels(1, 1)
  /** The touch targets in art pixels. */
  boxes: Box[] = []
  /**
   * What the camera sees, kept in memory so it never waits on the GPU: the
   * frame, the shading, and both screens. Screen A lives on the GPU, so the
   * camera gets a small snapshot of it, taken once a second.
   */
  film = canvas()
  snapshot = canvas()
  private snapped = -Infinity
  /** When screen A last redrew, in 15ths of a second. */
  private tick = -1
  /** What the overlay last showed: B's picture, and whether a tag was up. */
  private shown = -1
  private tagged = false
  private stale = true
  private vignette: CanvasGradient | null = null
  monitor = canvas()
  /** Screen A at its own coarse dot pitch, before it goes on the overlay. */
  coarse = canvas()
  display: Display
  feedback: Feedback
  get mirror() {
    return this.feedback.image
  }
  traces: Trace[] = []
  parts: Part[] = []
  targets: Part[] = []
  timing = new Timing()
  signals = new Signals()
  levels = new Uint8Array(9)
  waveform = new Uint8Array(512).fill(128)
  excursion = 0
  machine: Machine
  ctx: CanvasRenderingContext2D
  focus = -1
  frozen = false
  /** The LED a touch just flipped, lit for a moment: chip, row and column. */
  touched: { chip: number; row: number; col: number; until: number } | null = null
  /** CSS size of the board, the space every part and trace is laid out in. */
  w = 1
  h = 1
  /** Art pixels per CSS pixel. The canvas holds one pixel per art pixel. */
  dpr = 1
  /** CSS pixels per art pixel. */
  art = 1
  /** Laid out tall: the buffer modules and their previews stand on end. */
  portrait = false
  /**
   * The two previews are tiny real screens: sharp, at device resolution,
   * on a canvas laid over the board.
   */
  screens = canvas()
  /** Device pixels per CSS pixel of the screen itself. */
  screenDpr = 1
  constructor(machine: Machine, ctx: CanvasRenderingContext2D, display: Display) {
    this.display = display
    this.ctx = ctx
    this.machine = machine
    this.feedback = new Feedback(machine)
    this.screens.id = 'boardScreens'
    this.screens.setAttribute('aria-hidden', 'true')
    ctx.canvas.after(this.screens)
  }

  /** A part's rectangle in art pixels. */
  box(p: Part): Box {
    const k = this.dpr
    const x = Math.round((p.x - p.w / 2) * k),
      y = Math.round((p.y - p.h / 2) * k)
    return { x, y, w: Math.round((p.x + p.w / 2) * k) - x, h: Math.round((p.y + p.h / 2) * k) - y }
  }
  /** The image area of a display module, above its label strip, in art pixels. */
  screen(index: number) {
    const b = this.box(this.parts[index])
    const inset = Math.max(3, Math.round(Math.max(6, this.parts[index].w * 0.044) * this.dpr))
    return { x: b.x + inset, y: b.y + inset, w: b.w - inset * 2, h: b.h - inset * 2 - 7 }
  }
  /** Where a memory chip's LEDs land, in art pixels. */
  ledGrid(chip: number) {
    const b = this.box(this.parts[1])
    const X = (n: number) => b.x + (n * b.w) / 400,
      Y = (n: number) => b.y + (n * b.h) / 136
    const x = chipX(chip) + GRID.x
    return px.grid(X(x), Y(GRID.y), X(x + 7 * GRID.dx + GRID.w), Y(GRID.y + 7 * GRID.dy + GRID.h), 8, 8)
  }

  private pending?: () => void
  private timer?: number
  /**
   * Take a new size. Nobody sees the board until the glass gives way, so the
   * layout waits until the size settles, or until prepare() asks for it.
   */
  resize(...size: Parameters<Board['layout']>) {
    // The old picture mustn't show through while the panel redraws.
    this.ctx.canvas.width = this.screens.width = 0
    this.pending = () => this.layout(...size)
    window.clearTimeout(this.timer)
    this.timer = window.setTimeout(() => this.prepare(), 2000)
  }
  /** Lay the board out now, if a new size is still waiting. */
  prepare() {
    this.pending?.()
    this.pending = undefined
  }

  private layout(w: number, h: number, safeTop = 0, safeBottom = 0, deviceRatio = 1) {
    this.w = w
    this.h = h
    // Pixel art: a few CSS pixels per art pixel, rounded to whole device
    // pixels so every art pixel comes out the same size.
    // Coarser only when the CPU, and so everything else, is big enough to
    // hold its detail: not on a phone, either way up.
    const portrait = (this.portrait = w / h < 0.94)
    const unit = portrait ? Math.min(w * 0.66, h * 0.305, 294) : Math.min(w * 0.233, h * 0.45, 368)
    const chip = unit * (portrait ? 0.82 : 1.09)
    this.art = Math.max(1, Math.round((chip < 240 ? 2 : 3) * deviceRatio)) / deviceRatio
    const dpr = (this.dpr = 1 / this.art)
    const style = this.ctx.canvas.style
    style.width = Math.round(w * dpr) * this.art + 'px'
    style.height = Math.round(h * dpr) * this.art + 'px'
    style.imageRendering = 'pixelated'
    // Whole device pixels per art pixel on the overlay, too.
    this.screenDpr = Math.max(1, Math.round(this.art * window.devicePixelRatio)) / this.art
    this.release()
    this.screens.style.width = style.width
    this.screens.style.height = style.height
    const W = (this.ctx.canvas.width = Math.round(w * dpr)),
      H = (this.ctx.canvas.height = Math.round(h * dpr))
    // The background is drawn in memory, in art pixels, and never touches a canvas.
    const ctx = new px.Pixels(W, H)
    const rand = random(641)
    const part = (x: number, y: number, a: number, b: number, name: string) => ({
      x: w * x,
      y: h * y,
      w: unit * a,
      h: unit * b,
      name,
    })
    const separation = unit * (portrait ? 0.34 : 0.392)
    this.parts = portrait
      ? [
          part(0.432, 0.276, 0.82, 0.82, 'BB-32E'),
          part(0.5, 0.527, 1.24, 0.416, 'memory'),
          // The landscape modules turned on end, hanging from the same top edge.
          part(0.5 - separation / w, 0.745 + (0.1875 * unit) / h, 0.52, 0.8, 'Scene buffer'),
          part(0.5 + separation / w, 0.745 + (0.1875 * unit) / h, 0.52, 0.8, 'Board buffer'),
          part(0.838, 0.276, 0.203, 0.39, 'Sound'),
        ]
      : [
          part(0.3, 0.5, 1.09, 1.09, 'BB-32E'),
          part(0.701, 0.314, 1.37, 0.46, 'memory'),
          part(0.701 - separation / w, 0.646, 0.729, 0.475, 'Scene buffer'),
          part(0.701 + separation / w, 0.646, 0.729, 0.475, 'Board buffer'),
          part(0.3 - (unit * 0.825) / w, 0.5, 0.25, 0.46, 'Sound'),
        ]
    const audio = this.parts[4]
    const diameter = Math.max(42, unit * (portrait ? 0.24 : 0.33))
    const speaker = {
      x: audio.x,
      y: portrait ? audio.y - audio.h / 2 - diameter / 2 - unit * 0.145 : h * 0.205,
      w: diameter,
      h: diameter,
      name: 'Speaker',
    }
    if (portrait) {
      const clearance = Math.max(0, safeTop + 62 + diameter / 2 - speaker.y)
      audio.y += clearance
      speaker.y += clearance
    }
    const moduleWidth = Math.max(60, unit * (portrait ? 0.315 : 0.38))
    const moduleHeight = Math.min(moduleWidth * 0.56, h * (portrait ? 0.058 : 0.125))
    const [cpu, ram, screen, feedback] = this.parts
    const crystal = {
      x: portrait ? ram.x - ram.w * 0.35 : cpu.x - unit * 0.305,
      y: portrait ? (ram.y + ram.h / 2 + screen.y - screen.h / 2) / 2 : (cpu.y - cpu.h / 2) * 0.54,
      w: moduleWidth,
      h: moduleHeight,
      name: 'Oscillator',
    }
    const regulator = {
      ...crystal,
      x: portrait ? ram.x - ram.w * 0.04 : cpu.x + unit * 0.305,
      name: 'Regulator',
    }
    this.parts.push(speaker, crystal, regulator)
    this.traces = []
    ctx.fillStyle = '#04131a'
    ctx.fillRect(0, 0, W, H)
    // Single precision, like a canvas's own scale, so halves round the same way.
    const scale = Math.fround(dpr)
    const flat = ([x, y]: Point): Point => [scale * x, scale * y]
    /** Draws a run of copper and returns its pixels. */
    const line = (points: Point[], color: string, width = 1, at = flat) => {
      const pixels = px.raster(points.map(at))
      px.plot(ctx, pixels, color, px.brush(width * scale))
      return pixels
    }
    const via = (x: number, y: number, at = flat) => px.via(ctx, at([x, y]))
    for (let i = 0; i < (w * h) / 600; i++) {
      const x = Math.floor((rand() * w) / 12) * 12,
        y = Math.floor((rand() * h) / 12) * 12
      ctx.fillStyle = '#23433d'
      ctx.fillRect(Math.round(x * dpr), Math.round(y * dpr), 1, 1)
    }
    for (let i = 0; i < (w * h) / 11500; i++) {
      const x0 = Math.floor((rand() * w) / 12) * 12 * scale,
        y0 = Math.floor((rand() * h) / 12) * 12 * scale
      const turn = (Math.floor(rand() * 4) * Math.PI) / 2,
        cos = Math.cos(turn) * scale,
        sin = Math.sin(turn) * scale
      const turned = ([x, y]: Point): Point => [cos * x - sin * y + x0, sin * x + cos * y + y0]
      const a = 24 + Math.round(rand() * 9) * 12,
        b = 12 + Math.round(rand() * 5) * 12
      const color = rand() > 0.76 ? '#12413c' : '#0c2e2e'
      for (let j = 0; j < 2 + rand() * 5; j++) {
        const t = j * 6
        line(
          [
            [0, t],
            [a - t * 0.4, t],
            [a + b - t * 0.4, b + t],
            [a + b + 60 - t * 0.4, b + t],
          ],
          color,
          1.3,
          turned,
        )
        if (rand() > 0.48) via(0, t, turned)
      }
    }
    scatter(ctx, W, H, 1 / dpr)
    const memory = chips.map((_, i) => ({
      x: ram.x + ram.w * ((chipX(i) + CHIP_W / 2) / 400 - 0.5),
      y: ram.y + ram.h * ((TARGET.top + TARGET.h / 2) / 136 - 0.5),
      w: (ram.w * TARGET.w) / 400,
      h: (ram.h * TARGET.h) / 136,
      name: ['Scene', 'Palette', 'Text', 'RAM', 'RTC'][i],
    }))
    this.targets = [
      cpu,
      ...memory.slice(0, 4),
      screen,
      feedback,
      audio,
      speaker,
      crystal,
      regulator,
      // Added last so the other parts keep their numbers.
      memory[4],
    ]
    const s = unit * 0.033
    for (let i = -16; i <= 16; i++) {
      const off = i * unit * 0.024
      const bend = h * 0.04 + Math.abs(i) * 4
      const end: Point = portrait
        ? [cpu.x + off + Math.sign(i) * bend, cpu.y - unit * 0.61 - bend]
        : [cpu.x - unit * 0.65 - bend, cpu.y + off + Math.sign(i) * bend]
      const pts: Point[] = portrait
        ? [[cpu.x + off, cpu.y], [cpu.x + off, cpu.y - unit * 0.61], end]
        : [[cpu.x, cpu.y + off], [cpu.x - unit * 0.65, cpu.y + off], end]
      this.traces.push(wire(line(pts, '#246353', 1.6), 48 + i, pts))
      via(...end)
    }
    for (const [index, p] of [ram, screen].entries()) {
      for (let i = 0; i < 10; i++) {
        const t = (i - 4.5) * s
        const sign = index ? 1 : -1
        const a = cpu.y + sign * unit * 0.22 + t
        const b = p.y + t
        const elbow = (cpu.x + p.x) * 0.5 - sign * t * 0.46
        const lane = p.x + unit * 0.655 + t * 0.41
        let points: Point[]
        if (portrait) {
          points = index
            ? [
                [cpu.x + t, cpu.y],
                [cpu.x + t, cpu.y + 0.14 * unit],
                [lane, cpu.y + 0.14 * unit + (lane - cpu.x - t) * 0.35],
                [lane, b - 24],
                [lane - 24, b],
                [p.x, b],
              ]
            : [
                [cpu.x + t, cpu.y],
                [cpu.x + t, p.y],
              ]
        } else {
          const bend = Math.min(Math.abs(b - a), unit * 0.34)
          points = [
            [cpu.x, a],
            [elbow - bend / 2, a],
            [elbow + bend / 2, a + sign * bend],
            [elbow + bend / 2, b],
            [p.x, b],
          ]
        }
        line(points, '#011819', 5)
        this.traces.push(wire(line(points, index ? '#245467' : '#24705a', 2), i + index * 10, points))
        if (!portrait) {
          const base = p.x + 0.69 * unit
          const d = (i - 5) * 12
          const tail: Point[] = [
            [p.x, b],
            [base, b],
            [base + Math.abs(d), b + d],
            [w + 40, b + d],
          ]
          this.traces.push(wire(line(tail, '#205645', 1.6), 65 + i + index * 10, tail))
          via(base + Math.abs(d), b + d)
        }
      }
    }
    for (let i = 0; i < 6; i++) {
      const t = (i - 2.5) * s * 0.67
      const route: Point[] = [
        [audio.x, audio.y + t],
        [cpu.x, cpu.y + t],
      ]
      this.traces.push(wire(line(route, '#7f5631', 2), 20 + i, route))
      const link: Point[] = [
        [screen.x, screen.y + t],
        [feedback.x, feedback.y + t],
      ]
      this.traces.push(wire(line(link, '#245467', 2), 26 + i, link))
    }
    const supplyTrace = (id: number, points: Point[]) => {
      line(points, '#031015', 5)
      this.traces.push(wire(line(points, id < ports.power ? '#2b626b' : '#865635', 2), id, points))
    }
    if (portrait) {
      const left = ram.x - ram.w / 2 - 12
      const right = ram.x + ram.w / 2 + 12
      const under = ram.y + ram.h / 2 + 5
      const powerX = cpu.x + unit * 0.21
      supplyTrace(ports.clock, [
        [crystal.x, crystal.y],
        [left + 16, crystal.y],
        [left, crystal.y - 16],
        [left, cpu.y + 20],
        [left + 20, cpu.y],
        [cpu.x, cpu.y],
      ])
      supplyTrace(ports.clockSound, [
        [crystal.x + moduleWidth * 0.25, crystal.y],
        [crystal.x + moduleWidth * 0.25, under + 8],
        [crystal.x + moduleWidth * 0.25 + 8, under],
        [right - 10, under],
        [right, under - 10],
        [right, audio.y + 22],
        [right - 10, audio.y + 12],
        [audio.x, audio.y + 12],
      ])
      supplyTrace(ports.power, [
        [regulator.x, regulator.y],
        [powerX, regulator.y - (powerX - regulator.x)],
        [powerX, cpu.y],
      ])
      supplyTrace(ports.powerRam, [
        [regulator.x - moduleWidth * 0.25, regulator.y],
        [regulator.x - moduleWidth * 0.25, ram.y],
      ])
    } else {
      const elbow = audio.x + audio.w * 0.75 + 14
      const destination = ram.x - ram.w * 0.28
      supplyTrace(ports.clock, [
        [crystal.x, crystal.y],
        [crystal.x, cpu.y],
      ])
      supplyTrace(ports.clockSound, [
        [crystal.x, crystal.y],
        [elbow + 12, crystal.y],
        [elbow, crystal.y + 12],
        [elbow, audio.y - 30],
        [elbow - 12, audio.y - 18],
        [audio.x, audio.y - 18],
      ])
      supplyTrace(ports.power, [
        [regulator.x, regulator.y],
        [regulator.x, cpu.y],
      ])
      supplyTrace(ports.powerRam, [
        [regulator.x, regulator.y],
        [destination - 20, regulator.y],
        [destination, regulator.y + 20],
        [destination, ram.y],
      ])
    }
    // Two exposed runs from the sound chip to the speaker.
    for (let i = 0; i < 2; i++) {
      const dx = (i ? 1 : -1) * Math.min(14, audio.w * 0.27)
      const path: Point[] = [
        [audio.x + dx, audio.y],
        [speaker.x + dx, speaker.y],
      ]
      line(path, '#051112', 7)
      this.traces.push(wire(line(path, '#b78043', 3), ports.signal + i, path))
      for (const y of [audio.y - audio.h / 2 - 3, speaker.y + diameter / 2 + 3]) {
        const X = Math.round((audio.x + dx) * dpr),
          Y = Math.round(y * dpr)
        ctx.fillStyle = '#ffe6ac'
        ctx.fillRect(X - 1, Y - 1, 2, 2)
      }
    }
    // The digitizer ribbon enters from the edge nearest the processor.
    const edge = portrait ? safeTop : h - safeBottom
    const dir = portrait ? 1 : -1
    const spacing = Math.max(28, Math.min(46, unit * 0.15))
    const center = cpu.x - (portrait ? unit * 0.16 : 0)
    const padH = Math.min(35, Math.abs(cpu.y - edge) * 0.18)
    for (let i = 0; i < 3; i++) {
      const x = center + (i - 1) * spacing
      const path: Point[] = [
        [x, edge],
        [x, cpu.y],
      ]
      line(path, '#031015', 8)
      this.traces.push(wire(line(path, '#56a59b', 2.6), ports.x + i, path))
      // A gold test pad on the ribbon, its letter stamped in.
      const X = Math.round(x * dpr),
        Y = Math.round(edge * dpr),
        H = Math.round(padH * dpr)
      const y0 = dir > 0 ? Y : Y - H - 1
      ctx.fillStyle = '#1b292e'
      ctx.fillRect(X - 4, y0, 9, H + 1)
      ctx.fillStyle = '#c79a59'
      ctx.fillRect(X - 3, y0, 7, H)
      ctx.fillStyle = '#ffe6ac'
      ctx.fillRect(X - 2, y0, 5, H)
      ctx.fillStyle = '#1c1408'
      px.print(ctx, ['X', 'Y', 'P'][i], X - 1, Math.round(y0 + H / 2 - 2.5))
    }
    this.parts.forEach((p, i) => sprite(ctx, i, this.box(p), dpr))
    for (const index of [2, 3]) {
      const { x, y, w, h } = this.screen(index)
      ctx.fillStyle = '#c9d8cd'
      px.print(ctx, index === 2 ? 'A / $1000' : 'B / $DC00', x, y + h + 1)
      ctx.fillStyle = index === 2 ? mint : blue
      ctx.fillRect(x + w - 3, y + h + 3, 3, 1)
    }
    this.base = ctx.data
    this.frame = new px.Pixels(W, H)
    this.film.width = W
    this.film.height = H
    this.snapped = -Infinity
    this.boxes = this.targets.map((t) => this.box(t))
    this.vignette = null
    // Traces run under the parts: only the stretches on open board light up.
    const under = this.parts.map((p) => this.box(p))
    for (const t of this.traces) {
      t.open = new Uint8Array(t.pixels.length / 2)
      for (let k = 0; k < t.open.length; k++) {
        const x = t.pixels[2 * k],
          y = t.pixels[2 * k + 1]
        t.open[k] = +!under.some((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h)
      }
    }
    this.feedback.previous = -1
  }

  /**
   * The LED under a point given relative to a memory chip's touch target,
   * on the grid the LEDs were actually drawn on.
   */
  led(chip: number, u: number, v: number) {
    const t = this.targets[chip === 4 ? 11 : chip + 1],
      k = this.dpr
    const { ox, oy, px: pitchX, py: pitchY } = this.ledGrid(chip)
    const X = (t.x - t.w / 2 + u * t.w) * k,
      Y = (t.y - t.h / 2 + v * t.h) * k
    const clamp = (n: number) => Math.max(0, Math.min(7, Math.floor(n)))
    return { row: clamp((Y - oy) / pitchY), col: clamp((X - ox) / pitchX) }
  }

  /** Give back the overlay, a full screen of device pixels, until the next draw. */
  release() {
    this.screens.width = this.screens.height = 0
    this.stale = true
  }

  draw(now: number, still: boolean) {
    if (!this.screens.width) {
      const scale = Math.round(this.art * this.screenDpr)
      this.screens.width = this.frame.width * scale
      this.screens.height = this.frame.height * scale
    }
    const time = still ? 0 : this.timing.time
    const ctx = this.ctx,
      m = this.machine,
      r = m.ram,
      f = this.frame
    // The frame is drawn in memory, in inks, on a copy of the background.
    f.data.set(this.base)
    let peak = 0
    for (const sample of this.waveform) peak = Math.max(peak, Math.abs(sample - 128))
    this.excursion = Math.max(this.excursion * 0.76, Math.min(1, peak / 28))
    for (const { bit, pixels, open } of this.traces) {
      if (bit >= ports.clock) {
        const power = bit >= ports.power
        f.fillStyle = power ? gold : blue
        f.globalAlpha = power ? this.timing.voltage * 0.85 : 0.82
        px.dash(f, pixels, this.art, power ? 8 : 3, power ? 21 : 12.5, -time * 105, open)
        continue
      }
      if (bit >= ports.signal) {
        const audio = bit < ports.x
        const value = audio
          ? this.levels[bit === ports.signal ? 3 : 5]
          : r[[M.pointerX, M.pointerY, M.pressure][bit - ports.x]]
        f.fillStyle = audio ? gold : mint
        f.globalAlpha = 0.32 + value / 380
        px.dash(f, pixels, this.art, 4 + value / 30, 16 + value / 30, still ? 0 : -time * (40 + value * 0.5), open)
        continue
      }
      const bus = bit < 10 ? m.lastRead : r[M.scan]
      const active = bus & (1 << (bit % 8))
      if (bit >= 32) continue
      f.globalAlpha = active ? 0.92 : 0.4
      f.fillStyle = bit < 10 ? mint : bit >= 20 && bit < 26 ? gold : blue
      const on = active ? 15 : 5,
        period = on + 56 + ((bit * 7) % 51),
        offset = -(this.signals.stall ? 0 : time) * (80 + (bit % 4) * 23) + bit * 319
      px.dash(f, pixels, this.art, on, period, offset, open)
    }
    f.globalAlpha = 1
    this.signals.routes(f, this.traces, still, this.art)
    this.pixelParts(now, still, time)
    const focus = this.targets[this.focus]
    if (focus) {
      f.fillStyle = mint
      px.frame(f, this.box(focus))
    }
    this.signals.highlight(f, this.boxes)
    ctx.putImageData(f.image, 0, 0)
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    // Then, on the canvas, what isn't pixel art: shading, which would band
    // if it were snapped, and the previews in their own colours.
    this.shade(ctx, this.w, this.h)
    this.previews(still, time, now)
    this.feedback.draw(ctx, r, now, this.frozen, !!r[M.view], still, this.film)
    const a = m.analog
    if (a[F.modX] || a[F.modY] || a[F.modP]) this.inputProbe(r, a)
    this.signals.draw(ctx, still)
    // The tag prints at screen A's dot pitch: half an art pixel.
    const scale = this.art * this.screenDpr,
      unit = Math.max(2, Math.round(scale / 2))
    const { width, height } = this.screens
    const o = this.screens.getContext('2d')!
    this.signals.tag(o, Math.floor(width / unit), Math.floor(height / unit), (scale * this.dpr) / unit, unit)
  }

  private shade(ctx: CanvasRenderingContext2D, w: number, h: number) {
    if (!this.vignette) {
      this.vignette = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.17, w * 0.5, h * 0.5, Math.max(w, h) * 0.64)
      this.vignette.addColorStop(0, '#01101400')
      this.vignette.addColorStop(1, '#000609d4')
    }
    ctx.fillStyle = this.vignette
    ctx.fillRect(0, 0, w, h)
  }

  /** The moving parts of the board, into the frame in art pixels. */
  private pixelParts(now: number, still: boolean, time: number) {
    const ctx = this.frame,
      m = this.machine,
      r = m.ram
    ctx.save()
    // The register file, lit in the CPU's first block.
    const cpu = this.box(this.parts[0])
    const u = cpu.w / 320
    // Cells as big as the block allows; on a small chip, a pixel each and no gap.
    const x0 = cpu.x + 87 * u,
      y0 = cpu.y + 61 * u,
      x1 = cpu.x + 156 * u,
      y1 = cpu.y + 91.4 * u
    const cw = Math.max(1, Math.min(4, Math.floor((x1 - x0) / 16))),
      ch = Math.max(1, Math.min(4, Math.floor((y1 - y0) / 8)))
    const ox = Math.round((x0 + x1 - cw * 16) / 2),
      oy = Math.round((y0 + y1 - ch * 8) / 2)
    for (let i = 0; i < 16; i++)
      for (let j = 0; j < 8; j++) {
        ctx.fillStyle = (m.regs[i] >> j) & 1 ? mint : '#164b49'
        ctx.fillRect(ox + i * cw, oy + j * ch, cw > 1 ? cw - 1 : 1, ch > 1 ? ch - 1 : 1)
      }
    ctx.fillStyle = '#8a9894'
    // The serial number ends at the silkscreen frame, whatever the size.
    const serial = 'SN ' + hex(m.cycles >>> 0, 8)
    px.print(ctx, serial, Math.round(cpu.x + 300 * u) - px.measure(serial), Math.round(cpu.y + 282 * u))
    ctx.fillStyle = m.fault || this.signals.stall ? '#ff695d' : mint
    ctx.fillRect(Math.round(cpu.x + 283 * u), Math.round(cpu.y + 26 * u), Math.max(2, Math.round(10 * u)), Math.max(1, Math.round(4 * u)))
    if (this.signals.stall) {
      const x0 = Math.round(cpu.x + 110 * u),
        y0 = Math.round(cpu.y + 104 * u),
        x1 = Math.round(cpu.x + 210 * u),
        y1 = Math.round(cpu.y + 164 * u)
      ctx.fillStyle = '#ff695d'
      ctx.fillRect(x0 - 1, y0 - 1, x1 - x0 + 2, y1 - y0 + 2)
      ctx.fillStyle = '#2c1014'
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0)
      ctx.fillStyle = '#ff9a72'
      const big = x1 - x0 >= 30
      const cx = (x0 + x1) / 2
      px.print(ctx, 'HOLD', Math.round(cx - px.measure('HOLD', big) / 2), y0 + 3, big)
      const pc = '$' + hex(m.pc, 4)
      px.print(ctx, pc, Math.round(cx - px.measure(pc) / 2), y1 - 8)
    }
    // RAM: five chips of 8 × 8 LEDs.
    const lit = this.touched && this.touched.until > now ? this.touched : null
    for (let chip = 0; chip < chips.length; chip++) {
      const bytes = rows(chip)
      const g = this.ledGrid(chip)
      for (let row = 0; row < 8; row++) {
        const value = r[bytes[row]]
        const active = bytes[row] === m.lastWrite
        for (let col = 0; col < 8; col++) {
          const touched = lit && lit.chip === chip && lit.row === row && lit.col === col
          ctx.fillStyle = touched ? mint : active ? gold : value & (128 >> col) ? '#a9793e' : '#393429'
          ctx.fillRect(g.ox + col * g.px, g.oy + row * g.py, g.px - 1, g.py - 1)
        }
      }
    }
    // SND: its name and a nine-band meter.
    const snd = this.box(this.parts[4])
    ctx.fillStyle = r[M.sound] ? gold : '#696c60'
    const big = snd.w >= 26
    px.print(ctx, 'SND', Math.round(snd.x + (snd.w - px.measure('SND', big)) / 2), Math.round(snd.y + snd.h * 0.82) - (big ? 9 : 5), big)
    const mx0 = Math.round(snd.x + snd.w * 0.1) + 2,
      mx1 = Math.round(snd.x + snd.w * 0.9) - 2,
      my0 = Math.round(snd.y + snd.h * 0.12) + 2,
      my1 = Math.round(snd.y + snd.h * 0.62) - 2
    const meter = px.grid(mx0, my0, mx1, my1, 9, 1)
    for (let i = 0; i < 9; i++) {
      const v = Math.max(1, Math.round((0.05 + (this.levels[i] / 255) * 0.92) * (my1 - my0)))
      ctx.fillRect(meter.ox + i * meter.px, Math.round((my0 + my1 - v) / 2), meter.px - 1, v)
    }
    // Speaker: the cap moves with what reached it.
    cap(ctx, this.box(this.parts[5]), still ? 0 : this.excursion)
    // XTAL and VREG readouts.
    for (const index of [6, 7]) {
      const b = this.box(this.parts[index])
      const power = index === 7,
        low = power && this.timing.voltage < 0.55
      const ink = power ? gold : '#60defa'
      ctx.fillStyle = low ? '#ff695d' : ink
      const label = power ? 'VREG' : 'XTAL'
      px.print(ctx, label, Math.round(b.x + (b.w - px.measure(label)) / 2), Math.round(b.y + b.h * 0.864) - 5)
      const x0 = Math.round(b.x + b.w * 0.12) + 2,
        x1 = Math.round(b.x + b.w * 0.88) - 2,
        y0 = Math.round(b.y + b.h * 0.14) + 2,
        y1 = Math.round(b.y + b.h * 0.53) - 2
      if (power) {
        const bars = px.grid(x0, y0, x1, y1, 10, 1)
        const on = Math.round(this.timing.voltage * 10)
        for (let i = 0; i < 10; i++) {
          ctx.fillStyle = i < on ? (low ? '#ff695d' : ink) : '#37332a'
          ctx.fillRect(bars.ox + i * bars.px, y0, bars.px - 1, y1 - y0)
        }
      } else {
        // A square wave, one pixel wide, its edges straight up and down.
        const width = x1 - x0,
          period = Math.max(4, Math.round(width / Math.max(1, Math.min(6, 3.3 * this.timing.speed))))
        const half = Math.max(2, Math.round(period / 2))
        const shift = Math.floor(((time * 1.35) % 1) * period)
        ctx.fillStyle = ink
        let previous = -1
        for (let x = 0; x < width; x++) {
          const high = Math.floor((x + shift) / half) % 2 === 0
          const y = high ? y0 : y1 - 1
          if (previous >= 0 && previous !== y) ctx.fillRect(x0 + x, Math.min(y0, y1 - 1), 1, y1 - y0)
          else ctx.fillRect(x0 + x, y, 1, 1)
          previous = y
        }
      }
    }
    ctx.restore()
  }

  /**
   * The two display modules. A sharp copy, at the screen's own resolution,
   * goes on the overlay, like a real screen set into the art, but only when
   * something on it moved. When the camera is about to look, a small copy
   * goes into the board itself, so it feeds buffer B.
   */
  private previews(still: boolean, time: number, now: number) {
    const o = this.screens.getContext('2d')!
    const board = this.ctx.canvas.style
    if (this.screens.style.transform !== board.transform) this.screens.style.transform = board.transform
    if (this.screens.style.filter !== board.filter) this.screens.style.filter = board.filter
    // The scene is the dearest thing on the board to draw, and a screen
    // this small reads as well at 15 frames a second.
    const [mw, mh] = this.portrait ? [260, 480] : [480, 260]
    const tick = Math.floor(performance.now() / 66.7)
    const fresh = this.monitor.width !== mw || tick !== this.tick || still
    if (fresh) {
      if (this.monitor.width !== mw || this.monitor.height !== mh) {
        this.monitor.width = mw
        this.monitor.height = mh
      }
      this.tick = tick
      this.display.preview(this.monitor.getContext('2d')!, mw, mh, still)
    }
    const camera = this.feedback.due(now)
    if (camera && now - this.snapped >= 1) {
      this.snapped = now
      this.snapshot.width = mw >> 2
      this.snapshot.height = mh >> 2
      const s = this.snapshot.getContext('2d', { willReadFrequently: true })!
      s.imageSmoothingQuality = 'high'
      s.drawImage(this.monitor, 0, 0, mw >> 2, mh >> 2)
    }
    const film = camera ? this.film.getContext('2d', { willReadFrequently: true })! : null
    if (film) {
      film.putImageData(this.frame.image, 0, 0)
      film.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
      this.shade(film, this.w, this.h)
      film.setTransform(1, 0, 0, 1, 0, 0)
    }
    const tag = this.signals.clock < this.signals.captionUntil
    const moving = !still && (this.signals.lights[5] > 0 || this.feedback.strength > 0)
    const dirty = fresh || this.stale || moving || tag || this.tagged || this.feedback.previous !== this.shown
    this.shown = this.feedback.previous
    this.tagged = tag
    this.stale = false
    if (dirty) {
      o.setTransform(1, 0, 0, 1, 0, 0)
      o.clearRect(0, 0, o.canvas.width, o.canvas.height)
    }
    const scale = this.art * this.screenDpr
    for (const index of [2, 3]) {
      const { x, y, w, h } = this.screen(index)
      const turned = index === 3 && this.portrait
      const glitch = index === 2 ? this.signals.lights[5] : this.feedback.strength
      const paint = (
        c: CanvasRenderingContext2D,
        X: number,
        Y: number,
        W: number,
        H: number,
        smooth: boolean,
        image: HTMLCanvasElement = index === 2 ? this.monitor : this.mirror,
      ) => {
        c.save()
        c.beginPath()
        c.rect(X, Y, W, H)
        c.clip()
        c.translate(X + W / 2, Y + H / 2)
        let iw = W,
          ih = H
        if (turned) {
          c.rotate(Math.PI / 2)
          ;[iw, ih] = [ih, iw]
        }
        c.translate(-iw / 2, -ih / 2)
        c.imageSmoothingEnabled = smooth
        c.imageSmoothingQuality = 'high'
        c.drawImage(image, 0, 0, iw, ih)
        if (glitch > 0 && !still)
          for (let j = 0; j < 6; j++) {
            const t = (time * 3.2 + j * 0.17) % 0.87
            c.globalAlpha = glitch
            c.drawImage(image, 0, t * image.height, image.width, image.height * 0.09,
              Math.sin(j * 47 + time * 66) * iw * 0.093 * glitch, t * ih, iw, ih * 0.09)
          }
        c.restore()
      }
      if (film) paint(film, x, y, w, h, true, index === 2 ? this.snapshot : this.mirror)
      if (dirty) {
        // A sharp screen. A gets a dot pitch of about half an art pixel, so
        // it reads as a little LCD; B is already coarse. Scanlines follow
        // the dot rows.
        let rows = 3
        if (index === 2) {
          const pitch = (rows = Math.max(2, Math.round(scale / 2)))
          const cw = Math.ceil((w * scale) / pitch),
            ch = Math.ceil((h * scale) / pitch)
          if (this.coarse.width !== cw || this.coarse.height !== ch) {
            this.coarse.width = cw
            this.coarse.height = ch
          }
          const c = this.coarse.getContext('2d')!
          c.clearRect(0, 0, cw, ch)
          paint(c, 0, 0, cw, ch, true)
          o.save()
          o.beginPath()
          o.rect(x * scale, y * scale, w * scale, h * scale)
          o.clip()
          o.imageSmoothingEnabled = false
          o.drawImage(this.coarse, x * scale, y * scale, cw * pitch, ch * pitch)
          o.restore()
          if (rows < 3) rows = 4
        } else paint(o, x * scale, y * scale, w * scale, h * scale, false)
        o.fillStyle = '#01081733'
        for (let row = y * scale + rows - 1; row < (y + h) * scale; row += rows) o.fillRect(x * scale, row, w * scale, 1)
      }
    }
  }

  private inputProbe(r: Uint8Array, a: Uint8Array) {
    const ctx = this.ctx,
      { w, h } = this
    const x = (r[M.pointerX] / 255) * w,
      y = (r[M.pointerY] / 255) * h
    const pressure = r[M.pressure] / 255
    ctx.save()
    ctx.globalAlpha = Math.max(a[F.modX], a[F.modY], a[F.modP]) / 255
    ctx.strokeStyle = ctx.fillStyle = '#a8ffda'
    ctx.setLineDash([4, 5])
    ctx.beginPath()
    if (a[F.modX]) {
      ctx.moveTo(x, 0)
      ctx.lineTo(x, h)
    }
    if (a[F.modY]) {
      ctx.moveTo(0, y)
      ctx.lineTo(w, y)
    }
    ctx.stroke()
    ctx.setLineDash([])
    ctx.beginPath()
    ctx.arc(x, y, 11 + pressure * 54, 0, Math.PI * 2)
    ctx.stroke()
    ctx.font = '600 12px' + fonts
    ctx.shadowBlur = 5
    ctx.shadowColor = '#000'
    ctx.fillText(
      'X ' + hex(r[M.pointerX]) + '  Y ' + hex(r[M.pointerY]) + '  P ' + hex(r[M.pressure]),
      Math.max(8, Math.min(w - 132, x - 60)),
      y < h / 2 ? y + 84 : y - 78,
    )
    ctx.restore()
  }
}
