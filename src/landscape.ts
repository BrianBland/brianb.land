// An indexed pixel landscape. The display controller reads it directly from RAM.
export function random(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]

export const verticalScale = (v: number) => 0.22 + 0.78 * (v / 64) ** 1.32
export const horizontalScale = (v: number) => 0.16 + 0.84 * (v / 64) ** 2.06

/** Side outputs for the overlays that animate the scenery. */
export type Extras = {
  /** Lit windows as x, y, wall colour, lit colour. */
  sites: number[]
  /** The sky before stars were added. */
  sky?: Uint8Array
  /** 1 where terrain, water or buildings cover the sky. */
  cover?: Uint8Array
}

/**
 * Architecture registers. Buildings are drawn from a few bytes, the way the
 * sound chip builds a voice from a waveform and an envelope:
 *
 * form:   bits 0–1 roof waveform (square, sine, triangle, saw), bits 2–4 how
 *         much of the height is roof, bits 5–6 setback tiers, bit 7 finials
 * height: 0 for no buildings, 64 for the harbor skyline
 * width:  64 for harbor blocks
 * spread: bits 0–3 density, bits 4–5 clustering (even, one town, two towns,
 *         scattered), bits 6–7 depth layers less one
 */
export const architecture = [
  [0x00, 0, 64, 0x00], // Alpine: wilderness
  [0x11, 36, 150, 0x58], // Dunes: low, wide and domed
  [0xa0, 64, 64, 0xcd], // Harbor: skyline with setbacks and masts
  [0xce, 110, 84, 0x66], // Caldera: tiered spires on the flanks
]
export const roofWaves = ['Flat', 'Dome', 'Spire', 'Shed']
/** Default scene flags for Alpine, Dunes, Harbor and Caldera. */
export const recipes = [0xcc, 0x09, 0x8a, 0x9b]
export function landscape(
  mem: Uint8Array,
  w: number,
  h: number,
  flags = 0xcc,
  seed = 0,
  heightByte = 64,
  widthByte = 64,
  skyByte = 0x88,
  extras?: Extras,
  arch: ArrayLike<number> = architecture[flags & 3],
) {
  const sites = extras?.sites
  const stars = (skyByte >> 4) / 8,
    glow = (skyByte & 15) / 8
  const elevation = verticalScale(heightByte),
    stretch = horizontalScale(widthByte)
  const lift = (t: number) => Math.max(-0.25, 0.79 - (0.79 - t) * elevation)
  const world = flags & 3
  const rand = random(811 + seed * 7919)
  const rough = flags & 16 ? 1.48 : 1
  const forest = flags & 64
  const edge = Math.floor(h * 0.79)
  const unit = Math.min(h / 190, w / 260)
  const cover = new Uint8Array(w * h)
  let covering = false,
    clouding = false
  let skyCopy: Uint8Array | undefined
  const dot = (x: number, y: number, c: number) => {
    x = Math.floor(x)
    y = Math.floor(y)
    if (x >= 0 && x < w && y >= 0 && y < h) {
      mem[y * w + x] = c
      if (covering) cover[y * w + x] = 1
      // Clouds belong to the sky, not to the stars drawn on it.
      else if (clouding && skyCopy) skyCopy[y * w + x] = c
    }
  }
  const bar = (x: number, y: number, n: number, c: number) => {
    for (let i = 0; i < n; i++) dot(x + i, y, c)
  }
  const noise = Float32Array.from({ length: 4096 }, () => rand() - 0.5)
  function field(x: number) {
    const i = Math.floor(x),
      f = x - i
    return noise[i & 4095] * (1 - f) + noise[(i + 1) & 4095] * f
  }
  function ridge(x: number) {
    return (
      field(x) * 0.52 +
      field(2 * x) * 0.25 +
      field(4 * x) * 0.15 +
      field(9 * x) * 0.08 +
      field(21 * x) * 0.048 +
      field(47 * x) * 0.024
    )
  }
  for (let y = 0; y < h; y++) {
    const t = y / edge
    for (let x = 0; x < w; x++) {
      const haze = 0.55 - Math.abs(x / w - 0.5)
      const band = Math.max(0, t - 0.48) * 1.92
      const m = (t * 0.72 + 0.49) * 1.4 + Math.pow(band, 2.15) * (8.6 + haze * 6) * glow
      dot(x, y, Math.min(15, Math.floor(m + (bayer[(x & 3) + (y & 3) * 4] / 16) * 0.38 + rand() * 0.16)))
    }
  }

  skyCopy = mem.slice(0, w * h)
  if (extras) extras.sky = skyCopy
  // Stars and distant light, at varied magnitudes.
  const star = (x: number, y: number, brightness: number) => {
    const level = 1 + Math.round((brightness - 1) * stars)
    if (stars && level > mem[Math.floor(y) * w + Math.floor(x)]) dot(x, y, Math.min(15, level))
  }
  for (let i = 0; i < (w * h) / 176; i++) {
    const x = rand() * w,
      y = rand() * edge * 0.89
    if (y / h > 0.29 && y / h < 0.5 && x / w > 0.14 && x / w < 0.86 && rand() < 0.94) continue
    const bright = rand()
    star(x, y, bright > 0.975 ? 13 : bright > 0.88 ? 8 : bright > 0.56 ? 6 : 4)
    if (bright > 0.975) {
      for (let j of [-1, 1]) {
        star(x + j, y, 7)
        star(x, y + j, 7)
      }
    }
  }
  if (extras) extras.cover = cover
  clouding = true
  // Slivers of low cloud in the valley.
  for (let i = 0; i < 30; i++) {
    const x = rand() * w,
      y = Math.floor((0.57 + rand() * 0.183) * h)
    const span = w * (0.015 + rand() * 0.11)
    for (let j = 0; j < span; j++) {
      const len = Math.floor((ridge(j / 19 + i * 47) + 0.14) * 5)
      for (let k = 0; k < len; k++) {
        const c = mem[y * w + Math.floor(x + j)]
        if (c < 11) dot(x + j, y - k, c + 1)
      }
    }
  }
  clouding = false
  covering = true

  function pine(x: number, y: number, size: number, c: number, light: number) {
    const wide = size * (0.145 + rand() * 0.115)
    const tilt = (rand() - 0.5) * size * 0.09
    for (let i = 0; i < size; i++) {
      const f = i / size
      const tx = x + tilt * (1 - f),
        ty = y - size + i
      dot(tx, ty, c)
      if (f > 0.09 && f < 0.94) {
        const reach = Math.max(1, (0.47 + 0.63 * rand()) * wide * f)
        for (let j = 1; j <= reach; j++) {
          const drop = Math.round(j * 0.46 + rand() * size * 0.037)
          if (rand() < 0.93) dot(tx - j, ty + drop, rand() < 0.18 ? light : c)
          if (rand() < 0.85) dot(tx + j, ty + drop, c)
          if (j < reach * 0.85) bar(tx - j, ty + drop + 1, j * 2 + 1, c)
        }
      }
    }
  }
  /** Buildings from the architecture registers, standing on whatever is below. */
  let built = false
  function city() {
    built = true
    const [form, height, width, spread] = Array.from(arch)
    if (!height) return
    const wave = form & 3,
      share = ((form >> 2) & 7) / 7,
      tiers = (form >> 5) & 3,
      finials = form & 128
    const density = spread & 15,
      clusters = (spread >> 4) & 3,
      layers = 1 + (spread >> 6)
    const r = random(977 + seed * 31 + form * 7 + spread)
    const H = h * 0.22 * (height / 64) * elevation * rough
    // Ground is the first covered cell in each column, or the waterline.
    const ground = new Int32Array(w)
    for (let x = 0; x < w; x++) {
      let y = 0
      while (y < edge && !cover[y * w + x]) y++
      ground[x] = y
    }
    const c1 = clusters === 2 ? 0.3 + field(seed * 3) * 0.12 : 0.5 + field(seed * 3) * 0.3
    const c2 = 0.74 + field(seed * 5) * 0.12
    const envelope = (u: number) =>
      clusters === 0
        ? 1
        : clusters === 1
          ? Math.exp(-(((u - c1) / 0.16) ** 2))
          : clusters === 2
            ? Math.max(Math.exp(-(((u - c1) / 0.08) ** 2)), Math.exp(-(((u - c2) / 0.08) ** 2)))
            : r() < 0.3
              ? 1
              : 0
    const roof = (u: number) => {
      const d = Math.abs(2 * u - 1)
      // Spires are drawn with concave flanks, like a needle on a keep.
      return wave === 0 ? 1 : wave === 1 ? Math.sqrt(Math.max(0, 1 - d * d)) : wave === 2 ? (1 - d) ** 1.4 : u
    }
    for (let layer = 0; layer < layers; layer++) {
      const c = Math.max(1, (world === 2 ? 7 : 6) - layer * 2)
      for (let x = Math.floor(r() * 4); x < w; ) {
        const bw = Math.min(
          w,
          Math.max(2, Math.floor(((width / 64) * (3 + r() * (6 + layer * 3)) * stretch)) | 0),
        )
        const env = envelope((x + bw / 2) / w)
        const bh = H * env * (0.28 + 0.72 * r() ** 2) * (1 - layer * 0.21)
        const gap = Math.floor(r() * 3 + (15 - density) * r() * 2.5)
        if (env < 0.15 || bh < 2 || r() * 15 > density + 2) {
          x += bw + gap
          continue
        }
        let base = 0
        for (let i = 0; i < bw; i++) base = Math.max(base, ground[Math.min(w - 1, x + i)])
        const body = bh * (1 - share),
          cap = bh * share
        const tops: number[] = []
        for (let i = 0; i < bw; i++) {
          const u = (i + 0.5) / bw
          const step = tiers ? 1 - (Math.floor(Math.abs(2 * u - 1) * (tiers + 1)) / (tiers + 1)) * 0.6 : 1
          const top = Math.round(base - body * step - cap * roof(u))
          tops.push(top)
          for (let y = top; y < base; y++) dot(x + i, y, i === 0 ? c + 1 : c)
          if (wave === 0 && r() > 0.3 && share === 0) dot(x + i, top, Math.min(11, c + 3))
          // Windows in rows of three cells, on the body below the roof.
          if (i > 0 && i < bw - 1 && i % 2 === 0)
            for (let y = base - 2; y > top + 1 && y > base - body * step; y -= 3)
              if (r() > 0.59) {
                const lit = r() < 0.5 ? 12 : 9
                dot(x + i, y, lit)
                if (x + i < w) sites?.push(x + i, y, c, lit)
              }
        }
        if (finials && r() < 0.5) {
          const mid = Math.floor(bw / 2)
          const tip = tops[mid] - Math.max(3, Math.round(bh * 0.18))
          for (let y = tip; y < tops[mid]; y++) dot(x + mid, y, c)
          dot(x + mid, tip, 9)
        }
        x += bw + gap
      }
    }
  }
  // Successive ridgelines have different roughness, light and tree cover.
  const profiles = [
    [0.65, 0.58, 0.62, 0.68, 0.6, 0.65, 0.7, 0.68, 0.63, 0.6, 0.69],
    [0.61, 0.67, 0.68, 0.65, 0.69, 0.71, 0.72, 0.65, 0.68, 0.64, 0.57],
    [0.64, 0.68, 0.72, 0.7, 0.74, 0.755, 0.71, 0.7, 0.66, 0.665, 0.64],
    [0.715, 0.7, 0.73, 0.764, 0.766, 0.775, 0.76, 0.74, 0.725, 0.74, 0.69],
    [0.7, 0.755, 0.77, 0.78, 0.79, 0.8, 0.79, 0.774, 0.762, 0.72, 0.735],
  ]
  if (world === 0)
    profiles.forEach((profile, k) => {
      const base = [8, 6, 5, 3, 2][k]
      const heights = Array.from({ length: w }, (_, x) => {
        const t = 10 - Math.abs(10 - ((((((x / w - 0.5) * 10) / stretch + 5) % 20) + 20) % 20)),
          i = Math.min(9, Math.floor(t))
        return Math.floor(
          h *
            lift(
              profile[i] +
                (profile[i + 1] - profile[i]) * (t - i) +
                ridge((x / w / stretch) * (10 + k * 2) + k * 73) *
                  rough *
                  [0.135, 0.12, 0.085, 0.05, 0.04][k],
            ),
        )
      })
      for (let x = 0; x < w; x++) {
        const top = heights[x]
        for (let y = top; y <= edge; y++) {
          const d = y - top
          let c = base
          if (k < 3) {
            const sx = x + Math.floor(d * 0.8)
            const slope = heights[Math.min(w - 1, sx + 2)] - heights[Math.max(0, sx - 3)]
            const lit = (slope > 0 ? 1 : 0) + ridge(sx * 0.042 + k * 44) * 2
            const snow = Math.max(0, (0.69 - y / h) * 12)
            if (lit + snow + rand() * 0.48 > 1.74 && d < h * 0.065) c += k === 0 ? 3 : 2
            else if (lit + rand() * 0.5 > 1.1 && d < h * 0.12) c++
            if (d > h * 0.046 && rand() > 0.56) c = base
            if (y / h > 0.735) c += 1
          } else if (y > edge - 4 && rand() < 0.28) c++
          dot(x, y, c)
        }
      }
      if (k >= 2 && forest) {
        for (let x = 0; x < w; x++) {
          const size = (2 + rand() * (k === 2 ? 4 : k === 3 ? 9 : 12)) * unit
          if (rand() > 0.2) pine(x, heights[x] + 1, size, base, base + 1)
        }
      }
    })
  if (world === 1) {
    // Broken mesas behind the slip faces. Each stratum has a slightly
    // different ledge and a warm rim on the sunward face.
    for (let x = 0; x < w; x++) {
      const u = x / w
      const far = h * lift(0.627 + ridge((8 * u) / stretch + seed) * rough * 0.095)
      for (let y = Math.floor(far); y < edge; y++) dot(x, y, y - far < 1 ? 9 : 5)
    }
    for (const [center, base, wide, tall] of [
      [0.85, 0.69, 0.059, 0.115],
      [0.7, 0.68, 0.028, 0.072],
      [0.12, 0.73, 0.042, 0.117],
      [0.245, 0.724, 0.081, 0.182],
      [0.332, 0.719, 0.022, 0.118],
    ]) {
      const cx = center + field(seed + center * 74) * 0.061
      const high = h * tall * elevation * rough
      const foot = h * lift(base)
      for (let y = Math.max(0, Math.floor(foot - high)); y < Math.max(foot, h * 0.79); y++) {
        const f = Math.min(1, 1 - (foot - y) / high)
        const ledge = field(y * 0.57) * 0.08 + (Math.floor(f * 12) % 5) * 0.026
        const span = w * wide * stretch * (0.31 + f * 0.17 + Math.pow(f, 5) * 0.94 + ledge)
        const start = w * cx - span,
          end = w * cx + span
        for (let x = Math.max(0, Math.floor(start)); x < Math.min(w, end); x++) {
          const t = (x - start) / (2 * span)
          if (f < 0.036 + field(x * 0.19) * 0.09 + (t < 0.17 ? 0.16 : 0)) continue
          const lit = t + field(x * 0.52) * 0.14 > 0.65 + 0.08 * Math.sin(f * 8)
          const strata = field(y * 0.38 + 0.013 * x) + field(x * 0.51) * 0.32
          dot(x, y, lit ? (strata > 0.29 ? 7 : 4) : strata > 0.12 ? 3 : 2)
        }
      }
    }
    for (let layer = 0; layer < 5; layer++) {
      for (let x = 0; x < w; x++) {
        const u = x / w
        const phase = (u * (7 + layer * 0.8)) / stretch + layer * 2.45 + seed
        const height = lift(
          0.68 +
            layer * 0.052 +
            rough * (0.038 * Math.sin(phase) + 0.012 * Math.cos(phase * 2.1) + ridge(phase) * 0.014),
        )
        const top = Math.floor(h * height)
        for (let y = Math.max(0, top); y < h; y++) {
          const d = (y - top) / h
          const ripple = Math.sin(phase * 2 + d * 170 + ridge(phase + 4) * 2.8)
          const sun = Math.cos(phase + d * 9) + 0.17 * ripple + 0.12 * field(x * 0.32 + y * 0.22)
          const bright = Math.max(2, 7 - layer)
          let c = sun > 0.13 ? bright : Math.max(1, bright - 3)
          if (d < 0.012 + 0.004 * ripple && sun > 0) c += 1
          if (ripple > 0.72 && rand() < 0.41) c++
          dot(x, y, y === top && sun > -0.35 ? 11 - layer : c)
        }
      }
    }
    if (!(flags & 128)) {
      // Keep the dry foreground continuous across the nominal waterline.
      city()
      return
    }
  }
  if (world === 2) city()
  if (world === 2) {
    // A stepped waterfront tower makes extreme width settings easy to see.
    const center = Math.floor(w * (0.56 + field(seed * 13) * 0.37))
    const span = Math.min(Math.floor(w * 0.85), Math.max(5, Math.round(w * 0.045 * stretch)))
    const high = Math.min(
      Math.floor(edge * 0.93),
      Math.floor(h * (0.192 + field(seed) * 0.05) * elevation * rough),
    )
    const tip = edge - high
    for (let y = tip - 7; y < edge; y++) {
      if (y < tip) {
        dot(center, y, y === tip - 7 ? 15 : 9)
        continue
      }
      const t = (y - tip) / high
      const half = Math.round(span * (t < 0.08 ? 0.21 : t < 0.18 ? 0.4 : 0.5))
      bar(center - half, y, half * 2 + 1, 2)
      dot(center - half, y, 10)
      dot(center + half, y, 6)
      if (y === tip || y === tip + Math.ceil(high * 0.18)) bar(center - half, y, half * 2, 12)
      else if (y % 3 === 0)
        for (let k = 1; k < half * 2 - 1; k += 3)
          if (rand() > 0.25) {
            const lit = rand() > 0.75 ? 12 : 6
            bar(center - half + k, y, 2, lit)
            for (let j = 0; j < 2; j++)
              if (center - half + k + j >= 0 && center - half + k + j < w) sites?.push(center - half + k + j, y, 2, lit)
          }
    }
  }
  if (world === 3) {
    for (let x = 0; x < w; x++) {
      const u = x / w
      const d = Math.max(0, Math.abs(u - 0.55) / stretch - 0.048)
      const cone = 0.586 + 0.63 * d * rough + ridge(u * 18) * 0.033
      const top = Math.floor(h * lift(Math.min(cone, 0.695 + ridge(u * 11) * 0.155)))
      for (let y = top; y < edge; y++) {
        const flow = Math.abs(field(x * 0.12 + y * 0.035 + field(y * 0.23) * 0.51))
        const hot = flow < 0.045 && y / h - lift(cone) < 0.014 && d < 0.155
        dot(x, y, hot ? 12 : y - top < 2 ? 7 : Math.floor(2 + flow * 6))
      }
    }
    for (let i = 0; i < Math.floor(w * 0.45); i++) {
      const t = rand()
      dot(
        w * (0.55 + (rand() - 0.5) * (0.105 + t * 0.2)),
        h * (lift(0.575) - t * 0.085),
        rand() > 0.3 ? 9 : 13,
      )
    }
  }
  if (!built) city()
  if (flags & 128) {
    // Still water, with narrow broken bands of reflected light.
    for (let y = edge; y < h; y++) {
      const depth = (y - edge) / (h - edge)
      const shift = rand() * 6 - 3
      for (let x = 0; x < w; x++) {
        const rx = Math.max(
          0,
          Math.min(w - 1, Math.floor(x + shift * depth + field(x * 0.08 + y * 71) * 10 * depth)),
        )
        const ry = Math.floor(edge - 2 - (y - edge) * 0.78 + rand() * 2)
        const reflection = mem[ry * w + rx]
        const glint = Math.max(0, 1 - Math.abs(x / w - 0.5) * 3)
        const c = Math.min(
          10,
          Math.floor(reflection * 0.62 + 2 + glint * 2 - depth * 3 + field(x * 0.04 + y * 7) * 2),
        )
        dot(x, y, Math.max(1, c))
      }
      for (let i = 0; i < w / 8; i++) {
        const x = rand() * w
        const glint = Math.max(0, 1 - Math.abs(x / w - 0.5) * 4)
        bar(
          x,
          y,
          rand() * w * 0.038,
          rand() < glint * 0.55 ? Math.floor(8 + rand() * 4 - depth * 3) : Math.floor(rand() * 4 + 2),
        )
      }
    }
  } else {
    for (let x = 0; x < w; x++) {
      for (let y = edge; y < h; y++) {
        const depth = (y - edge) / (h - edge)
        const v = depth * 9 + Math.sin((x / w) * 9 + depth * 3) + ridge((x / w) * 16 + y * 0.1)
        dot(x, y, Math.max(1, Math.floor(7 - depth * 4 + (v % 3 < 1 ? 1 : -1))))
      }
    }
  }
  // Rocky shores and foreground silhouettes frame the opening over the lake.
  for (const sign of [-1, 1]) {
    const shore = sign === -1 ? 0.32 : 0.265
    const X = (u: number) => Math.floor((sign === -1 ? u : 1 - u) * w)
    const floor = (u: number) =>
      Math.floor(h * (0.8 + (0.075 * u) / shore + 0.037 * ridge(u * 26 + sign * 63)))
    for (let x = 0; x < w * shore; x++) {
      const u = x / w,
        sx = X(u),
        sy = floor(u)
      for (let j = sy; j < 0.875 * h; j++) dot(sx, j, 24)
      if (forest && x % 2 === 0) pine(sx, sy + 3, (1 - u / shore) * unit * (7 + rand() * 35) + 2, 24, 25)
      bar(sx, 0.875 * h + rand() * 2, rand() * 7, 24)
    }
    for (let x = 0; x < w * 0.435; x++) {
      const u = x / w,
        sx = X(u)
      const y = Math.floor(h * (0.845 + (0.19 * u) / 0.435 + 0.05 * ridge(u * 15 + sign * 77)))
      for (let j = y; j < h; j++) dot(sx, j, j < y + rand() * 4 ? 24 : 0)
      if (forest && u < 0.34 && rand() < 0.12)
        pine(sx, y + 4, (1 - u / 0.34) * unit * (12 + rand() * 58) + 2, 0, 24)
      if (rand() < 0.62) bar(sx, y - rand() * 2, rand() * 4, 0)
    }
  }
}
