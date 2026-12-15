import { F, M, hex } from './machine.ts'
import { chips, led, rows } from './memory.ts'
import type { Board } from './board.ts'
import type { Inspector } from './inspector.ts'
import { nearest, ports } from './signals.ts'

export function boardPoint(box: DOMRect, width: number, height: number, x: number, y: number) {
  return { x: ((x - box.left) * width) / box.width, y: ((y - box.top) * height) / box.height }
}

// Corrupt only the peripheral sample. Hit testing stays in physical space.
export function inputSample(r: Uint8Array, a: Uint8Array, x: number, y: number, p: number, t: number) {
  const sample = (raw: number, charge: number, phase: number) =>
    Math.round(raw + ((128 + 112 * Math.sin(phase) - raw) * charge) / 255)
  r[M.pointerX] = sample(x, a[F.modX], t * 7)
  r[M.pointerY] = sample(y, a[F.modY], t * 9)
  r[M.pressure] = sample(p, a[F.modP], t * 12)
}

type CircuitBoard = Pick<Board, 'traces' | 'targets' | 'machine' | 'signals' | 'touched'> & {
  display: { pixels: { width: number; height: number } }
  /** The LED under a point on a memory chip, as drawn. */
  led?: Board['led']
}
export class Circuit {
  board: CircuitBoard
  private decay = 0
  private railDecay = 0
  protected contactLane = -1
  jobs: { at: number; run: () => void }[] = []
  constructor(board: CircuitBoard) {
    this.board = board
  }
  at(x: number, y: number) {
    return this.board.targets.findIndex(
      (p) => Math.abs(x - p.x) <= p.w / 2 && Math.abs(y - p.y) <= p.h / 2,
    )
  }
  after(delay: number, run: () => void) {
    this.jobs.push({ at: this.board.signals.clock + delay, run })
  }
  advance(dt: number) {
    const s = this.board.signals
    s.advance(dt)
    const a = this.board.machine.analog
    this.decay += dt * 155
    const discharge = Math.floor(this.decay)
    this.decay -= discharge
    for (let f = F.drop; f <= F.modP; f++) if (a[f]) a[f] = Math.max(0, a[f] - discharge)
    this.railDecay += dt * 82
    const recovery = Math.floor(this.railDecay)
    this.railDecay -= recovery
    for (const f of [F.clockFault, F.powerFault]) if (a[f]) a[f] = Math.max(0, a[f] - recovery)
    const pending = this.jobs
    this.jobs = []
    for (const job of pending) {
      if (job.at <= s.clock) job.run()
      else this.jobs.push(job)
    }
  }
  touch(x: number, y: number) {
    const b = this.board,
      s = b.signals
    this.contactLane = -1
    const part = this.at(x, y)
    if (part < 0) {
      const lane = nearest(b.traces, x, y, 13)
      if (lane < 0) return false
      this.contactLane = lane
      s.short = lane
      s.shortUntil = s.clock + 0.43
      s.pulse(lane)
      s.pulse(lane, true)
      if (lane >= ports.clock) {
        this.inject(lane >= ports.power ? 10 : 9, 0.5, 0.5, lane)
        return true
      }
      if (lane >= ports.x) {
        const channel = lane - ports.x
        b.machine.analog[F.modX + channel] = 255
        s.report(['X  ·  HORIZONTAL', 'Y  ·  VERTICAL', 'P  ·  PRESSURE'][channel] + ' → BB–32E')
        s.light(0)
        return true
      }
      if (lane >= ports.signal) {
        this.inject(8, 0.5, 0.5, lane)
        return true
      }
      // Conductors are numbered in the same order as the physical buses.
      const dest =
        lane < 10 ? 1 : lane < 20 ? 5 : lane < 26 ? 7 : lane < 32 ? 6 : lane < 65 ? 0 : lane < 75 ? 1 : 6
      s.report('BUS ' + hex(lane) + ' → ' + b.targets[dest].name.toUpperCase())
      this.after(0.22, () =>
        this.inject(dest, (((lane * 7) % 13) + 0.5) / 13, (((lane * 3) % 8) + 0.5) / 8, lane),
      )
    } else {
      const p = b.targets[part]
      const u = Math.min(0.999, (x - p.x) / p.w + 0.5),
        v = Math.min(0.999, (y - p.y) / p.h + 0.5)
      this.inject(part, u, v)
    }
    return true
  }
  inject(id: number, u: number, v: number, lane = -1) {
    const b = this.board,
      s = b.signals,
      m = b.machine,
      r = m.ram
    const flip = (addr: number, bit: number, label: string) => {
      const old = r[addr]
      m.write(addr, old ^ (1 << bit))
      s.report(label + '  $' + hex(addr, 4) + '  ' + hex(old) + ' → ' + hex(r[addr]))
    }
    s.light(id)
    const track = Math.floor(u * 10)
    const transmit = () => {
      s.light(0)
      s.pulse(10 + track)
      this.after(0.34, () => s.light(5))
    }
    if ((id >= 1 && id <= 4) || id === 11) {
      s.pulse(track, true)
      this.after(0.29, transmit)
    }
    // Memory chips: the LED under the finger is the bit that flips.
    const chip = id === 11 ? 4 : id >= 1 && id <= 4 && !(id === 1 && lane >= 0) ? id - 1 : -1
    if (chip >= 0) {
      const { row, col } = b.led?.(chip, u, v) ?? led(chip, u, v)
      b.touched = { chip, row, col, until: performance.now() / 1000 + 0.8 }
      return flip(rows(chip)[row], 7 - col, chips[chip])
    }
    switch (id) {
      case 0:
        s.stall = 0.78
        s.report('CLK HOLD  ·  PC $' + hex(m.pc, 4))
        s.pulse(track)
        transmit()
        this.after(0.34, () => s.light(1))
        break
      case 1:
        flip(M.seed, lane % 8, 'BUS ' + hex(lane))
        break
      case 5: {
        const { width, height } = b.display.pixels
        const start = M.video + Math.floor(v * height) * width
        const bit = Math.floor(u * 5)
        const old = r[start]
        for (let j = 0; j < 4 * width && start + j < M.icon; j++)
          m.write(start + j, r[start + j] ^ (1 << bit))
        s.report(
          (lane >= 0 ? 'BUS ' + hex(lane) + ' → ' : '') +
            'A  $' +
            hex(start, 4) +
            '  ' +
            hex(old) +
            ' → ' +
            hex(r[start]),
        )
        if (id === 5) {
          s.pulse(26 + (track % 6))
          // A short on the display bus reaches the actual board scanout.
          this.after(0.3, () => this.inject(6, u, v))
        }
        break
      }
      case 6: {
        const start = Math.floor(v * 72) * 128
        const mask = [0xe0, 0x1c, 0x03, 0x92][Math.floor(u * 4)]
        for (let j = 0; j < 128 * 4; j++) {
          const addr = M.mirror + ((start + j) % 9216)
          m.write(addr, r[addr] ^ mask)
        }
        s.report('B  $' + hex(M.mirror + start, 4) + '  →  FEEDBACK')
        s.pulse(26 + (track % 6), true)
        this.after(0.24, () => s.light(5))
        break
      }
      case 7:
        s.pulse(20 + (track % 6))
        if (lane >= 0) flip(M.pattern, (lane - 20) % 8, 'AUTO NOTES')
        else if (v < 0.33) flip(M.tempo, 3 + Math.floor(u * 4), 'TEMPO')
        else if (v < 0.67) flip(M.wave, Math.floor(u * 2), 'WAVE')
        else flip(M.pitch, 2 + Math.floor(u * 5), 'PITCH')
        this.after(0.25, () => s.light(0))
        break
      case 9:
      case 10: {
        const power = id === 10
        const path = power ? ports.power : ports.clock
        m.analog[power ? F.powerFault : F.clockFault] = 255
        s.pulse(path)
        s.pulse(path + 1)
        this.after(0.18, () => {
          s.light(0)
          s.light(power ? 1 : 7)
        })
        s.report(power ? 'VREG  ·  BROWNOUT' : 'XTAL  ·  CLOCK DRIFT')
        break
      }
      case 8: {
        const cutoff = lane !== ports.signal
        const dropout = lane === ports.signal || (lane < 0 && v > 0.55)
        if (cutoff) {
          m.analog[F.damp] = 255
          s.pulse(ports.return, true)
        }
        if (dropout) {
          m.analog[F.drop] = 255
          s.pulse(ports.signal, true)
        }
        s.report(dropout ? 'SPK  ·  SIGNAL LOSS' : 'SPK  ·  DAMPED')
        break
      }
    }
  }
}

