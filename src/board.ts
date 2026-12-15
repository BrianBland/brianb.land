import { F, Machine, M, hex } from './machine.ts'
import { random } from './landscape.ts'
import { component, diaphragm, timingFace } from './components.ts'
import { canvas, Display } from './display.ts'
import { chips, chipX, CHIP_W, GRID, TARGET, rows, led } from './memory.ts'

import { Timing } from './timing.ts'
import { Feedback } from './feedback.ts'
import { ports, Signals, wire, type Point, type Trace } from './signals.ts'
import * as px from './pixel.ts'
import { cap, scatter, screenBox, sprite, type Box } from './sprites.ts'
export type Part = { x: number; y: number; w: number; h: number; name: string }

const mint = '#64ffbf',
  gold = '#ffcb79',
  blue = '#60defa'
const fonts = ' "IBM Plex Mono",monospace'

export class Board {
  background = canvas()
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
  /** Device pixels per CSS pixel, so traces and labels stay sharp. */
  dpr = 1
  /** CSS pixels per art pixel when the board is pixel art, else 0. */
  art = 0
  /** Laid out tall: the buffer modules and their previews stand on end. */
  portrait = false
  /**
   * On the pixel-art board, the two previews are tiny real screens: sharp,
   * at device resolution, on a canvas laid over the board.
   */
  screens: HTMLCanvasElement | null = null
  /** Device pixels per CSS pixel of the screen itself. */
  screenDpr = 1
  constructor(machine: Machine, ctx: CanvasRenderingContext2D, display: Display) {
    this.display = display
    this.monitor.width = 480
    this.monitor.height = 260
    this.ctx = ctx
    this.machine = machine
    this.feedback = new Feedback(machine)
    if (px.pixel.on && ctx.canvas.isConnected) {
      this.screens = canvas()
      this.screens.id = 'boardScreens'
      this.screens.setAttribute('aria-hidden', 'true')
      ctx.canvas.after(this.screens)
    }
  }

  /** A part's rectangle in art pixels. */
  box(p: Part): Box {
    const k = this.dpr
    const x = Math.round((p.x - p.w / 2) * k),
      y = Math.round((p.y - p.h / 2) * k)
    return { x, y, w: Math.round((p.x + p.w / 2) * k) - x, h: Math.round((p.y + p.h / 2) * k) - y }
  }
  /** The image area of a display module, and its label strip, in art pixels. */
  screen(index: number) {
    const b = this.box(this.parts[index])
    const inset = Math.max(3, Math.round(Math.max(6, this.parts[index].w * 0.044) * this.dpr))
    return { ...screenBox(b, inset, 7), b }
  }
  /** Where a memory chip's LEDs land, in art pixels. */
  ledGrid(chip: number) {
    const b = this.box(this.parts[1])
    const X = (n: number) => b.x + (n * b.w) / 400,
      Y = (n: number) => b.y + (n * b.h) / 136
    const x = chipX(chip) + GRID.x
    return px.grid(X(x), Y(GRID.y), X(x + 7 * GRID.dx + GRID.w), Y(GRID.y + 7 * GRID.dy + GRID.h), 8, 8)
  }

