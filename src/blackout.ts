import { sample } from './panel.ts'

const clamp = (n: number) => Math.max(0, Math.min(1, n))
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

// Arrival time of a liquid-crystal bleed. The coarse lobes stay connected
// to the pressure point. Fine fingers follow the panel's electrode tracks.
export function bleed(w: number, h: number, cx: number, cy: number) {
  const field = new Float32Array(w * h)
  const reach = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy))
  const scale = Math.min(w, h)
  let last = 0
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = x / scale,
        v = y / scale
      const distance = Math.hypot(x - cx, y - cy) / reach
      const distortion =
        noise(u * 5, v * 5) * 0.28 +
        noise(u * 13, v * 13) * 0.11 +
        noise(u * 32, v * 32) * 0.05 +
        noise(u * 116, v * 8) * 0.047 +
        sample(x + 512) * 0.012
      const arrival = distance + Math.min(1, distance * 4) * distortion
      field[y * w + x] = arrival
      last = Math.max(last, field[y * w + x])
    }
  for (let k = 0; k < field.length; k++) field[k] /= last || 1
  return field
}

const fringe = [
  [3, 2, 10],
  [13, 7, 32],
  [46, 23, 76],
  [113, 44, 111],
  [213, 92, 111],
  [250, 179, 100],
  [139, 244, 200],
  [49, 172, 201],
  [35, 44, 99],
  [13, 9, 36],
  [12, 19, 46],
  [48, 122, 122],
]
export class Blackout {
  private panel?: HTMLCanvasElement
  layer = document.createElement('canvas')
  image?: ImageData
  field = new Float32Array(0)
  reset() {
    this.panel = undefined
    this.image = undefined
  }
  draw(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, still: boolean) {
    const { width, height } = ctx.canvas
    // Latch the last damaged frame, including every missing subpixel. The
    // board underneath stays live while the remaining LCD cells go dark.
    if (!this.panel) {
      this.panel = document.createElement('canvas')
      this.panel.width = width
      this.panel.height = height
      this.panel.getContext('2d')!.drawImage(ctx.canvas, 0, 0)
    }
    ctx.clearRect(0, 0, width, height)
    ctx.globalAlpha = still ? 1 - t : 1
    ctx.drawImage(this.panel, 0, 0, width, height)
    ctx.globalAlpha = 1
    if (still) return
    const pitch = Math.max(2, Math.ceil(Math.max(width, height) / 630))
    const w = Math.ceil(width / pitch),
      h = Math.ceil(height / pitch)
    // The upper half holds the fluid fringe, the lower half the loss of
    // opacity that follows it. Both propagate along the same electrode field.
    if (!this.image || this.layer.width !== w || this.layer.height !== 2 * h) {
      this.layer.width = w
      this.layer.height = h * 2
      this.image = new ImageData(w, h * 2)
      this.field = bleed(w, h, x * w, y * h)
    }
    const ink = this.image.data
    const front = 1.12 * (t / 0.78) ** 1.25
    const release = (t - 0.16) * 1.31
    for (let i = 0; i < this.field.length; i++) {
      const gap = this.field[i] - front
      const k = i * 4
      ink[k + 3 + this.field.length * 4] = 255 * clamp((release - this.field[i]) * 14)
      if (gap < -0.044) {
        ink[k] = 2
        ink[k + 1] = 5
        ink[k + 2] = 9
        ink[k + 3] = 255
      } else if (gap > 0.029) ink[k + 3] = 0
      else {
        const phase = clamp((gap + 0.044) / 0.073)
        const color = fringe[Math.floor(phase * 11.99)]
        ink[k] = color[0]
        ink[k + 1] = color[1]
        ink[k + 2] = color[2]
        ink[k + 3] = 255 * clamp((1 - phase) * 2.4)
      }
    }
    this.layer.getContext('2d')!.putImageData(this.image, 0, 0)
    ctx.save()
    ctx.globalCompositeOperation = 'source-atop'
    ctx.drawImage(this.layer, 0, 0, w, h, 0, 0, width, height)
    ctx.globalCompositeOperation = 'destination-out'
    ctx.drawImage(this.layer, 0, h, w, h, 0, 0, width, height)
    ctx.restore()
  }
}
