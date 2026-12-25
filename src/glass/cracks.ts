import { random } from '../landscape.ts'

const randomValue = random(7321)
const table = Float32Array.from({ length: 65536 }, randomValue)
const sample = (n: number) => table[(Math.imul(n, 4241) ^ (n >>> 5)) & 65535]

export type Point = [number, number]
/** A crack polyline. Coordinates are fractions of the panel's width and height. */
export type Crack = { points: Point[]; width: number }
/** A loose piece of glass between cracks. It refracts the image by a fixed offset. */
export type Shard = { points: Point[]; dx: number; dy: number }
export type Fracture = { x: number; y: number; energy: number; cracks: Crack[]; shards: Shard[] }

// Radial cracks run outward from the impact with a little wander and the
// occasional fork. Concentric cracks join neighbouring radials and cut the
// glass into shards. All lengths are in CSS pixels, then normalised.
export function fracture(
  x: number,
  y: number,
  energy: number,
  width: number,
  height: number,
  seed: number,
): Fracture {
  const rng = random(seed * 7919 + 13)
  const reach = (90 + 420 * energy) * (0.85 + 0.3 * rng())
  const count = 5 + Math.floor(energy * 5 + rng() * 2)
  const cracks: Crack[] = []
  const radials: Point[][] = []
  const turn = rng() * Math.PI * 2
  const walk = (start: Point, angle: number, length: number, fork: number, out: Point[]) => {
    let [px, py] = start
    let travelled = 0
    out.push([px, py])
    while (travelled < length) {
      const step = 7 + rng() * 13
      angle += (rng() - 0.5) * 0.36
      px += Math.cos(angle) * step
      py += Math.sin(angle) * step
      travelled += step
      out.push([px, py])
      if (px < -20 || py < -20 || px > width + 20 || py > height + 20) break
      if (fork > 0 && travelled > 30 && rng() < 0.05 * fork) {
        const branch: Point[] = []
        walk([px, py], angle + (rng() < 0.5 ? -1 : 1) * (0.35 + rng() * 0.4), (length - travelled) * (0.3 + rng() * 0.4), fork - 1, branch)
        cracks.push({ points: branch, width: 0.75 })
      }
    }
  }
  for (let i = 0; i < count; i++) {
    const angle = turn + (i / count) * Math.PI * 2 + (rng() - 0.5) * (2.6 / count)
    const points: Point[] = []
    walk([x, y], angle, reach * (0.55 + rng() * 0.75), 2, points)
    radials.push(points)
    cracks.push({ points, width: 1 })
  }
  // Rings sit at fixed fractions of the reach. A ring segment only forms
  // where both neighbouring radials actually got that far.
  const rings = energy > 0.35 ? [0.16, 0.42, 0.7] : [0.2, 0.5]
  const along = (path: Point[], r: number): Point | null => {
    for (const p of path) if (Math.hypot(p[0] - x, p[1] - y) >= r) return p
    return null
  }
  const ringPoints = rings.map((f) => radials.map((path) => along(path, reach * f * (0.85 + 0.3 * rng()))))
  for (const ring of ringPoints)
    for (let i = 0; i < count; i++) {
      const a = ring[i],
        b = ring[(i + 1) % count]
      if (!a || !b || rng() < 0.18) continue
      const points: Point[] = [a]
      const segments = 3 + Math.floor(rng() * 3)
      for (let s = 1; s < segments; s++) {
        const t = s / segments
        // Bow outward slightly so rings read as arcs, not chords.
        const mx = a[0] + (b[0] - a[0]) * t,
          my = a[1] + (b[1] - a[1]) * t
        const bow = 0.12 * Math.sin(t * Math.PI)
        points.push([
          mx + (mx - x) * bow + (rng() - 0.5) * 5,
          my + (my - y) * bow + (rng() - 0.5) * 5,
        ])
      }
      points.push(b)
      cracks.push({ points, width: 0.7 })
    }
  // Each shard is bounded by two radials and two rings.
  const shards: Shard[] = []
  const bounds = [0, ...rings]
  for (let ring = 0; ring < bounds.length - 1; ring++)
    for (let i = 0; i < count; i++) {
      const inner = bounds[ring] * reach,
        outer = bounds[ring + 1] * reach
      const side = (path: Point[]) =>
        path.filter((p) => {
          const d = Math.hypot(p[0] - x, p[1] - y)
          return d >= inner && d <= outer
        })
      const a = side(radials[i]),
        b = side(radials[(i + 1) % count]).reverse()
      if (a.length + b.length < 3) continue
      const tilt = (ring + 1) * (0.5 + energy)
      shards.push({
        points: [...(ring ? [] : [[x, y] as Point]), ...a, ...b],
        dx: (rng() - 0.5) * tilt,
        dy: (rng() - 0.5) * tilt,
      })
    }
  // A crushed spot at the point of impact.
  for (let i = 0; i < 10 + energy * 10; i++) {
    const angle = rng() * Math.PI * 2,
      r = 3 + rng() * (6 + energy * 10)
    const a: Point = [x + Math.cos(angle) * r * 0.3, y + Math.sin(angle) * r * 0.3]
    cracks.push({ points: [a, [x + Math.cos(angle + 0.4) * r, y + Math.sin(angle + 0.4) * r]], width: 0.6 })
  }
  const norm = (p: Point): Point => [p[0] / width, p[1] / height]
  return {
    x: x / width,
    y: y / height,
    energy,
    cracks: cracks.map((c) => ({ width: c.width, points: c.points.map(norm) })),
    shards: shards.map((s) => ({ ...s, points: s.points.map(norm) })),
  }
}