  layout(w: number, h: number, safeTop = 0, safeBottom = 0, dpr = 1) {
    this.w = w
    this.h = h
    // Pixel art: a few CSS pixels per art pixel, rounded to whole device
    // pixels so every art pixel comes out the same size.
    this.art = px.pixel.on ? Math.max(1, Math.round((w < 700 ? 2 : 3) * dpr)) / dpr : 0
    if (this.art) dpr = 1 / this.art
    this.dpr = dpr
    const style = this.ctx.canvas.style
    style.width = this.art ? Math.round(w * dpr) * this.art + 'px' : ''
    style.height = this.art ? Math.round(h * dpr) * this.art + 'px' : ''
    style.imageRendering = this.art ? 'pixelated' : ''
    if (this.screens) {
      // Whole device pixels per art pixel on the overlay, too.
      const real = (this.screenDpr = Math.max(1, Math.round(this.art * window.devicePixelRatio)) / this.art)
      this.screens.width = Math.round(w * dpr) * Math.round(this.art * real)
      this.screens.height = Math.round(h * dpr) * Math.round(this.art * real)
      this.screens.style.width = style.width
      this.screens.style.height = style.height
    }
    this.ctx.canvas.width = this.background.width = Math.round(w * dpr)
    this.ctx.canvas.height = this.background.height = Math.round(h * dpr)
    const ctx = this.background.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const rand = random(641)
    const portrait = (this.portrait = w / h < 0.94)
    const unit = portrait ? Math.min(w * 0.66, h * 0.305, 294) : Math.min(w * 0.233, h * 0.45, 368)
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
    ctx.fillRect(0, 0, w, h)
    const line = (points: Point[], color: string, width = 1) => {
      const path = new Path2D()
      for (const [x, y] of points) path.lineTo(x, y)
      if (this.art) {
        px.plot(ctx, px.rasterIn(ctx, points), color, px.brush(ctx, width))
        return path
      }
      ctx.strokeStyle = color
      ctx.lineWidth = width
      ctx.stroke(path)
      return path
    }
    const via = (x: number, y: number, r: number) => {
      if (this.art) return px.via(ctx, x, y)
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fillStyle = '#001315'
      ctx.fill()
      ctx.strokeStyle = '#49786d'
      ctx.lineWidth = 1.3
      ctx.stroke()
    }
    for (let i = 0; i < (w * h) / 600; i++) {
      const x = Math.floor((rand() * w) / 12) * 12,
        y = Math.floor((rand() * h) / 12) * 12
      ctx.fillStyle = '#23433d'
      if (this.art) ctx.fillRect(Math.round(x * dpr) / dpr, Math.round(y * dpr) / dpr, 1 / dpr, 1 / dpr)
      else ctx.fillRect(x, y, 1, 1)
    }
    for (let i = 0; i < (w * h) / 11500; i++) {
      ctx.save()
      ctx.translate(Math.floor((rand() * w) / 12) * 12, Math.floor((rand() * h) / 12) * 12)
      ctx.rotate((Math.floor(rand() * 4) * Math.PI) / 2)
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
        )
        if (rand() > 0.48) via(0, t, 1.6)
      }
      ctx.restore()
    }
    if (this.art) {
      ctx.save()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      scatter(ctx, Math.round(w * dpr), Math.round(h * dpr), 1 / dpr)
      ctx.restore()
    }
    for (let i = 0; i < (this.art ? 0 : (w * h) / 11300); i++) {
      ctx.save()
      ctx.translate(Math.floor((rand() * w) / 24) * 24, Math.floor((rand() * h) / 24) * 24)
      ctx.rotate((Math.floor(rand() * 4) * Math.PI) / 2)
      if (rand() < 0.36) {
        ctx.fillStyle = '#0b2728'
        ctx.fillRect(-4, -4, 42, 36)
        for (let j = 0; j < 6; j++) {
          ctx.fillStyle = '#476b5d'
          ctx.fillRect(3 + j * 5, 0, 2, 27)
        }
        ctx.fillStyle = '#051618'
        ctx.fillRect(0, 4, 34, 19)
        ctx.fillStyle = '#255249'
        ctx.fillRect(3, 7, 3, 3)
      } else {
        for (let j = 0; j < 1 + rand() * 5; j++) {
          ctx.fillStyle = '#476355'
          ctx.fillRect(0, 9 * j, 15, 5)
          ctx.fillStyle = '#011112'
          ctx.fillRect(3, 9 * j - 1, 9, 7)
          ctx.fillStyle = '#203d37'
          ctx.fillRect(4, 9 * j, 7, 1)
        }
      }
      ctx.restore()
    }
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
      via(...end, 2)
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
          via(base + Math.abs(d), b + d, 2)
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
      const path = line(points, id < ports.power ? '#2b626b' : '#865635', 2)
      this.traces.push(wire(path, id, points))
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
        ctx.fillStyle = '#eec584'
        if (this.art) {
          const X = Math.round((audio.x + dx) * dpr),
            Y = Math.round(y * dpr)
          ctx.save()
          ctx.setTransform(1, 0, 0, 1, 0, 0)
          ctx.fillStyle = '#ffe6ac'
          ctx.fillRect(X - 1, Y - 1, 2, 2)
          ctx.restore()
        } else ctx.fillRect(audio.x + dx - 3, y - 3, 6, 6)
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
      if (this.art) {
        // A gold test pad on the ribbon, its letter stamped in.
        const X = Math.round(x * dpr),
          Y = Math.round(edge * dpr),
          H = Math.round(padH * dpr)
        ctx.save()
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        const y0 = dir > 0 ? Y : Y - H - 1
        ctx.fillStyle = '#1b292e'
        ctx.fillRect(X - 4, y0, 9, H + 1)
        ctx.fillStyle = '#c79a59'
        ctx.fillRect(X - 3, y0, 7, H)
        ctx.fillStyle = '#ffe6ac'
        ctx.fillRect(X - 2, y0, 5, H)
        ctx.fillStyle = '#1c1408'
        px.print(ctx, ['X', 'Y', 'P'][i], X - 1, Math.round(y0 + H / 2 - 2.5))
        ctx.restore()
        continue
      }
      ctx.save()
      ctx.translate(x, edge)
      ctx.fillStyle = '#203736'
      ctx.fillRect(-10, 0, 20, dir * (padH + 5))
      ctx.fillStyle = '#c79a59'
      ctx.fillRect(-8, 0, 16, dir * padH)
      ctx.fillStyle = '#efcd85'
      ctx.fillRect(-6, 0, 12, dir * padH)
      ctx.font = '600 11px' + fonts
      ctx.textAlign = 'center'
      ctx.fillStyle = '#20170e'
      if (this.art) px.text(ctx, ['X', 'Y', 'P'][i], 0, dir * padH * 0.52 + 4)
      else ctx.fillText(['X', 'Y', 'P'][i], 0, dir * padH * 0.52 + 4)
      ctx.restore()
    }
    if (!this.art) this.shade(ctx, w, h)
    if (this.art) {
      ctx.save()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      this.parts.forEach((p, i) => sprite(ctx, i, this.box(p), dpr))
      ctx.restore()
    } else this.parts.forEach((p, i) => component(ctx, p, i))
    if (this.art) {
      px.snap(ctx)
      for (const t of this.traces) t.pixels = px.raster(t.points.map(([x, y]) => [x * dpr, y * dpr]))
    }
    this.feedback.previous = -1
  }

  /**
   * The LED under a point given relative to a memory chip's touch target.
   * On the pixel-art board, the grid the LEDs were actually drawn on.
   */
  led(chip: number, u: number, v: number) {
    if (!this.art) return led(chip, u, v)
    const t = this.targets[chip === 4 ? 11 : chip + 1],
      k = this.dpr
    const { ox, oy, px: pitchX, py: pitchY } = this.ledGrid(chip)
    const X = (t.x - t.w / 2 + u * t.w) * k,
      Y = (t.y - t.h / 2 + v * t.h) * k
    const clamp = (n: number) => Math.max(0, Math.min(7, Math.floor(n)))
    return { row: clamp((Y - oy) / pitchY), col: clamp((X - ox) / pitchX) }
  }

  draw(now: number, still: boolean) {
    const time = still ? 0 : this.timing.time
    const ctx = this.ctx,
      m = this.machine,
      r = m.ram
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.drawImage(this.background, 0, 0)
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    let peak = 0
    for (const sample of this.waveform) peak = Math.max(peak, Math.abs(sample - 128))
    this.excursion = Math.max(this.excursion * 0.76, Math.min(1, peak / 28))
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, this.w, this.h)
    for (const p of this.parts) ctx.rect(p.x - p.w / 2, p.y - p.h / 2, p.w, p.h)
    ctx.clip('evenodd')
    for (const { path, bit, pixels } of this.traces) {
      if (bit >= ports.clock) {
        const power = bit >= ports.power
        ctx.strokeStyle = power ? gold : blue
        ctx.lineWidth = 2
        ctx.globalAlpha = power ? this.timing.voltage * 0.85 : 0.82
        if (this.art && pixels) {
          ctx.fillStyle = ctx.strokeStyle
          px.dash(ctx, pixels, this.art, power ? 8 : 3, power ? 21 : 12.5, -time * 105)
          continue
        }
        ctx.setLineDash(power ? [8, 13] : [3, 4, 3, 15])
        ctx.lineDashOffset = -time * 105
        ctx.stroke(path)
        continue
      }
      if (bit >= ports.signal) {
        const audio = bit < ports.x
        const value = audio
          ? this.levels[bit === ports.signal ? 3 : 5]
          : r[[M.pointerX, M.pointerY, M.pressure][bit - ports.x]]
        ctx.strokeStyle = audio ? gold : mint
        ctx.globalAlpha = 0.32 + value / 380
        ctx.lineWidth = 2.8
        if (this.art && pixels) {
          ctx.fillStyle = ctx.strokeStyle
          px.dash(ctx, pixels, this.art, 4 + value / 30, 16 + value / 30, still ? 0 : -time * (40 + value * 0.5))
          continue
        }
        ctx.setLineDash([4 + value / 30, 12])
        ctx.lineDashOffset = still ? 0 : -time * (40 + value * 0.5)
        ctx.stroke(path)
        continue
      }
      const bus = bit < 10 ? m.lastRead : r[M.scan]
      const active = bus & (1 << (bit % 8))
      if (bit >= 32) continue
      ctx.lineWidth = active ? 2.4 : 1.2
      ctx.globalAlpha = active ? 0.92 : 0.4
      ctx.strokeStyle = bit < 10 ? mint : bit >= 20 && bit < 26 ? gold : blue
      const on = active ? 15 : 5,
        period = on + 56 + ((bit * 7) % 51),
        offset = -(this.signals.stall ? 0 : time) * (80 + (bit % 4) * 23) + bit * 319
      if (this.art && pixels) {
        ctx.fillStyle = ctx.strokeStyle
        px.dash(ctx, pixels, this.art, on, period, offset)
        continue
      }
      ctx.setLineDash([on, period - on])
      ctx.lineDashOffset = offset
      ctx.stroke(path)
    }
    this.signals.routes(ctx, this.traces, still, this.art)
    ctx.restore()
    const parts = (late: boolean) => this.parts.forEach((p, index) => {
      if (this.art && !late) return
      if (late && index !== 2 && index !== 3) return
      const { w, h } = p
      ctx.save()
      ctx.translate(p.x - w / 2, p.y - h / 2)
      if (index === 0) {
        ctx.scale(w / 320, w / 320)
        if (this.art) px.leds(ctx, 87, 61, 16 * 4.4 - 1.4, 8 * 4 - 1.6, 16, 8, (i, j) => ((m.regs[i] >> j) & 1 ? mint : '#164b49'))
        else
          for (let i = 0; i < 16; i++)
            for (let j = 0; j < 8; j++) {
              ctx.fillStyle = (m.regs[i] >> j) & 1 ? mint : '#164b49'
              ctx.fillRect(87 + i * 4.4, 61 + j * 4, 3, 2.4)
            }
        ctx.font = '500 10px' + fonts
        ctx.fillStyle = '#8fa09f'
        if (this.art) px.text(ctx, 'SN ' + hex(m.cycles >>> 0, 8), 187, 291)
        else ctx.fillText('SN ' + hex(m.cycles >>> 0, 8), 187, 291)
        if (this.signals.stall) {
          ctx.fillStyle = '#2c1014'
          ctx.fillRect(110, 104, 100, 60)
          ctx.fillStyle = '#ff9a72'
          ctx.font = '600 20px' + fonts
          ctx.textAlign = 'center'
          ;(this.art ? px.text : (c: CanvasRenderingContext2D, s: string, x: number, y: number) => c.fillText(s, x, y))(ctx, 'HOLD', 160, 131)
          ctx.font = '500 13px' + fonts
          ;(this.art ? px.text : (c: CanvasRenderingContext2D, s: string, x: number, y: number) => c.fillText(s, x, y))(ctx, '$' + hex(m.pc, 4), 160, 151)
        }
        ctx.fillStyle = m.fault || this.signals.stall ? '#ff695d' : mint
        ctx.shadowBlur = 9
        ctx.shadowColor = ctx.fillStyle
        ctx.fillRect(283, 26, 10, 4)
      } else if (index === 1) {
        ctx.scale(w / 400, h / 136)
        const lit = this.touched && this.touched.until > now ? this.touched : null
        for (let chip = 0; chip < chips.length; chip++) {
          const bytes = rows(chip)
          if (this.art) {
            const color = (col: number, row: number) => {
              const touched = lit && lit.chip === chip && lit.row === row && lit.col === col
              const value = r[bytes[row]]
              return touched ? mint : bytes[row] === m.lastWrite ? gold : value & (128 >> col) ? '#a9793e' : '#393429'
            }
            const x = chipX(chip) + GRID.x
            px.leds(ctx, x, GRID.y, 7 * GRID.dx + GRID.w, 7 * GRID.dy + GRID.h, 8, 8, color)
            continue
          }
          for (let row = 0; row < 8; row++) {
            const value = r[bytes[row]]
            const active = bytes[row] === m.lastWrite
            for (let col = 0; col < 8; col++) {
              const touched = lit && lit.chip === chip && lit.row === row && lit.col === col
              ctx.fillStyle = touched ? mint : active ? gold : value & (128 >> col) ? '#a9793e' : '#393429'
              ctx.fillRect(chipX(chip) + GRID.x + col * GRID.dx, GRID.y + row * GRID.dy, GRID.w, GRID.h)
            }
          }
        }
      } else if (index >= 6) {
        timingFace(ctx, w, h, index === 7, this.timing.voltage, this.timing.speed, time)
      } else if (index === 5) {
        diaphragm(ctx, w, still ? 0 : this.excursion)
      } else if (index === 4) {
        ctx.fillStyle = r[M.sound] ? gold : '#696c60'
        ctx.font = '600 ' + Math.max(9, w * 0.225) + 'px' + fonts
        ctx.textAlign = 'center'
        if (this.art) px.text(ctx, 'SND', w / 2, h * 0.82)
        else ctx.fillText('SND', w / 2, h * 0.82)
        for (let i = 0; i < 9; i++) {
          const v = 0.025 + (this.levels[i] / 255) * 0.46
          ctx.fillRect(w * (0.16 + i * 0.078), h * (0.38 - v / 2), w * 0.043, h * v)
        }
      } else if (!this.art || late) {
        const image = index === 2 ? this.monitor : this.mirror
        if (index === 2) {
          const [mw, mh] = this.portrait ? [260, 480] : [480, 260]
          if (this.monitor.width !== mw) {
            this.monitor.width = mw
            this.monitor.height = mh
          }
          this.display.preview(this.monitor.getContext('2d')!, mw, mh, still)
        }
        const inset = Math.max(6, w * 0.044)
        // The camera scans a tall board sideways into its 128 × 72 buffer.
        const turned = index === 3 && this.portrait
        let iw = w - inset * 2,
          ih = h - inset * 2 - 12
        ctx.save()
        ctx.translate(inset + iw / 2, inset + ih / 2)
        if (turned) {
          ctx.rotate(Math.PI / 2)
          ;[iw, ih] = [ih, iw]
        }
        ctx.translate(-iw / 2, -ih / 2)
        ctx.imageSmoothingEnabled = false
        ctx.drawImage(image, 0, 0, iw, ih)
        const glitch = index === 2 ? this.signals.lights[5] : this.feedback.strength
        if (glitch > 0 && !still) {
          ctx.beginPath()
          ctx.rect(0, 0, iw, ih)
          ctx.clip()
          for (let j = 0; j < 6; j++) {
            const y = (time * 3.2 + j * 0.17) % 0.87
            ctx.globalAlpha = glitch
            ctx.drawImage(
              image,
              0,
              y * image.height,
              image.width,
              image.height * 0.09,
              Math.sin(j * 47 + time * 66) * iw * 0.093 * glitch,
              y * ih,
              iw,
              ih * 0.09,
            )
          }
        }
        ctx.restore()
        ctx.font = '500 ' + Math.max(9, Math.min(11, w * 0.065)) + 'px' + fonts
        ctx.fillStyle = '#c9d8cd'
        if (this.art) {
          px.text(ctx, index === 2 ? 'A / $1000' : 'B / $DC00', inset + 2, h - 4)
          ctx.fillStyle = index === 2 ? mint : blue
          ctx.fillRect(w - inset - 11, h - 11, 8, 3)
        } else {
          ctx.fillStyle = '#01081744'
          for (let y = inset; y < h - inset - 12; y += 3) ctx.fillRect(inset, y, w - inset * 2, 1)
          ctx.fillStyle = '#c9d8cd'
          ctx.fillText(index === 2 ? 'A  /  $1000' : 'B  /  $DC00', inset + 2, h - 6)
          ctx.fillStyle = index === 2 ? mint : blue
          ctx.shadowColor = ctx.fillStyle
          ctx.shadowBlur = 6
          ctx.fillRect(w - inset - 11, h - 11, 8, 3)
        }
      }
      ctx.restore()
    })
    if (this.art) this.pixelParts(now, still, time)
    else parts(false)
    const focus = this.targets[this.focus]
    if (focus) {
      ctx.save()
      ctx.strokeStyle = ctx.shadowColor = ctx.fillStyle = mint
      if (this.art) px.frame(ctx, focus.x - focus.w / 2, focus.y - focus.h / 2, focus.w, focus.h)
      else {
        ctx.shadowBlur = 10
        ctx.lineWidth = 1.5
        ctx.strokeRect(focus.x - focus.w / 2, focus.y - focus.h / 2, focus.w, focus.h)
      }
      ctx.restore()
    }
    this.signals.highlight(ctx, this.targets)
    // Pixel art: snap everything drawn so far to the inks, then lay the
    // previews over it in their own colours, before the camera looks.
    if (this.art) {
      px.snap(ctx)
      // Shading after the snap stays smooth; snapped, it bands into contours.
      this.shade(ctx, this.w, this.h)
      this.previews(still, time)
    }
    this.feedback.draw(ctx, r, now, this.frozen, !!r[M.view], still)
    const a = m.analog
    if (a[F.modX] || a[F.modY] || a[F.modP]) this.inputProbe(r, a)
    this.signals.draw(ctx, still)
    const o = this.screens?.getContext('2d')
    if (this.art && o && this.screens) {
      // The tag prints at screen A's dot pitch: half an art pixel.
      const scale = this.art * this.screenDpr,
        unit = Math.max(2, Math.round(scale / 2))
      const { width, height } = this.screens
      this.signals.tag(o, Math.floor(width / unit), Math.floor(height / unit), (scale * this.dpr) / unit, unit)
    }
  }

  private shade(ctx: CanvasRenderingContext2D, w: number, h: number) {
    const shade = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.17, w * 0.5, h * 0.5, Math.max(w, h) * 0.64)
    shade.addColorStop(0, '#01101400')
    shade.addColorStop(1, '#000609d4')
    ctx.fillStyle = shade
    ctx.fillRect(0, 0, w, h)
  }

  /** The moving parts of the pixel-art board, in art pixels. */
  private pixelParts(now: number, still: boolean, time: number) {
    const ctx = this.ctx,
      m = this.machine,
      r = m.ram
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    // The register file, lit in the CPU's first block.
    const cpu = this.box(this.parts[0])
    const u = cpu.w / 320
    const regs = px.grid(cpu.x + 87 * u, cpu.y + 61 * u, cpu.x + 156 * u, cpu.y + 91.4 * u, 16, 8)
    for (let i = 0; i < 16; i++)
      for (let j = 0; j < 8; j++) {
        ctx.fillStyle = (m.regs[i] >> j) & 1 ? mint : '#164b49'
        ctx.fillRect(regs.ox + i * regs.px, regs.oy + j * regs.py, regs.px - 1, regs.py - 1)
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
   * The two display modules. A small copy goes into the board itself, for
   * the camera that feeds buffer B; a sharp one, at the screen's own
   * resolution, goes on the overlay, like a real screen set into the art.
   */
  private previews(still: boolean, time: number) {
    const ctx = this.ctx
    const o = this.screens?.getContext('2d') ?? null
    if (o && this.screens) {
      o.setTransform(1, 0, 0, 1, 0, 0)
      o.clearRect(0, 0, this.screens.width, this.screens.height)
      const board = this.ctx.canvas.style
      if (this.screens.style.transform !== board.transform) this.screens.style.transform = board.transform
      if (this.screens.style.filter !== board.filter) this.screens.style.filter = board.filter
    }
    const scale = this.art * this.screenDpr
    for (const index of [2, 3]) {
      const { x, y, w, h } = this.screen(index)
      const image = index === 2 ? this.monitor : this.mirror
      if (index === 2) {
        const [mw, mh] = this.portrait ? [260, 480] : [480, 260]
        if (this.monitor.width !== mw) {
          this.monitor.width = mw
          this.monitor.height = mh
        }
        this.display.preview(this.monitor.getContext('2d')!, mw, mh, still)
      }
      const turned = index === 3 && this.portrait
      const glitch = index === 2 ? this.signals.lights[5] : this.feedback.strength
      const paint = (c: CanvasRenderingContext2D, X: number, Y: number, W: number, H: number, smooth: boolean) => {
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
      ctx.save()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      paint(ctx, x, y, w, h, true)
      ctx.fillStyle = '#c9d8cd'
      px.print(ctx, index === 2 ? 'A / $1000' : 'B / $DC00', x, y + h + 1)
      ctx.fillStyle = index === 2 ? mint : blue
      ctx.fillRect(x + w - 3, y + h + 3, 3, 1)
      ctx.restore()
      if (o) {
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
