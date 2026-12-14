import type { Part } from './board.ts'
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
export type Trace = { path: Path2D; bit: number; points: Point[]; length: number }

export function wire(path: Path2D, bit: number, points: Point[]): Trace {
  let length = 0
  for (let i = 1; i < points.length; i++)
    length += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
  return { path, bit, points, length }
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
  }
  routes(ctx: CanvasRenderingContext2D, traces: Trace[], still: boolean) {
    ctx.save()
    ctx.lineCap = 'round'
    ctx.shadowColor = hot
    ctx.shadowBlur = 8
    ctx.setLineDash([])
    ctx.lineWidth = 3
    ctx.globalAlpha = 0.9
    ctx.strokeStyle = hot
    if (this.short >= 0) {
      const lane = traces.find((t) => t.bit === this.short)
      if (lane) ctx.stroke(lane.path)
    }
    for (const p of this.pulses) {
      const age = (this.clock - p.start) * 2
      if (age < 0) continue
      const trace = traces.find((t) => t.bit === p.bit)
      if (!trace) continue
      ctx.setLineDash([])
      ctx.lineWidth = 3
      ctx.strokeStyle = hot
      ctx.globalAlpha = (1 - age) * 0.83
      ctx.stroke(trace.path)
      if (still) continue
      ctx.globalAlpha = Math.sin(age * Math.PI)
      const head = (p.reverse ? 1 - age : age) * trace.length
      ctx.strokeStyle = '#fff5cb'
      ctx.lineWidth = 4
      ctx.setLineDash([26, trace.length + 30])
      ctx.lineDashOffset = 13 - head
      ctx.stroke(trace.path)
    }
    ctx.restore()
  }
  highlight(ctx: CanvasRenderingContext2D, parts: Part[]) {
    for (const [index, p] of parts.entries()) {
      const v = this.lights[index]
      if (!v) continue
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.shadowColor = hot
      ctx.shadowBlur = 12
      ctx.strokeStyle = hot
      ctx.lineWidth = 2
      ctx.fillStyle = hot
      ctx.globalAlpha = v * 0.12
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h)
      ctx.globalAlpha = v
      ctx.strokeRect(-p.w / 2, -p.h / 2, p.w, p.h)
      ctx.restore()
    }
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
    if (this.clock < this.captionUntil) {
      ctx.save()
      ctx.globalAlpha = Math.min(1, (this.captionUntil - this.clock) * 3)
      ctx.font = '500 ' + Math.min(13, w / 30) + 'px "IBM Plex Mono",monospace'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.shadowColor = '#020a10'
      ctx.shadowBlur = 6
      ctx.fillStyle = hot
      ctx.fillText(this.caption, w / 2, h * 0.895, w * 0.88)
      ctx.restore()
    }
  }
}