// Tap to inject a pulse, slide to couple to other traces, hold to inspect.
// Position follows every sample. Only the electrical writes are rate limited.
export class Interference extends Circuit {
  inspector: Inspector
  private pointer: number | null = null
  private timer?: number
  private part = -1
  private dragging = false
  private x = 0
  private y = 0
  private began = 0
  private last = -Infinity
  private duration = 0
  private finger = false
  private wasShort = false
  private rawX = 0
  private rawY = 0
  private rawPressure = 0
  idle = 0
  get active() {
    return this.pointer !== null
  }
  constructor(inspector: Inspector) {
    super(inspector.board)
    this.inspector = inspector
    const root = inspector.root
    const awake = () => {
      this.idle = 0
    }
    for (const type of ['pointermove', 'pointerdown', 'keydown', 'focusin'])
      window.addEventListener(type, awake)
    root.addEventListener('contextmenu', (e) => {
      if (inspector.view === -1) e.preventDefault()
    })

    // Touch stays attached to the original chip without transferring pointer
    // capture. Suppress the native long-press menu and the tap on release.
    const nativeTouch = 'ontouchstart' in window
    if (nativeTouch) {
      root.addEventListener(
        'touchstart',
        (e) => {
          if (inspector.view !== -1) return
          e.preventDefault()
          if (this.active) return
          const t = e.changedTouches[0]
          this.begin(t.identifier, t, true)
        },
        { passive: false },
      )
      for (const type of ['touchmove', 'touchend', 'touchcancel'] as const)
        root.addEventListener(type, (e) => {
          if (!this.active || !this.finger) return
          const t = Array.from(e.changedTouches).find((t) => t.identifier === this.pointer)
          if (!t) return
          if (type === 'touchmove') this.move(t)
          else if (type === 'touchend') this.end(t)
          else this.cancel()
        })
    }
    const usePointer = (e: PointerEvent) => !nativeTouch || e.pointerType !== 'touch'
    root.addEventListener('pointerdown', (e) => {
      if (!usePointer(e) || this.active || inspector.view !== -1 || !e.isPrimary || e.button !== 0)
        return
      root.setPointerCapture(e.pointerId)
      this.begin(e.pointerId, e, e.pointerType === 'touch')
    })
    root.addEventListener('pointermove', (e) => {
      if (usePointer(e) && e.pointerId === this.pointer) this.move(e)
    })
    root.addEventListener('pointerup', (e) => {
      if (usePointer(e) && e.pointerId === this.pointer) this.end(e)
    })
    for (const type of ['pointercancel', 'lostpointercapture'] as const)
      root.addEventListener(type, (e) => {
        if (type === 'lostpointercapture' && e.target !== root) return
        if (usePointer(e) && this.pointer === e.pointerId) this.cancel()
      })
    window.addEventListener('blur', () => this.cancel())
  }
  private position(e: PointerEvent | Touch) {
    const board = this.inspector.board
    const point = boardPoint(
      this.inspector.root.getBoundingClientRect(),
      board.w,
      board.h,
      e.clientX,
      e.clientY,
    )
    const r = this.board.machine.ram
    this.rawX = r[M.pointerX] = Math.round(Math.max(0, Math.min(1, point.x / board.w)) * 255)
    this.rawY = r[M.pointerY] = Math.round(Math.max(0, Math.min(1, point.y / board.h)) * 255)
    this.rawPressure = r[M.pressure] = Math.round(
      (('pressure' in e ? e.pressure : e.force) || 0.5) * 255,
    )
    Object.assign(this.board.signals, point, { heat: 1 })
    return point
  }
  private begin(id: number, e: PointerEvent | Touch, finger: boolean) {
    this.pointer = id
    this.finger = finger
    this.dragging = false
    const { x, y } = this.position(e)
    this.x = x
    this.y = y
    this.part = this.at(x, y)
    this.began = performance.now()
    this.duration = finger ? 650 : 850
    this.last = -Infinity
    if (this.part < 0) this.touch(x, y)
    else this.timer = window.setTimeout(() => this.inspect(), this.duration)
  }
  private move(e: PointerEvent | Touch) {
    const { x, y } = this.position(e)
    const dx = x - this.x,
      dy = y - this.y
    const moved = Math.hypot(dx, dy)
    if (moved < (this.finger && !this.dragging && this.part >= 0 ? 17 : 9)) return
    this.dragging = true
    window.clearTimeout(this.timer)
    this.board.signals.progress = 0
    const now = performance.now()
    if (now - this.last < 85) return
    const steps = Math.min(24, Math.ceil(moved / 9))
    for (let i = steps; i >= 0; i--) {
      if (this.touch(this.x + (dx * i) / steps, this.y + (dy * i) / steps)) {
        this.last = now
        break
      }
    }
    this.x = x
    this.y = y
  }
  private inspect() {
    if (!this.active || this.dragging || this.part < 0 || this.inspector.view !== -1) return
    this.cancel()
    this.board.signals.heat = 0
    this.inspector.open(this.part)
  }
  private end(e: PointerEvent | Touch) {
    this.position(e)
    if (!this.dragging && this.part >= 0) {
      if (performance.now() - this.began >= this.duration) this.inspect()
      else this.touch(this.x, this.y)
    }
    this.cancel()
  }
  cancel() {
    window.clearTimeout(this.timer)
    if (this.active) this.rawPressure = this.board.machine.ram[M.pressure] = 0
    this.contactLane = -1
    this.pointer = null
    this.idle = 0
    this.board.signals.progress = 0
  }
  advance(dt: number) {
    super.advance(dt)
    const s = this.board.signals
    const r = this.board.machine.ram,
      a = this.board.machine.analog
    if (r[M.mode] === 2 && (this.wasShort || a[F.modX] || a[F.modY] || a[F.modP])) {
      this.wasShort = !!(a[F.modX] || a[F.modY] || a[F.modP])
      inputSample(r, a, this.rawX, this.rawY, this.rawPressure, s.clock)
    }
    if (!this.active) return
    s.heat = 1
    if (this.contactLane >= ports.clock) {
      a[this.contactLane >= ports.power ? F.powerFault : F.clockFault] = 255
      s.shortUntil = s.clock + 0.25
    } else if (this.contactLane >= ports.signal) {
      // The five exposed contacts drive consecutive charges.
      a[F.drop + this.contactLane - ports.signal] =
        this.contactLane === ports.pressure ? Math.min(255, 127 + this.rawPressure) : 255
      s.shortUntil = s.clock + 0.25
    }
    if (this.dragging || this.part < 0) return
    s.progress = Math.max(0, Math.min(1, (performance.now() - this.began - 75) / (this.duration - 75)))
  }
}
