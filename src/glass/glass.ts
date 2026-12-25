import { Machine, M, COLS, ROWS } from '../machine.ts'
import { random } from '../landscape.ts'
import { Membrane } from './membrane.ts'
import { bleed, fracture, type Fracture, type Point } from './cracks.ts'
import { Compositor, type Stuck } from './compositor.ts'

const clamp = (n: number) => Math.max(0, Math.min(1, n))
/** Stress levels at which the front glass gives way, and how hard. */
const STAGES = [
  { stress: 112, energy: 0.22 },
  { stress: 176, energy: 0.48 },
  { stress: 226, energy: 0.74 },
]
const STUCK_COLORS: [number, number, number][] = [
  [1, 0.1, 0.85],
  [0.15, 1, 0.45],
  [0.9, 0.95, 1],
  [0.2, 0.75, 1],
]
/** LCD cells per membrane cell. */
const MEMBRANE_CELL = 2

export type Geometry = { width: number; height: number; dpr: number; pitch: number; cols: number; rows: number }

export class Glass {
  machine: Machine
  compositor: Compositor
  membrane = new Membrane()
  fractures: Fracture[] = []
  stuck: Stuck[] = []
  stage = 0
  holes = false
  geometry: Geometry = { width: 1, height: 1, dpr: 1, pitch: 1, cols: 1, rows: 1 }
  x = 0
  y = 0
  velocity = 0
  strength = 0
  target = 0
  stress = 0
  down = false
  mode = 0
  impulseUntil = 0
  lastMove = -100
  lastRelease = -100
  wave = 0
  originX = 0.5
  originY = 0.5
  onCrack?: (energy: number) => void
  private crackImage = document.createElement('canvas')
  /** Per-cell damage where a crack has severed the cell. Lasts until repair. */
  private severed = new Uint8Array()
  private revision = 0
  private seed = Math.floor(Math.random() * 65536)
  constructor(machine: Machine, canvas: HTMLCanvasElement) {
    this.machine = machine
    this.compositor = new Compositor(canvas)
    // Send the cracks again.
    this.compositor.onRestore = () => this.resize(this.geometry)
  }
  /** Something on the panel is still moving and needs every frame drawn. */
  /** Pressed, cracked or mid-transition: the scene should hold still. */
  get engaged() {
    return this.down || this.fractures.length > 0 || this.mode !== 0
  }
  get busy() {
    return this.down || this.membrane.active || this.strength > 0.01 || (this.wave > 0 && this.wave < 1)
  }
  /** Contact radius in CSS pixels. */
  get radius() {
    const { width, height } = this.geometry
    return Math.min(83, Math.max(46, Math.min(width, height) * 0.1025))
  }
  /** CSS pixels per LCD cell. */
  get cell() {
    return this.geometry.pitch / this.geometry.dpr
  }

  resize(geometry: Geometry) {
    const old = this.geometry
    this.x *= geometry.width / old.width
    this.y *= geometry.height / old.height
    this.geometry = geometry
    // Glass doesn't stretch. Each break stays where it struck, as a share of
    // the panel, and keeps its shape in CSS pixels around that point.
    const sx = old.width / geometry.width,
      sy = old.height / geometry.height
    if (old.width > 0 && old.height > 0 && (sx !== 1 || sy !== 1))
      for (const f of this.fractures) {
        const keep = ([px, py]: Point): Point => [f.x + (px - f.x) * sx, f.y + (py - f.y) * sy]
        for (const c of f.cracks) c.points = c.points.map(keep)
        for (const s of f.shards) s.points = s.points.map(keep)
      }
    // Severed drivers stay with the breaks that cut them.
    for (const line of this.stuck) {
      const [before, after] = line.axis ? [old.rows, geometry.rows] : [old.cols, geometry.cols]
      if (before > 1) line.index = Math.floor(((line.index + 0.5) * after) / before)
    }
    const { width, height, dpr, cols, rows } = geometry
    this.compositor.resize(Math.round(width * dpr), Math.round(height * dpr))
    this.membrane.resize(Math.ceil(cols / MEMBRANE_CELL), Math.ceil(rows / MEMBRANE_CELL))
    this.severed = new Uint8Array(cols * rows)
    this.renderCracks()
    for (const f of this.fractures) this.sever(f)
  }

