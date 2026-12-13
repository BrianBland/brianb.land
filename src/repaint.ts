import { random } from './landscape.ts'

// A low-resolution copy of the outgoing scenery sits under the terminal.
// Scan times are staggered by column and then by pixel within the column.
export class Repaint {
  layer = document.createElement('canvas')
  ctx = this.layer.getContext('2d', { willReadFrequently: true })!
  previous?: ImageData
  mask?: ImageData
  order = new Float32Array()
  elapsed = 0
  duration = 0
  get active() {
    return this.elapsed < this.duration
  }
  start(w: number, h: number, scene?: HTMLCanvasElement, seed = 0) {
    this.layer.width = w
    this.layer.height = h
    const rng = random(seed + 738)
    this.elapsed = 0
    this.duration = scene ? 2.35 : 1.84
    if (scene) this.ctx.drawImage(scene, 0, 0, w, h)
    else {
      this.ctx.fillStyle = '#04090e'
      this.ctx.fillRect(0, 0, w, h)
    }
    this.previous = this.ctx.getImageData(0, 0, w, h)
    this.mask = this.ctx.createImageData(w, h)
    this.order = new Float32Array(w * h)
    for (let x = 0; x < w; x++) {
      const u = x / w
      const edge = Math.abs(u - 0.5) * 0.68
      const delay = rng() * 0.069 + 0.037 * Math.sin(u * 17 + seed)
      for (let y = 0; y < h; y++) {
        const v = y / h
        const sweep = scene
          ? 0.69 * (seed & 1 ? u : 1 - u) + 0.12 * (1 - v) + 0.059 * Math.sin(v * 8 + seed)
          : edge + 0.66 * Math.abs(v - 0.74)
        this.order[x + y * w] = Math.max(0, (0.02 + sweep + delay + rng() ** 4 * 0.125) * 0.94)
      }
    }
  }
  draw(target: CanvasRenderingContext2D, w: number, h: number) {
    if (!this.active || !this.previous || !this.mask) return
    const p = this.elapsed / this.duration
    const progress = p * (1.15 + 0.12 * Math.sin(p * Math.PI)) - 0.03
    const from = this.previous.data,
      out = this.mask.data
    for (let i = 0; i < this.order.length; i++) {
      const k = i * 4,
        d = progress - this.order[i]
      if (d < 0) {
        out[k] = from[k]
        out[k + 1] = from[k + 1]
        out[k + 2] = from[k + 2]
        out[k + 3] = 255
      } else if (d < 0.034) {
        out[k] = 117
        out[k + 1] = 255
        out[k + 2] = 208
        out[k + 3] = (1 - d / 0.034) ** 2 * (i % 7 === 0 ? 210 : 75)
      } else out[k + 3] = 0
    }
    this.ctx.putImageData(this.mask, 0, 0)
    target.imageSmoothingEnabled = false
    target.drawImage(this.layer, 0, 0, w, h)
  }
}
