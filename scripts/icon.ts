// Static copies of the favicon for crawlers, bookmarks and home screens: the
// firmware boots, draws its icon into RAM, and this renders it at night in
// Alpine, the machine's own first frame.
import { deflateSync } from 'node:zlib'
import { M, Machine } from '../src/machine.ts'
import { gradedPalette } from '../src/palette.ts'

const SIZE = 16

function pixels() {
  const m = new Machine()
  for (let i = 0; i < 4; i++) m.frame()
  if (m.fault) throw new Error('Firmware fault drawing the icon: ' + m.fault)
  const palette = gradedPalette(m.ram)
  const icon = m.ram.slice(M.icon, M.icon + SIZE * SIZE)
  /** RGB for a pixel, or null where it is clear. */
  return (x: number, y: number) => {
    const c = icon[y * SIZE + x]
    if (c & 0x80) return null
    const k = (c & 31) * 3
    return [palette[k], palette[k + 1], palette[k + 2]] as const
  }
}

const hex = (rgb: readonly number[]) => '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('')

export function iconSvg() {
  const at = pixels()
  const rects: string[] = []
  // One rect per horizontal run of a colour.
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; ) {
      const rgb = at(x, y)
      let end = x + 1
      while (end < SIZE && String(at(end, y)) === String(rgb)) end++
      if (rgb) rects.push(`<rect x="${x}" y="${y}" width="${end - x}" height="1" fill="${hex(rgb)}"/>`)
      x = end
    }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges">${rects.join('')}</svg>\n`
}

/** A PNG of the icon at a given size. Opaque fills clear pixels with the nearest row's sky. */
export function iconPng(size: number, opaque = false) {
  const at = pixels()
  const rows: Buffer[] = []
  for (let y = 0; y < size; y++) {
    const row = Buffer.alloc(1 + size * 4)
    for (let x = 0; x < size; x++) {
      const px = Math.floor((x * SIZE) / size),
        py = Math.floor((y * SIZE) / size)
      let rgb = at(px, py)
      if (!rgb && opaque) rgb = at(SIZE >> 1, py)
      if (rgb) row.set([rgb[0], rgb[1], rgb[2], 255], 1 + x * 4)
    }
    rows.push(row)
  }
  const chunk = (type: string, data: Buffer) => {
    const out = Buffer.alloc(12 + data.length)
    out.writeUInt32BE(data.length, 0)
    out.write(type, 4, 'ascii')
    data.copy(out, 8)
    out.writeUInt32BE(crc(out.subarray(4, 8 + data.length)), 8 + data.length)
    return out
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0)
  header.writeUInt32BE(size, 4)
  header.set([8, 6, 0, 0, 0], 8) // 8-bit RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

/** favicon.ico holding one PNG, which every browser that asks for it accepts. */
export function iconIco(size = 32) {
  const png = iconPng(size)
  const head = Buffer.alloc(22)
  head.writeUInt16LE(1, 2) // icon
  head.writeUInt16LE(1, 4) // one image
  head.set([size & 255, size & 255, 0, 0], 6)
  head.writeUInt16LE(1, 10) // planes
  head.writeUInt16LE(32, 12) // bits per pixel
  head.writeUInt32LE(png.length, 14)
  head.writeUInt32LE(22, 18)
  return Buffer.concat([head, png])
}

const table = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc(data: Uint8Array) {
  let c = 0xffffffff
  for (const b of data) c = table[(c ^ b) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