  point(e: PointerEvent, press: boolean, time: number) {
    if (this.mode) return
    const rect = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect()
    const { width, height } = this.geometry
    const x = clamp((e.clientX - rect.left) / rect.width),
      y = clamp((e.clientY - rect.top) / rect.height)
    const moved = Math.hypot(x * width - this.x, y * height - this.y)
    const r = this.machine.ram
    r[M.pointerX] = x * 255
    r[M.pointerY] = y * 255
    if (press) {
      this.down = true
      this.impulseUntil = time + 0.145
      // Quick repeated taps hit harder than slow ones.
      const rapid = time - this.lastRelease < 0.38 ? 14 : 0
      this.stress += (e.pointerType === 'mouse' ? 24 : 21) + rapid
    } else if (this.down) this.stress += Math.min(6, moved * 0.05)
    this.x = x * width
    this.y = y * height
    // A hovering mouse rests a fingertip's weight on the glass.
    this.target = this.down ? (e.pointerType === 'mouse' ? 1 : 0.7 + 0.27 * (e.pressure || 0.5)) : 0.12
    this.lastMove = time
  }
  release(time = performance.now() / 1000) {
    if (this.down) this.lastRelease = time
    this.down = false
    this.target = 0
  }

  private crack(energy: number) {
    const { width, height } = this.geometry
    const seed = this.seed + this.fractures.length * 101
    const f = fracture(this.x, this.y, energy, width, height, seed)
    this.fractures.push(f)
    this.sever(f)
    const rng = random(seed)
    // Cracks that run far enough sever a row or column driver.
    if (energy > 0.4 && this.stuck.length < 4) {
      const axis = rng() < 0.6 ? 0 : 1
      const along = axis ? this.y : this.x
      const offset = (rng() - 0.5) * this.radius * 2.4
      this.stuck.push({
        axis,
        index: Math.floor((along + offset) / this.cell),
        width: rng() < 0.7 ? 0.5 : 1.5,
        lit: rng() < 0.75,
        color: STUCK_COLORS[Math.floor(rng() * STUCK_COLORS.length)],
      })
    }
    if (energy > 0.6) this.holes = true
    const m = this.membrane
    const scale = 1 / (this.cell * MEMBRANE_CELL)
    m.kick(this.x * scale, this.y * scale, this.radius * scale * 0.6, 6 + energy * 10)
    this.renderCracks()
    this.onCrack?.(energy)
  }

  // Cells under a crack lose their drive. Damage is heaviest near impact.
  private sever(f: Fracture) {
    const { cols, rows } = this.geometry
    const rng = random(Math.round(f.x * 7919 + f.y * 104729))
    for (const crack of f.cracks)
      for (let s = 1; s < crack.points.length; s++) {
        const [ax, ay] = crack.points[s - 1],
          [bx, by] = crack.points[s]
        const n = Math.ceil(Math.hypot((bx - ax) * cols, (by - ay) * rows)) + 1
        for (let t = 0; t <= n; t++) {
          const u = ax + ((bx - ax) * t) / n,
            v = ay + ((by - ay) * t) / n
          const near = 1 - Math.min(1, Math.hypot(u - f.x, (v - f.y) * (rows / cols)) * 6)
          if (rng() > 0.35 + 0.6 * near * f.energy) continue
          const i = Math.floor(u * cols),
            j = Math.floor(v * rows)
          if (i < 0 || j < 0 || i >= cols || j >= rows) continue
          const k = j * cols + i
          this.severed[k] = Math.max(this.severed[k], 80 + Math.floor(rng() * 175))
        }
      }
    this.revision++
  }

