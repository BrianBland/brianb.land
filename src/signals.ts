import { dash, frame, measure, plot, print, type Paint } from './pixel.ts'
// Exposed contacts follow the fault order from F.drop through F.modP.
export const ports = {
  signal: 85,
  return: 86,
  x: 87,
  y: 88,
  pressure: 89,
  clock: 90,
  clockSound: 91,
  power: 92,
  powerRam: 93,
} as const
export type Point = [number, number]
/**
 * A conductor: its route in CSS pixels and its rasterized art pixels, and
 * which of those pixels are open board rather than under a part.
 */
export type Trace = { pixels: Int16Array; bit: number; points: Point[]; length: number; open?: Uint8Array }
type Box = { x: number; y: number; w: number; h: number }

export function wire(pixels: Int16Array, bit: number, points: Point[]): Trace {
  let length = 0
  for (let i = 1; i < points.length; i++)
    length += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
  return { pixels, bit, points, length }
}

// Resolve the nearest conductor, even when a finger covers several traces.
export function nearest(traces: Trace[], x: number, y: number, radius: number) {
  let hit = -1,
    minimum = radius ** 2
  for (const { points, bit } of traces) {
    for (let i = 1; i < points.length; i++) {
      const [a, b] = points[i - 1],
        dx = points[i][0] - a,
        dy = points[i][1] - b
      const t = Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy || 1)))
      // The wide exposed pads sit on top of the finer CPU traces.
      const distance2 = (x - a - t * dx) ** 2 + (y - b - t * dy) ** 2
      const d =
        bit >= ports.signal && bit <= ports.pressure && distance2 < Math.min(100, radius ** 2)
          ? distance2 - 100
          : distance2
      if (d < minimum) {
        minimum = d
        hit = bit
      }
    }
  }
  return hit
}

