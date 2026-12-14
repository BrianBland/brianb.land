import { M, colors } from './machine.ts'

const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const encode = (v: number) =>
  Math.round(255 * Math.max(0, Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)))

export function toLab(red: number, green: number, blue: number) {
  const r = linear(red / 255),
    g = linear(green / 255),
    b = linear(blue / 255)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}
export function fromLab(L: number, a: number, b: number) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    encode(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    encode(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    encode(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ]
}

// Keep a single editable palette. Each display mode grades the shadows and
// highlights around its own midtone hue. One turn is exactly 256 steps.
// Gamma above 1 sinks the shadows toward black.
const grades = [
  { shadow: 0, highlight: 0, chroma: 1, lift: 0, gamma: 1 },
  { shadow: -123, highlight: 86, chroma: 1.98, lift: 0.72, gamma: 1 },
  { shadow: -105, highlight: 99, chroma: 1.87, lift: 0.38, gamma: 1 },
  { shadow: -96, highlight: 109, chroma: 2.75, lift: -0.12, gamma: 1.2 },
]
export function gradedPalette(r: Uint8Array, world = r[M.world] & 3) {
  const output = r.slice(M.palette, M.palette + 96)
  const rotation = (r[M.hue + world] * 360) / 256
  if (!world && !rotation) return output
  const grade = grades[world]
  for (let i = 0; i < colors.length; i++) {
    // The terminal stays phosphor green in every scene.
    if (i === 16 || i === 17) continue
    const k = i * 3
    const [L, a, b] = toLab(output[k], output[k + 1], output[k + 2])
    const curve =
      L < 0.5 ? grade.shadow * Math.min(1, (0.5 - L) * 2.65) : grade.highlight * (L - 0.5) * 2
    const angle = ((rotation + curve) * Math.PI) / 180
    const cos = Math.cos(angle) * grade.chroma,
      sin = Math.sin(angle) * grade.chroma
    const lit = L + grade.lift * L * (1 - L)
    output.set(fromLab(lit ** grade.gamma, a * cos - b * sin, a * sin + b * cos), k)
  }
  return output
}
export function cssColors(bytes: Uint8Array) {
  return colors.map(
    (_, i) => 'rgb(' + bytes[i * 3] + ',' + bytes[i * 3 + 1] + ',' + bytes[i * 3 + 2] + ')',
  )
}