  // Crack map at device resolution. R is the line, G and B the offset of the
  // shard beneath it, G = B = 0 a hole through to the board.
  private renderCracks() {
    const { width, height, dpr } = this.geometry
    if (!this.fractures.length) return
    const canvas = this.crackImage
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
    const ctx = canvas.getContext('2d')!
    const sx = canvas.width,
      sy = canvas.height
    ctx.fillStyle = 'rgb(0,128,128)'
    ctx.fillRect(0, 0, sx, sy)
    for (const f of this.fractures)
      for (const s of f.shards) {
        ctx.fillStyle = `rgb(0,${Math.round(128 + s.dx * dpr * 20)},${Math.round(128 + s.dy * dpr * 20)})`
        ctx.beginPath()
        for (const [x, y] of s.points) ctx.lineTo(x * sx, y * sy)
        ctx.fill()
      }
    ctx.globalCompositeOperation = 'lighter'
    ctx.lineJoin = ctx.lineCap = 'round'
    for (const [alpha, widen] of [
      [62, 3.4],
      [190, 0.85],
    ])
      for (const f of this.fractures)
        for (const c of f.cracks) {
          ctx.strokeStyle = `rgb(${alpha},0,0)`
          ctx.lineWidth = Math.max(1, c.width * widen * dpr)
          ctx.beginPath()
          for (const [x, y] of c.points) ctx.lineTo(x * sx, y * sy)
          ctx.stroke()
        }
    ctx.globalCompositeOperation = 'source-over'
    for (const f of this.fractures)
      if (f.energy > 0.6) {
        const rng = random(Math.round(f.x * 9973 + f.y * 7919))
        ctx.fillStyle = 'rgb(255,0,0)'
        ctx.beginPath()
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2,
            r = (6 + rng() * 9) * dpr * (0.6 + f.energy)
          ctx.lineTo(f.x * sx + Math.cos(a) * r, f.y * sy + Math.sin(a) * r)
        }
        ctx.fill()
      }
    this.compositor.cracks(canvas)
    // The texture has them now. Shrink the canvas, or it keeps a second full screen.
    canvas.width = canvas.height = 1
  }

  collapse(keyboard = false) {
    if (keyboard) {
      this.x = this.geometry.width / 2
      this.y = this.geometry.height / 2
    }
    if (keyboard || !this.fractures.length) this.crack(1)
    this.originX = this.x / this.geometry.width
    this.originY = this.y / this.geometry.height
    const { width, height } = this.geometry
    const step = Math.max(2, Math.ceil(Math.max(width, height) / 320))
    const w = Math.ceil(width / step),
      h = Math.ceil(height / step)
    this.compositor.bleed(
      bleed(w, h, [this.originX, this.originY], this.fractures.flatMap((f) => f.cracks)),
      w,
      h,
    )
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
    r.fill(0, M.faults, M.faults + COLS * ROWS)
    this.membrane.clear()
    this.stress = 0
    this.stage = 0
    this.holes = false
    this.fractures = []
    this.stuck = []
    this.severed.fill(0)
    // The crack map is one blank pixel by now. Let it replace the full-screen texture.
    this.compositor.cracks(this.crackImage)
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
    const scale = 1 / (this.cell * MEMBRANE_CELL)
    const load =
      this.mode === 0 && this.strength > 0.01
        ? { x: this.x * scale, y: this.y * scale, radius: this.radius * scale, force: this.strength }
        : null
    this.membrane.step(dt, load, still)
    if (this.mode === 0) {
      if (this.down) this.stress += dt * this.strength * 48
      // The contact map in RAM records where the glass is under load.
      if (this.strength > 0.55 && (this.down || time < this.impulseUntil))
        this.machine.scar(this.x / this.geometry.width, this.y / this.geometry.height, 255)
      r[M.stress] = Math.min(255, r[M.stress] + Math.floor(this.stress))
      this.stress %= 1
      const next = STAGES[this.stage]
      if (next && r[M.stress] >= next.stress && (this.down || time < this.impulseUntil + 0.2)) {
        this.stage++
        this.crack(next.energy)
      }
      if (r[M.stress] === 255) this.collapse()
    }
    if (this.mode === 1) {
      this.wave = clamp(this.wave + dt / (still ? 0.3 : 1.85))
      if (this.wave === 1) {
        r[M.pressure] = 0
        this.mode = r[M.mode] = 2
      }
    } else if (this.mode === 3) {
      this.wave = clamp(this.wave - dt / (still ? 0.3 : 1.65))
      if (!this.wave) {
        this.mode = r[M.mode] = 0
      }
    }
    r[M.sweep] = this.wave * 255
  }

  draw(frame: HTMLCanvasElement, time: number, still: boolean) {
    const t = this.wave
    const layout = this.machine.ram[M.layout]
    this.compositor.render({
      frame,
      pitch: this.geometry.pitch,
      layout,
      tick: still ? 0 : Math.floor(time * 14),
      // The upper nibble of the panel register sets grille contrast.
      mask: (3 + (layout >> 4)) / 18,
      membrane: this.membrane,
      severed: this.fractures.length ? this.severed : null,
      revision: this.revision,
      mode: this.mode,
      front: 1.12 * (t / 0.78) ** 1.25,
      release: (t - 0.16) * 1.31,
      wave: t,
      origin: [this.originX, this.originY],
      stuck: this.stuck,
    })
  }
}
