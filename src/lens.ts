// Inverse projection of a clamped membrane under a point load. At the
// boundary both displacement and slope vanish, so the image joins cleanly.
export function magnification(q: number, force: number) {
  return 1 + force * 0.94 * Math.max(0, 1 - q * q) ** 2
}

export function bend(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  cx: number,
  cy: number,
  radius: number,
  force: number,
  pitch: number,
  layout: number,
) {
  const stripe = layout & 1
  const left = Math.max(0, Math.floor(cx - radius)),
    top = Math.max(0, Math.floor(cy - radius))
  const w = Math.min(source.width, Math.ceil(cx + radius)) - left,
    h = Math.min(source.height, Math.ceil(cy + radius)) - top
  if (w <= 0 || h <= 0) return
  const original = source.getContext('2d')!.getImageData(left, top, w, h).data
  const patch = ctx.createImageData(w, h)
  const out = patch.data
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = (y * w + x) * 4
      const dx = x + left - cx,
        dy = y + top - cy
      const q2 = (dx * dx + dy * dy) / (radius * radius)
      if (q2 >= 1) {
        out[k] = original[k]
        out[k + 1] = original[k + 1]
        out[k + 2] = original[k + 2]
        out[k + 3] = 255
        continue
      }
      const q = Math.sqrt(q2)
      const warp = magnification(q, force) - 1
      const sx = x + dx * warp,
        sy = y + dy * warp
      // The changing normal turns a broad reflection into a tight crescent.
      const slope = force * 2.6 * q * (1 - q2)
      const light = (dx * 0.56 + dy * 0.83) / Math.max(1, q * radius)
      const specular =
        Math.max(0, light) ** 3 * slope * (0.32 + 1.1 * Math.exp(-((q - 0.75) ** 2) * 155))
      const shade = 1 + slope * (light * 0.46 - 0.32)
      const fringe = force * 0.12 * (1 - q2) ** 2
      const strain = Math.min(1, Math.max(0, (0.63 - q) * 3.7)) * force
      for (let c = 0; c < 3; c++) {
        const u = Math.min(w - 1, Math.max(0, Math.round(sx + dx * fringe * (c - 1))))
        const v = Math.min(h - 1, Math.max(0, Math.round(sy + dy * fringe * (c - 1))))
        const ink = original[(v * w + u) * 4 + c]
        const channel = layout & 2 ? 2 - c : c
        const fx =
          (((sx + left) / pitch) % 1) -
          (stripe ? (channel + 0.5) / 3 : channel === 0 ? 0.255 : channel === 1 ? 0.72 : 0.49)
        const fy = (((sy + top) / pitch) % 1) - (stripe ? 0.5 : channel === 2 ? 0.72 : 0.27)
        const emitter = Math.max(
          0,
          1 - (stripe ? fx * fx * 38 + fy * fy * 3.4 : (fx * fx + fy * fy) * 14),
        )
        out[k + c] =
          ink * shade * (1 - strain * 0.78) +
          specular * (c === 0 ? 78 : 120) +
          strain * emitter * (ink + 140)
      }
      out[k + 3] = 255
    }
  ctx.putImageData(patch, left, top)
}