// Value noise used to break up the ink front.
function noise(x: number, y: number) {
  const i = Math.floor(x),
    j = Math.floor(y)
  const u = x - i,
    v = y - j
  const k = i + j * 509
  return (
    (sample(k) * (1 - u) + sample(k + 1) * u) * (1 - v) +
    (sample(k + 509) * (1 - u) + sample(k + 510) * u) * v -
    0.5
  )
}

/**
 * Arrival time of liquid crystal ink, normalised to 0..1, on a w×h grid.
 * Ink leaks from the impact, runs quickly along open cracks and then soaks
 * outward through the cell. This is a weighted chamfer distance: travel
 * along a crack costs a fraction of travel through intact glass.
 */
export function bleed(w: number, h: number, origin: Point, cracks: Crack[] = []) {
  const channel = new Uint8Array(w * h)
  const mark = (x: number, y: number) => {
    const i = Math.round(x),
      j = Math.round(y)
    if (i >= 0 && j >= 0 && i < w && j < h) channel[j * w + i] = 1
  }
  for (const { points } of cracks)
    for (let s = 1; s < points.length; s++) {
      const [ax, ay] = points[s - 1],
        [bx, by] = points[s]
      const n = Math.ceil(Math.hypot((bx - ax) * w, (by - ay) * h)) + 1
      for (let t = 0; t <= n; t++) mark((ax + ((bx - ax) * t) / n) * w, (ay + ((by - ay) * t) / n) * h)
    }
  const field = new Float32Array(w * h).fill(Infinity)
  const ox = Math.min(w - 1, Math.max(0, Math.round(origin[0] * w))),
    oy = Math.min(h - 1, Math.max(0, Math.round(origin[1] * h)))
  field[oy * w + ox] = 0
  const scale = Math.min(w, h)
  // Intact glass is not uniform. Fine variation in resistance gives the
  // front its lobes and fingers.
  const cost = new Float32Array(w * h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = x / scale,
        v = y / scale
      const k = y * w + x
      const grain = 1 + 0.9 * noise(u * 9, v * 9) + 0.45 * noise(u * 31, v * 4)
      cost[k] = channel[k] ? 0.22 : Math.max(0.35, grain)
    }
  const D = Math.SQRT2
  const relax = (k: number, n: number, d: number) => {
    const via = field[n] + d * 0.5 * (cost[k] + cost[n])
    if (via < field[k]) field[k] = via
  }
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const k = y * w + x
        if (x) relax(k, k - 1, 1)
        if (y) {
          relax(k, k - w, 1)
          if (x) relax(k, k - w - 1, D)
          if (x < w - 1) relax(k, k - w + 1, D)
        }
      }
    for (let y = h - 1; y >= 0; y--)
      for (let x = w - 1; x >= 0; x--) {
        const k = y * w + x
        if (x < w - 1) relax(k, k + 1, 1)
        if (y < h - 1) {
          relax(k, k + w, 1)
          if (x < w - 1) relax(k, k + w + 1, D)
          if (x) relax(k, k + w - 1, D)
        }
      }
  }
  let last = 0
  for (const v of field) last = Math.max(last, v)
  for (let k = 0; k < field.length; k++) field[k] /= last || 1
  return field
}