type Pulse = { bit: number; start: number; reverse: boolean }
const hot = '#ffbd69'
export class Signals {
  pulses: Pulse[] = []
  lights = new Float32Array(12)
  clock = 0
  caption = ''
  captionUntil = 0
  captionX = 0
  captionY = 0
  heat = 0
  x = 0
  y = 0
  progress = 0
  stall = 0
  short = -1
  shortUntil = 0
  advance(dt: number) {
    this.clock += dt
    this.heat = Math.max(0, this.heat - dt * 2.2)
    this.stall = Math.max(0, this.stall - dt)
    for (let i = 0; i < this.lights.length; i++) this.lights[i] = Math.max(0, this.lights[i] - dt * 1.6)
    if (this.clock >= this.shortUntil) this.short = -1
    if (this.pulses.length) this.pulses = this.pulses.filter((p) => this.clock - p.start < 0.5)
  }
  light(part: number) {
    this.lights[part] = 1
  }
  pulse(bit: number, reverse = false, delay = 0) {
    this.pulses.push({ bit, reverse, start: this.clock + delay })
  }
  report(text: string) {
    this.caption = text
    this.captionUntil = this.clock + 2.1
    this.captionX = this.x
    this.captionY = this.y
  }
  /**
   * Shorts and pulses, on the board's pixels. A glow is a wider, fainter
   * brush under the line. step: CSS pixels per art pixel.
   */
  routes(c: Paint, traces: Trace[], still: boolean, step: number) {
    c.save()
    const glow = (pixels: Int16Array, alpha: number, open?: Uint8Array) => {
      c.globalAlpha = alpha * 0.3
      plot(c, pixels, hot, 3, open)
      c.globalAlpha = alpha
      plot(c, pixels, hot, 1, open)
    }
    const lane = this.short >= 0 && traces.find((t) => t.bit === this.short)
    if (lane) glow(lane.pixels, 0.9, lane.open)
    for (const p of this.pulses) {
      const age = (this.clock - p.start) * 2
      if (age < 0) continue
      const trace = traces.find((t) => t.bit === p.bit)
      if (!trace) continue
      glow(trace.pixels, (1 - age) * 0.83, trace.open)
      if (still) continue
      c.globalAlpha = Math.sin(age * Math.PI)
      const head = (p.reverse ? 1 - age : age) * trace.length
      c.fillStyle = '#fff5cb'
      dash(c, trace.pixels, step, 26, trace.length + 30, 13 - head, trace.open)
    }
    c.restore()
  }
  /** Parts a touch just reached, lit in heat: boxes in device pixels. */
  highlight(c: Paint, boxes: Box[]) {
    c.save()
    c.fillStyle = hot
    for (const [index, b] of boxes.entries()) {
      const v = this.lights[index]
      if (!v) continue
      c.globalAlpha = v * 0.12
      c.fillRect(b.x, b.y, b.w, b.h)
      c.globalAlpha = v * 0.3
      frame(c, { x: b.x - 2, y: b.y - 2, w: b.w + 4, h: b.h + 4 })
      c.globalAlpha = v
      frame(c, { x: b.x - 1, y: b.y - 1, w: b.w + 2, h: b.h + 2 })
      frame(c, b)
    }
    c.restore()
  }
  draw(ctx: CanvasRenderingContext2D, still: boolean) {
    // The board draws in CSS pixels on a canvas at device resolution.
    const dpr = ctx.getTransform().a || 1
    const w = ctx.canvas.width / dpr,
      h = ctx.canvas.height / dpr
    if (this.heat || this.progress) {
      const t = this.progress
      const radius = Math.min(w * 0.29, h * 0.22, 140)
      const size = 21 + radius * t
      ctx.save()
      ctx.translate(this.x, this.y)
      if (t > 0) {
        ctx.save()
        ctx.beginPath()
        ctx.arc(0, 0, size, 0, Math.PI * 2)
        ctx.clip()
        ctx.imageSmoothingEnabled = false
        const crop = size / (still ? 1 : 1 + 2.65 * t * t)
        ctx.drawImage(
          ctx.canvas,
          (this.x - crop) * dpr,
          (this.y - crop) * dpr,
          crop * 2 * dpr,
          crop * 2 * dpr,
          -size,
          -size,
          size * 2,
          size * 2,
        )
        ctx.restore()
      }
      ctx.globalAlpha = Math.max(this.heat, t)
      ctx.strokeStyle = '#86ffdc'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.arc(0, 0, size, 0, 2 * Math.PI)
      ctx.stroke()
      if (t > 0) {
        ctx.lineWidth = 3
        ctx.strokeStyle = hot
        ctx.beginPath()
        ctx.arc(0, 0, size + 4, -Math.PI / 2, t * Math.PI * 2 - Math.PI / 2)
        ctx.stroke()
      }
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 34)
      g.addColorStop(0, '#fff2bb')
      g.addColorStop(0.21, '#ff672b91')
      g.addColorStop(1, '#ff552200')
      ctx.globalAlpha = this.heat * (1 - t)
      ctx.globalCompositeOperation = 'lighter'
      ctx.fillStyle = g
      ctx.fillRect(-34, -34, 68, 68)
      ctx.restore()
    }
  }
  /**
   * The readout: a tag just above the finger, drawn on the screens' overlay
   * so nothing covers it. W × H: the overlay in font pixels; toArt: font
   * pixels per CSS pixel; unit: device pixels per font pixel.
   */
  tag(o: CanvasRenderingContext2D, W: number, H: number, toArt: number, unit: number) {
    if (this.clock >= this.captionUntil || !this.caption) return
    const s = this.caption
    const big = measure(s, true) + 12 <= W
    const bw = measure(s, big) + 6,
      bh = (big ? 9 : 5) + 6
    const x = Math.round(Math.max(2, Math.min(W - bw - 2, this.captionX * toArt - bw / 2)))
    const lift = Math.round(30 * toArt)
    let y = Math.round(this.captionY * toArt) - lift - bh
    if (y < 2) y = Math.min(H - bh - 2, Math.round(this.captionY * toArt) + lift)
    o.save()
    o.setTransform(1, 0, 0, 1, 0, 0)
    o.globalAlpha = Math.min(1, (this.captionUntil - this.clock) * 3)
    o.fillStyle = '#060e15'
    o.fillRect(x * unit, y * unit, bw * unit, bh * unit)
    o.fillStyle = hot
    o.fillRect(x * unit, y * unit, bw * unit, unit)
    o.fillRect(x * unit, (y + bh - 1) * unit, bw * unit, unit)
    o.fillRect(x * unit, y * unit, unit, bh * unit)
    o.fillRect((x + bw - 1) * unit, y * unit, unit, bh * unit)
    print(o, s, (x + 3) * unit, (y + 3) * unit, big, unit)
    o.restore()
  }
}
