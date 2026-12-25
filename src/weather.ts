import { horizontalScale, verticalScale, random } from './landscape.ts'
import { M } from './machine.ts'

const rand = random(507)
const grains = Array.from({ length: 420 }, () => [rand(), rand(), rand(), rand()])

export function weather(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  s: number,
  time: number,
  r: Uint8Array,
  ink: string[],
) {
  const world = r[M.world] & 3
  if (world !== 1 && world !== 3) return
  ctx.save()
  const seed = r[M.seed]
  ctx.scale(s, s)
  const nx = w / s,
    ny = h / s
  if (world === 1) {
    // Dust travels in bands at different depths, with gusts shearing
    // individual grains away from the ridgeline. A band is a hundred or so
    // thin columns, blended in memory because a gradient stroke for each
    // took most of the frame.
    const [red, green, blue] = ink[8].match(/\d+/g)!.map(Number)
    const image = ctx.getImageData(0, 0, w, h),
      d = image.data
    const reach = ny * 0.057 * s
    for (let layer = 0; layer < 4; layer++) {
      const drift = time * (0.53 + layer * 0.13) + seed
      for (let x = 0; x < nx; x += 2) {
        const phase = (x / nx) * 7 - drift + layer * 3
        const y = ny * (0.589 + layer * 0.068 + 0.026 * Math.sin(phase) + 0.014 * Math.sin(phase * 2.7))
        const strength = 0.085 + 0.064 * Math.sin(phase * 1.2)
        const right = Math.min(w, (x + 2) * s)
        for (let j = -Math.round(reach); j + 0.5 < reach; j++) {
          // Up from clear black to the ink, then back down.
          const t = (j + 0.5) / reach
          const fade = t < 0.1 ? (1 + t) / 1.1 : (1 - t) / 0.9
          const alpha = strength * fade
          const row = (Math.floor(y) * s + j) * w
          for (let o = (row + x * s) * 4; o < (row + right) * 4; o += 4) {
            d[o] += alpha * (fade * red - d[o])
            d[o + 1] += alpha * (fade * green - d[o + 1])
            d[o + 2] += alpha * (fade * blue - d[o + 2])
          }
        }
      }
    }
    ctx.putImageData(image, 0, 0)
    for (const [u, v, a, b] of grains) {
      const x = (u + time * (0.07 + a * 0.24)) % 1
      const y = 0.51 + v * 0.37 + 0.029 * Math.sin(x * 12 - time * 1.1 + a * 5)
      ctx.globalAlpha = (0.09 + b ** 3 * 0.5) * (0.7 + 0.3 * Math.cos(3 * time + u * 94))
      ctx.fillStyle = ink[b > 0.6 ? 22 : 8]
      ctx.fillRect(
        Math.floor(x * nx),
        Math.floor(y * ny),
        1 + Math.floor(a ** 5 * 6),
        b > 0.85 ? 0.8 : 0.42,
      )
    }
  } else {
    const scale = verticalScale(r[M.height]),
      stretch = horizontalScale(r[M.width])
    const rim = 0.79 - (0.79 - 0.588) * scale
    const glow = ctx.createRadialGradient(nx * 0.55, ny * rim, 0, nx * 0.55, ny * rim, ny * 0.16)
    glow.addColorStop(0, ink[9])
    glow.addColorStop(1, 'transparent')
    ctx.fillStyle = glow
    ctx.globalAlpha = 0.47 + 0.09 * Math.sin(time * 3)
    ctx.fillRect(0, 0, nx, ny)
    // Flow follows fixed channels, with bright pulses travelling downhill.
    for (let branch = 0; branch < 5; branch++) {
      const side = branch % 2 ? 1 : -1
      const offset = (branch - 2) * 0.016
      const length = 0.79 - rim
      for (let y = Math.max(0, Math.floor(ny * rim)); y < ny * 0.79; y++) {
        const t = (y / ny - rim) / length
        const phase = branch * 17 + seed
        const spread = side * t * (branch === 2 ? 0.034 : 0.084 + branch * 0.022)
        const noise = 0.011 * Math.sin(phase + t * 14) + 0.004 * Math.sin(t * 47 + phase)
        const x = Math.floor((0.55 + (offset + spread + noise) * stretch) * nx)
        const heat =
          Math.cos(t * 18 - time * (2.5 + branch * 0.3) + phase) + 0.42 * Math.sin(t * 51 - time * 8)
        const width = branch === 2 ? 2 : 1
        ctx.globalAlpha = 0.43
        ctx.fillStyle = ink[6]
        ctx.fillRect(x - 1, y, width + 2, 1.1)
        ctx.globalAlpha = 0.9
        ctx.fillStyle = ink[heat > 1 ? 23 : heat > 0.27 ? 11 : heat > -0.55 ? 8 : 6]
        ctx.fillRect(x, y, width, 1.1)
      }
    }
    for (let i = 0; i < 72; i++) {
      const [u, v, a, b] = grains[i]
      const age = (time * (0.21 + a * 0.35) + u) % 1
      const x = 0.55 + (v - 0.5) * (0.07 + age * 0.23) + 0.013 * Math.sin(time + v * 20)
      ctx.globalAlpha = (1 - age) ** 1.4
      ctx.fillStyle = ink[b > 0.62 ? 13 : 8]
      ctx.fillRect(Math.floor(x * nx), Math.floor((rim - age * (0.07 + 0.13 * b)) * ny), 1, 1)
    }
  }
  ctx.restore()
}
