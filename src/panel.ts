import { random } from './landscape.ts'

const randomValue = random(7321)
const table = Float32Array.from({ length: 65536 }, randomValue)
export const sample = (n: number) => table[(Math.imul(n, 4241) ^ (n >>> 5)) & 65535]

// Screen-local subpixel charge. A defect is fixed to a physical LCD cell.
// The scan controller's frame counter clocks all of the recovery deadlines.
export class Panel {
  pitch = 6
  cols = 0
  rows = 0
  deadlines = new Uint32Array()
  lastRepair = 0
  duration = 1.85

  resize(w: number, h: number) {
    const pitch = Math.min(10, Math.max(6, Math.ceil(Math.min(w, h) / 105)))
    const cols = Math.ceil(w / pitch),
      rows = Math.ceil(h / pitch)
    const next = new Uint32Array(cols * rows * 3)
    if (this.cols && this.rows) {
      for (let y = 0; y < rows; y++)
        for (let x = 0; x < cols; x++) {
          const orig =
            3 * (Math.floor((y * this.rows) / rows) * this.cols + Math.floor((x * this.cols) / cols))
          next.set(this.deadlines.subarray(orig, orig + 3), 3 * (y * cols + x))
        }
    }
    this.cols = cols
    this.rows = rows
    this.pitch = pitch
    this.deadlines = next
  }
  damage(x: number, y: number, radius: number, frame: number) {
    const { cols, rows, deadlines, pitch } = this
    for (
      let j = Math.max(0, Math.floor((y - radius) / pitch));
      j < Math.min(rows, (y + radius) / pitch);
      j++
    ) {
      for (
        let i = Math.max(0, Math.floor((x - radius) / pitch));
        i < Math.min(cols, (x + radius) / pitch);
        i++
      ) {
        const dist = Math.hypot((i + 0.5) * pitch - x, (j + 0.5) * pitch - y) / radius
        if (dist >= 1) continue
        const k = (j * cols + i) * 3
        for (let c = 0; c < 3; c++) {
          const n = sample(k + c)
          if (dist > 0.27 + n * 0.73) continue
          const repair = frame + Math.floor(28 + (1 - dist) * (172 + 222 * sample(k + c + 8171)))
          deadlines[k + c] = Math.max(deadlines[k + c], repair)
          this.lastRepair = Math.max(this.lastRepair, repair)
        }
      }
    }
  }
  clear() {
    this.lastRepair = 0
    this.deadlines.fill(0)
  }
}
