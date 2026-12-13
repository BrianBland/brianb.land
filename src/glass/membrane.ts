// Cell-gap deformation of the liquid crystal layer, on a coarse grid.
//
// `height` is how far the front glass is pushed toward the back plate. It
// behaves like a damped, tensioned membrane, so a tap rings slightly and a
// drag drags a wave with it. `pool` is the liquid crystal squeezed out from
// under the load. It fills quickly, drains slowly and spreads by diffusion,
// so a bruise lingers and smears behind a moving finger.
export type Load = { x: number; y: number; radius: number; force: number }

const STIFFNESS = 900 // Restoring force toward a flat panel (1/s²).
const TENSION = 520 // Lateral coupling between neighbouring cells (cells²/s²).
const DAMPING = 19 // Velocity damping. Slightly underdamped, so taps ring.
const FILL = 3.4 // Rate at which displaced fluid follows the load (1/s).
const DRAIN = 0.62 // Rate at which it flows back once the load is gone (1/s).
const SPREAD = 5 // Viscous diffusion of the displaced fluid (cells²/s).
const RATE = 120 // Simulation steps per second.

export class Membrane {
  w = 0
  h = 0
  height = new Float32Array()
  velocity = new Float32Array()
  pool = new Float32Array()
  /** Interleaved height and pool, ready for an RG texture upload. */
  texels = new Float32Array()
  private scratch = new Float32Array()
  private energy = 0

  resize(w: number, h: number) {
    if (w === this.w && h === this.h) return
    this.w = w
    this.h = h
    const n = w * h
    this.height = new Float32Array(n)
    this.velocity = new Float32Array(n)
    this.pool = new Float32Array(n)
    this.scratch = new Float32Array(n)
    this.texels = new Float32Array(n * 2)
    this.energy = 0
  }

  /** True while any part of the panel is still visibly deformed. */
  get active() {
    return this.energy > 0.0015
  }

  clear() {
    this.height.fill(0)
    this.velocity.fill(0)
    this.pool.fill(0)
    this.texels.fill(0)
    this.energy = 0
  }

  /** A sharp blow. Sends a ring outward from the point of impact. */
  kick(x: number, y: number, radius: number, strength: number) {
    this.forEachNear(x, y, radius * 2.5, (k, q) => {
      this.velocity[k] += strength * Math.exp(-q * 2)
    })
    this.energy = Math.max(this.energy, 1)
  }

  step(dt: number, load: Load | null, still = false) {
    const { w, h } = this
    if (!w || !h) return
    if (!load && !this.active) return
    if (still) return this.settle(load)
    const steps = Math.min(12, Math.max(1, Math.ceil(dt * RATE)))
    const s = dt / steps
    for (let i = 0; i < steps; i++) this.integrate(s, load)
    this.pack()
  }

  // Reduced motion shows the bruise under the finger without any ringing.
  private settle(load: Load | null) {
    this.energy = 0
    this.velocity.fill(0)
    this.pool.fill(0)
    this.height.fill(0)
    if (load) this.forEachNear(load.x, load.y, load.radius * 2.5, (k, q) => {
      this.height[k] = load.force * Math.exp(-q)
    })
    this.pack()
  }

  private integrate(dt: number, load: Load | null) {
    const { w, h, height, velocity, pool, scratch } = this
    const sigma2 = load ? 2 * (load.radius * 0.5) ** 2 : 1
    for (let y = 0; y < h; y++) {
      const up = y ? -w : 0,
        down = y < h - 1 ? w : 0
      for (let x = 0; x < w; x++) {
        const k = y * w + x
        const left = x ? -1 : 0,
          right = x < w - 1 ? 1 : 0
        const z = height[k]
        const laplacian = height[k + left] + height[k + right] + height[k + up] + height[k + down] - 4 * z
        let force = TENSION * laplacian - STIFFNESS * z - DAMPING * velocity[k]
        if (load) {
          const d2 = (x - load.x) ** 2 + (y - load.y) ** 2
          if (d2 < sigma2 * 9) force += STIFFNESS * load.force * Math.exp(-d2 / sigma2)
        }
        velocity[k] += force * dt
      }
    }
    let energy = 0
    for (let k = 0; k < height.length; k++) {
      height[k] += velocity[k] * dt
      const z = Math.max(0, height[k])
      const p = pool[k]
      scratch[k] = p + (z > p ? (z - p) * FILL : (z - p) * DRAIN) * dt
    }
    // Diffuse the displaced fluid. A clamped edge keeps it on the panel.
    for (let y = 0; y < h; y++) {
      const up = y ? -w : 0,
        down = y < h - 1 ? w : 0
      for (let x = 0; x < w; x++) {
        const k = y * w + x
        const p = scratch[k]
        const laplacian =
          scratch[k + (x ? -1 : 0)] + scratch[k + (x < w - 1 ? 1 : 0)] + scratch[k + up] + scratch[k + down] - 4 * p
        const next = Math.max(0, p + SPREAD * laplacian * dt)
        pool[k] = next
        energy = Math.max(energy, next, Math.abs(height[k]), Math.abs(velocity[k]) * 0.05)
      }
    }
    this.energy = energy
  }

  private pack() {
    const { height, pool, texels } = this
    let energy = 0
    for (let k = 0; k < height.length; k++) {
      texels[k * 2] = height[k]
      texels[k * 2 + 1] = pool[k]
      energy = Math.max(energy, Math.abs(height[k]), pool[k])
    }
    this.energy = Math.max(this.energy, energy)
  }

  private forEachNear(x: number, y: number, radius: number, fn: (k: number, q: number) => void) {
    const { w, h } = this
    const r2 = radius * radius
    for (let j = Math.max(0, Math.floor(y - radius)); j < Math.min(h, y + radius + 1); j++)
      for (let i = Math.max(0, Math.floor(x - radius)); i < Math.min(w, x + radius + 1); i++) {
        const d2 = (i - x) ** 2 + (j - y) ** 2
        if (d2 < r2) fn(j * w + i, d2 / ((radius / 2.5) ** 2))
      }
  }
}
