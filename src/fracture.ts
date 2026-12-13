import { Machine, M } from './machine.ts'
import { Blackout } from './blackout.ts'
import { bend } from './lens.ts'
import { canvas } from './display.ts'
import { Panel, sample } from './panel.ts'

const clamp = (n: number) => Math.max(0, Math.min(1, n))
const rgb = ['#ff2752', '#36ff94', '#4597ff']
type Surface = CanvasRenderingContext2D
export class Glass {
  source = canvas()
  blackout = new Blackout()
  velocity = 0
  panel = new Panel()
  x = 0
  y = 0
  strength = 0
  target = 0
  stress = 0
  down = false
  mode = 0
  impulseUntil = 0
  lastMove = -100
  wave = 0
  originX = 0.5
  originY = 0.5
  machine: Machine
  constructor(machine: Machine) {
    this.machine = machine
  }
  get scarred() {
    return this.panel.lastRepair > this.machine.frames
  }
  get radius() {
    const { width, height } = this.source
    return Math.min(83, Math.max(46, Math.min(width, height) * 0.1025))
  }
  resize(w: number, h: number) {
    this.x *= w / this.source.width
    this.y *= h / this.source.height
    this.source.width = w
    this.source.height = h
    this.panel.resize(w, h)
  }
  stamp(force: number) {
    this.machine.scar(this.x / this.source.width, this.y / this.source.height, 255)
    this.panel.damage(this.x, this.y, this.radius * force * 0.76, this.machine.frames)
  }
  point(e: PointerEvent, press: boolean, time: number) {
    if (this.mode) return
    const rect = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect()
    const x = clamp((e.clientX - rect.left) / rect.width),
      y = clamp((e.clientY - rect.top) / rect.height)
    const dx = x * this.source.width - this.x,
      dy = y * this.source.height - this.y
    const moved = Math.hypot(dx, dy)
    const r = this.machine.ram
    r[M.pointerX] = x * 255
    r[M.pointerY] = y * 255
    if (press) {
      this.down = true
      this.impulseUntil = time + 0.145
      this.stress += e.pointerType === 'mouse' ? 25 : 22
    } else if (this.down) {
      this.stress += Math.min(6, moved * 0.055)
      // Fill gaps between pointer samples during a fast drag.
      const steps = Math.ceil(moved / Math.max(16, this.radius * 0.32))
      for (let i = 1; i < steps; i++)
        this.panel.damage(
          this.x + (dx * i) / steps,
          this.y + (dy * i) / steps,
          this.radius * this.strength * 0.76,
          this.machine.frames,
        )
    }
    this.x = x * this.source.width
    this.y = y * this.source.height
    this.target = this.down ? (e.pointerType === 'mouse' ? 1 : 0.7 + 0.27 * (e.pressure || 0.5)) : 0.41
    this.lastMove = time
  }
  release() {
    this.down = false
    this.target = 0
  }
  collapse(keyboard = false) {
    this.originX = keyboard ? 0.5 : this.x / this.source.width
    this.originY = keyboard ? 0.5 : this.y / this.source.height
    this.blackout.reset()
    this.mode = this.machine.ram[M.mode] = 1
    this.release()
    this.wave = 0
  }
  restore() {
    const r = this.machine.ram
    this.release()
    this.wave = 1
    this.mode = r[M.mode] = 3
    r[M.stress] = 0
    r.fill(0, M.faults, M.video)
    this.panel.clear()
    this.stress = 0
  }
  update(dt: number, time: number, still: boolean) {
    const r = this.machine.ram
    r[M.mode] = this.mode
    if (!this.down && time - this.lastMove > 0.65) this.target = 0
    const force = time < this.impulseUntil ? Math.max(0.85, this.target) : this.target
    // A damped spring lets short taps bottom out even after release.
    const steps = Math.max(1, Math.ceil(dt * 120))
    for (let i = 0; i < steps; i++) {
      this.velocity += (((force - this.strength) * 880 - 44 * this.velocity) * dt) / steps
      this.strength = clamp(this.strength + (this.velocity * dt) / steps)
    }
    if (this.mode !== 2) r[M.pressure] = this.strength * 255
    if (this.mode === 0) {
      if (this.down) this.stress += dt * this.strength * 46
      if (this.strength > 0.53 && (this.down || time < this.impulseUntil)) this.stamp(this.strength)
      r[M.stress] = Math.min(255, r[M.stress] + Math.floor(this.stress))
      this.stress %= 1
      if (r[M.stress] === 255) this.collapse()
    }
    if (this.mode === 1) {
      this.wave = clamp(this.wave + dt / (still ? 0.3 : this.panel.duration))
      if (this.wave === 1) {
        this.blackout.reset()
        r[M.pressure] = 0
        this.mode = r[M.mode] = 2
      }
    } else if (this.mode === 3) {
      this.wave = clamp(this.wave - dt / (still ? 0.3 : 1.65))
      if (!this.wave) {
        this.mode = r[M.mode] = 0
        this.strength = 0
      }
    }
    r[M.sweep] = this.wave * 255
  }
  // A failing emitter briefly latches the wrong signal as its charge returns.
  emitter(ctx: Surface, x: number, y: number, c: number, remaining: number, key: number, tick: number) {
    if (remaining <= 0) return
    const pitch = this.panel.pitch
    const noise = sample(key + tick * 29)
    const layout = this.machine.ram[M.layout],
      stripe = layout & 1,
      channel = layout & 2 ? 2 - c : c
    const w = pitch * (stripe ? 1 / 3 : 0.46),
      h = pitch * (stripe ? 0.94 : 0.45)
    const u = x + (stripe ? channel / 3 : channel === 0 ? 0.02 : channel === 1 ? 0.52 : 0.28) * pitch
    const v = y + (!stripe && channel === 2 ? 0.53 : 0.04) * pitch
    if (remaining > 49 || noise < 0.24) {
      ctx.clearRect(u, v, w, h)
      if (remaining <= 49 || sample(key + 191) < 0.73) return
      ctx.globalAlpha = 0.34 + noise * 0.5
    } else {
      if (noise > 0.54 + remaining * 0.009) return
      ctx.globalAlpha = 0.22 + noise * 0.68
    }
    ctx.fillStyle = remaining < 8 ? '#b8ffe0' : rgb[(c + (noise > 0.81 ? 1 : 0)) % 3]
    ctx.fillRect(Math.round(u), Math.round(v), Math.ceil(w) - 1, Math.ceil(h))
    ctx.globalAlpha = 1
  }
  draw(ctx: Surface, time: number, still: boolean) {
    ctx.imageSmoothingEnabled = false
    const { width: w, height: h } = this.source
    if (this.mode === 1) {
      this.blackout.draw(ctx, this.originX, this.originY, this.wave, still)
      return
    }
    ctx.drawImage(this.source, 0, 0)
    if (!this.wave && this.strength < 0.006 && !this.scarred) return
    const { pitch: size, cols, rows, deadlines } = this.panel
    const tick = still ? 0 : Math.floor(time * 14)
    const force = this.strength
    const radius = this.radius
    if (force > 0.006 && !this.wave)
      bend(
        ctx,
        this.source,
        this.x,
        this.y,
        radius * (1.12 + 0.62 * force),
        force,
        size,
        this.machine.ram[M.layout],
      )
    const load = this.machine.ram[M.stress] / 255
    if (!this.wave && force > 0.5 && load > 0.42) {
      const r = radius * force * (0.44 + load * 0.55)
      const stain = ctx.createRadialGradient(this.x, this.y, r * 0.21, this.x, this.y, r)
      stain.addColorStop(0, '#020509')
      stain.addColorStop(0.57, '#090617f0')
      stain.addColorStop(0.75, '#39164b9c')
      stain.addColorStop(0.82, '#ffa18488')
      stain.addColorStop(0.9, '#50e2cf70')
      stain.addColorStop(1, 'transparent')
      ctx.globalAlpha = (load - 0.42) / 0.58
      ctx.fillStyle = stain
      ctx.fillRect(this.x - r, this.y - r, r * 2, r * 2)
      ctx.globalAlpha = 1
    }
    const frames = this.machine.frames
    const reach = Math.hypot(
      Math.max(this.originX, 1 - this.originX) * w,
      Math.max(this.originY, 1 - this.originY) * h,
    )
    for (let j = 0; j < rows; j++) {
      const y = j * size,
        dy = y + size / 2 - this.y
      for (let i = 0; i < cols; i++) {
        const x = i * size,
          dx = x + size / 2 - this.x
        const key = (j * cols + i) * 3
        if (this.wave) {
          // The undamaged perimeter grows back toward the puncture.
          const dist = Math.hypot(x - this.originX * w, y - this.originY * h) / reach
          const lag = (this.wave * 1.42 - dist) * 320
          if (lag > 125) ctx.clearRect(x, y, size, size)
          else if (lag > 0)
            for (let c = 0; c < 3; c++)
              this.emitter(ctx, x, y, c, lag - 70 * sample(key + c), key + c, tick)
          continue
        }
        if (
          deadlines[key] > frames + 49 &&
          deadlines[key + 1] > frames + 49 &&
          deadlines[key + 2] > frames + 49
        ) {
          ctx.clearRect(x, y, size, size)
          continue
        }
        const distance2 = dx * dx + dy * dy
        if (distance2 < radius * radius * force * force) {
          const load = 1 - Math.sqrt(distance2) / (radius * force)
          if (load > 0.55 + sample(key) * 0.19) {
            ctx.clearRect(x, y, size, size)
            continue
          }
          for (let c = 0; c < 3; c++)
            if (sample(key + c + tick * 47) < load * 0.85) this.emitter(ctx, x, y, c, 44, key + c, tick)
        }
        if (this.scarred)
          for (let c = 0; c < 3; c++) {
            const left = deadlines[key + c] - frames
            if (left > 0) this.emitter(ctx, x, y, c, left, key + c, tick)
          }
      }
    }
  }
}
