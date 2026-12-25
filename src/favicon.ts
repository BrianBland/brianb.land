import { M, Machine } from './machine.ts'
import type { Daylight } from './environment.ts'

const SIZE = 16,
  SCALE = 2

/**
 * The browser tab as a third display. The firmware draws a 16 × 16 image of
 * palette indices at M.icon; this panel shows it with the LCD's graded
 * palette, so its sky follows the scene, the weather and the hour. By day it
 * takes the same pale wash the LCD's sky does, and it dims with the LCD when
 * the regulator sags. Bit 7 marks a clear pixel.
 */
export class Favicon {
  private canvas = document.createElement('canvas')
  private link: HTMLLinkElement | null = document.querySelector('link[rel~="icon"]')
  private drawn = -1
  private palette = new Uint8Array(96)
  private light = -1
  private last = -Infinity
  constructor(private machine: Machine) {
    this.canvas.width = this.canvas.height = SIZE * SCALE
  }
  /** Repaint when the icon, the palette or the daylight changed, a few times a second at most. */
  update(time: number, palette: Uint8Array, day: Daylight | null, brightness = 1) {
    if (!this.link || time - this.last < 0.2) return
    // The page's own icon stays until the firmware has drawn this one, down to
    // its last pixel, and the LCD has mixed the colours.
    if (this.drawn < 0 && !(day && this.machine.ram[M.icon + SIZE * SIZE - 1])) return
    const light =
      (day ? Math.round(day.light * 32) * 64 + Math.round(day.rain * 32) : 0) + Math.round(brightness * 32) * 4096
    const same =
      this.drawn === this.machine.iconRevision && light === this.light && palette.every((v, i) => v === this.palette[i])
    if (same) return
    this.last = time
    this.drawn = this.machine.iconRevision
    this.light = light
    this.palette.set(palette)
    // Kept in memory: reading a GPU canvas back for toDataURL stalls the page.
    const ctx = this.canvas.getContext('2d', { willReadFrequently: true })!
    const image = ctx.createImageData(SIZE * SCALE, SIZE * SCALE)
    const r = this.machine.ram
    // The LCD's daytime wash runs from colour 9 overhead to 13 at the horizon,
    // or 3 to 9 through Caldera's ash.
    const amount = day ? day.light * (0.5 - 0.2 * day.rain) : 0
    const [top, bottom] = day?.smoke ? [3, 9] : [9, 13]
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        const c = r[M.icon + y * SIZE + x]
        if (c & 0x80) continue
        const k = (c & 31) * 3
        let rgb = [palette[k], palette[k + 1], palette[k + 2]]
        if (amount && (c & 31) < 16) {
          const t = y / (SIZE - 1)
          rgb = rgb.map((v, j) => {
            const wash = palette[top * 3 + j] * (1 - t) + palette[bottom * 3 + j] * t
            return Math.round(v * (1 - amount) + wash * amount)
          })
        }
        if (brightness < 1) rgb = rgb.map((v) => Math.round(v * brightness))
        for (let dy = 0; dy < SCALE; dy++)
          for (let dx = 0; dx < SCALE; dx++) {
            const i = ((y * SCALE + dy) * SIZE * SCALE + x * SCALE + dx) * 4
            image.data.set([rgb[0], rgb[1], rgb[2], 255], i)
          }
      }
    ctx.putImageData(image, 0, 0)
    this.link.type = 'image/png'
    this.link.href = this.canvas.toDataURL()
  }
}
