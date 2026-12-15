import { M, type Machine } from './machine.ts'
import { canvas } from './display.ts'

const width = 128,
  height = 72
// RGB332 scanout. A CPU write owns that pixel until the next clean sweep,
// even while the rest of the camera keeps sampling the live board.
export class Feedback {
  image = canvas()
  stamps = new Uint32Array(width * height)
  clock = 0
  previous = -1
  strength = 0
  last = 0
  checksum = 0
  constructor(machine: Machine) {
    this.image.width = width
    this.image.height = height
    machine.onMirrorWrite = (i, value) => {
      this.stamps[i] = this.clock + 2400
      this.strength = 1
      this.checksum = (this.checksum * 31 + i + value) & 255
      this.previous = -1
    }
  }
  /** Whether the camera takes a picture on this frame. */
  due(time: number) {
    return Math.floor(time * 10) !== this.previous
  }
  draw(
    target: CanvasRenderingContext2D,
    r: Uint8Array,
    time: number,
    frozen: boolean,
    editing: boolean,
    still: boolean,
    // What the camera sees: the board, unless a copy in memory is handy.
    source: HTMLCanvasElement = target.canvas,
  ) {
    const dt = Math.min(100, time * 1000 - this.last)
    this.last = time * 1000
    if (!editing && !frozen) {
      this.clock += Math.max(0, Math.round(dt))
      this.strength = Math.max(0, this.strength - dt / 2400)
    }
    const board = target.canvas
    const portrait = board.width < board.height
    const scale = Math.min(
      width / (portrait ? board.height : board.width),
      height / (portrait ? board.width : board.height),
    )
    if (this.due(time)) {
      this.previous = Math.floor(time * 10)
      const ctx = this.image.getContext('2d', { willReadFrequently: true })!
      if (!frozen) {
        ctx.save()
        ctx.fillStyle = '#02080f'
        ctx.fillRect(0, 0, width, height)
        ctx.imageSmoothingQuality = 'high'
        ctx.translate(width / 2, height / 2)
        if (portrait) ctx.rotate(-Math.PI / 2)
        ctx.scale(scale, scale)
        ctx.drawImage(source, -board.width / 2, -board.height / 2)
        ctx.restore()
      }
      const image = ctx.getImageData(0, 0, width, height),
        data = image.data
      for (let i = 0; i < width * height; i++) {
        const j = i * 4
        if (!frozen && this.stamps[i] <= this.clock) {
          const red = Math.min(7, Math.round(data[j] / 19))
          const green = Math.min(7, Math.round(data[j + 1] / 19))
          const blue = Math.min(3, Math.round(data[j + 2] / 43))
          r[M.mirror + i] = (red << 5) | (green << 2) | blue
        }
        const c = r[M.mirror + i]
        data[j] = (c >> 5) * 36
        data[j + 1] = ((c >> 2) & 7) * 36
        data[j + 2] = (c & 3) * 85
        data[j + 3] = 255
      }
      ctx.putImageData(image, 0, 0)
    }
    if (!this.strength) return
    // Apply the inverse camera transform to feed corrupted RAM back across
    // the entire board. Keep hit testing and the contact reticle undistorted.
    // The camera works in device pixels: undo the board's CSS transform.
    target.save()
    target.setTransform(1, 0, 0, 1, 0, 0)
    target.translate(board.width / 2, board.height / 2)
    target.scale(1 / scale, 1 / scale)
    if (portrait) target.rotate(Math.PI / 2)
    target.translate(-width / 2, -height / 2)
    target.imageSmoothingEnabled = false
    target.globalAlpha = 0.76 * this.strength
    target.drawImage(this.image, 0, 0)
    if (!still) {
      for (let j = 0; j < 12; j++) {
        const row = (this.checksum + j * 17 + Math.floor(time * 6)) % 70
        const data = r[M.mirror + row * 128 + ((j * 7 + this.checksum) % 128)]
        const offset = ((data % 19) - 9) * this.strength
        target.globalAlpha = this.strength * 0.68
        target.drawImage(this.image, 0, row, 128, 2, offset, row, 128, 2)
      }
    }
    target.restore()
  }
}
