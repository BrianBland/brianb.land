import { random } from './landscape.ts'
import { chips, chipX, CHIP_W } from './memory.ts'
import type { Part } from './board.ts'
import { pixel, text } from './pixel.ts'
type Surface = CanvasRenderingContext2D
/** Silkscreen: whole pixels on the pixel-art board, type otherwise. */
const write = (ctx: Surface, s: string, x: number, y: number) =>
  pixel.on ? text(ctx, s, x, y) : ctx.fillText(s, x, y)
const metal = ['#736344', '#ffe6ac', '#a77d49', '#594023', '#ffc568']
const graphite = ['#475259', '#1b292e', '#121c23', '#0a1015']
function gradient(ctx: Surface, x: number, y: number, w: number, h: number, stops: string[]) {
  const g = ctx.createLinearGradient(x, y, x + w, y + h)
  stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c))
  return g
}
function plate(
  ctx: Surface,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  colors: string[],
  depth = 3,
) {
  ctx.fillStyle = gradient(ctx, x, y, w * 0.28, h, colors)
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.fill()
  ctx.fillStyle = gradient(ctx, x, y, w, h, ['#213039', '#111b21', '#091117'])
  ctx.beginPath()
  ctx.roundRect(x + depth, y + depth, w - depth * 2, h - depth * 2, r * 0.7)
  ctx.fill()
}
function pins(ctx: Surface, len: number, n: number) {
  const step = len / n
  ctx.fillStyle = gradient(ctx, 0, -15, 0, 17, metal)
  for (let i = 1; i < n; i++) ctx.fillRect(i * step - step * 0.25, -13, step * 0.54, 15)
}
function die(ctx: Surface, w: number) {
  const rng = random(834)
  for (let i = 0; i < 4; i++) {
    ctx.save()
    ctx.translate(i === 1 || i === 2 ? w : 0, i > 1 ? w : 0)
    ctx.rotate((i * Math.PI) / 2)
    pins(ctx, w, Math.round(w / 7))
    ctx.restore()
  }
  plate(ctx, 0, 0, w, w, 9, graphite, 4)
  ctx.scale(w / 320, w / 320)
  ctx.strokeStyle = '#425358'
  ctx.lineWidth = 1
  ctx.strokeRect(13, 13, 294, 294)
  ctx.fillStyle = '#d4b87e'
  ctx.beginPath()
  ctx.moveTo(22, 22)
  ctx.lineTo(37, 22)
  ctx.lineTo(22, 37)
  ctx.fill()
  // Gold bond wires surrounding an exposed logic die.
  for (let i = 0; i < 4; i++) {
    ctx.save()
    ctx.translate(160, 134)
    ctx.rotate(i * Math.PI * 0.5)
    for (let j = -19; j <= 19; j++) {
      ctx.strokeStyle = j % 4 === 0 ? '#b68c50' : '#735a3b'
      ctx.beginPath()
      ctx.moveTo(j * 4, 80)
      ctx.lineTo(j * 4.9, 98)
      ctx.stroke()
      ctx.fillStyle = '#e3c497'
      ctx.fillRect(j * 4.9 - 1.4, 98, 3, 4)
    }
    ctx.restore()
  }
  ctx.fillStyle = gradient(ctx, 76, 50, 168, 168, metal)
  ctx.fillRect(76, 50, 168, 168)
  ctx.fillStyle = gradient(ctx, 79, 53, 164, 164, ['#44386c', '#145761', '#217567', '#6e4c75'])
  ctx.fillRect(79, 53, 162, 162)
  for (let i = 0; i < 850; i++) {
    ctx.fillStyle = ['#a9d5ac55', '#233a5066', '#73f0ff77', '#c5b1fc66', '#feb57755'][i % 5]
    const a = rng() * 149,
      b = rng() * 149
    ctx.fillRect(81 + a, 55 + b, i % 2 ? 8 : 1, i % 2 ? 1 : 8)
  }
  for (const [x, y, w, h] of [
    [84, 58, 75, 37],
    [163, 58, 72, 37],
    [84, 100, 28, 66],
    [208, 100, 27, 66],
    [84, 172, 47, 36],
    [135, 172, 48, 36],
    [187, 172, 48, 36],
  ]) {
    ctx.fillStyle = '#09141c'
    ctx.fillRect(x, y, w, h)
    for (let i = 2; i < w - 3; i += 4)
      for (let j = 2; j < h - 3; j += 3) {
        ctx.fillStyle = ['#276666', '#18897b', '#87bbc0', '#a59bcc', '#bd944c'][Math.floor(rng() * 5)]
        ctx.globalAlpha = 0.25 + rng() * 0.68
        ctx.fillRect(x + i, y + j, 3, 2)
      }
    ctx.globalAlpha = 1
  }
  ctx.fillStyle = '#091e27'
  ctx.fillRect(116, 100, 88, 68)
  ctx.strokeStyle = '#98f3ca'
  ctx.lineWidth = 3.5
  ctx.beginPath()
  ctx.moveTo(128, 149)
  ctx.lineTo(151, 118)
  ctx.lineTo(175, 149)
  ctx.moveTo(160, 130)
  ctx.lineTo(168, 120)
  ctx.lineTo(191, 149)
  ctx.lineTo(141, 149)
  ctx.lineTo(151, 136)
  ctx.lineTo(156, 142)
  ctx.stroke()
  ctx.fillStyle = '#d3e2dd'
  ctx.font = '600 27px "IBM Plex Mono", monospace'
  write(ctx, 'BB–32E', 36, 275)
  ctx.fillStyle = '#8fa09f'
  ctx.font = '500 10px "IBM Plex Mono",monospace'
  write(ctx, pixel.on ? 'RV32E · 01' : 'RV32E    •    01', 37, 293)
  for (let i = 0; i < 39; i++) {
    ctx.fillStyle = '#8a9894'
    ctx.fillRect(186 + i * 2.5, 255, rng() * 2 + 0.4, 21)
  }
}
function dimm(ctx: Surface, w: number, h: number) {
  ctx.scale(w / 400, h / 136)
  ctx.fillStyle = '#030b0d'
  ctx.fillRect(-6, 116, 412, 23)
  ctx.fillStyle = gradient(ctx, 0, 0, 380, 136, ['#367460', '#0c483d', '#176655', '#0f4237'])
  ctx.beginPath()
  ctx.roundRect(0, 0, 400, 132, 5)
  ctx.fill()
  ctx.fillStyle = '#649985'
  ctx.fillRect(4, 0, 392, 2)
  ctx.fillStyle = '#070f14'
  for (const x of [0, 400]) {
    ctx.beginPath()
    ctx.arc(x, 62, 7, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.fillRect(165, 110, 9, 24)
  for (let i = 0; i < 64; i++) {
    if (i === 26 || i === 27) continue
    const x = i * 6 + 8
    ctx.fillStyle = gradient(ctx, 0, 114, 0, 17, ['#c08e40', '#ffda7c', '#c19150'])
    ctx.fillRect(x, 114, 4.7, 17)
    ctx.strokeStyle = '#56a08a88'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(x + 2, 114)
    ctx.lineTo(x + 2, 107)
    ctx.lineTo(x + 6, 103)
    ctx.lineTo(x + 6, 88)
    ctx.stroke()
  }
  ctx.font = '600 11px "IBM Plex Mono",monospace'
  ctx.fillStyle = '#c7e5c4'
  write(ctx, pixel.on ? 'BL64 / 64 KIB' : 'BL64  /  64 KiB', 20, 17)
  write(ctx, 'A1', 365, 17)
  for (let i = 0; i < chips.length; i++) {
    const x = chipX(i)
    ctx.fillStyle = '#9c986d'
    for (let j = 0; j < 10; j++) ctx.fillRect(x + 5 + j * 6.2, 23, 3, 78)
    plate(ctx, x, 28, CHIP_W, 68, 4, graphite, 2)
    ctx.fillStyle = '#d7e5dd'
    ctx.font = '600 13px "IBM Plex Mono",monospace'
    write(ctx, chips[i], x + 7, 46)
    ctx.fillStyle = '#555f5e'
    ctx.fillRect(x + 58, 37, 4, 4)
    for (let j = 0; j < 3; j++) {
      ctx.fillStyle = '#a9aca1'
      ctx.fillRect(250 + i * 19, 7 + j * 3, 10, 2)
    }
  }
}
function sound(ctx: Surface, w: number, h: number) {
  for (let i = 0; i < 2; i++) {
    ctx.save()
    ctx.translate(i === 0 ? 0 : w, i === 0 ? h : 0)
    ctx.rotate(i === 0 ? -Math.PI / 2 : Math.PI / 2)
    pins(ctx, h, 11)
    ctx.restore()
  }
  plate(ctx, 0, 0, w, h, 6, graphite, 3)
  ctx.fillStyle = '#051011'
  ctx.fillRect(w * 0.1, h * 0.12, w * 0.8, h * 0.5)
}
function monitor(ctx: Surface, w: number, h: number) {
  ctx.fillStyle = gradient(ctx, 0, h, 0, 22, metal)
  ctx.fillRect(w * 0.34, h, w * 0.32, 23)
  ctx.fillStyle = '#472f14'
  for (let i = 0; i < 31; i++) ctx.fillRect(w * (0.35 + i * 0.01), h, 1.5, 23)
  plate(ctx, w * 0.315, h + 19, w * 0.37, 9, 2, graphite, 1)
  plate(ctx, 0, 0, w, h, 10, ['#809593', '#344248', '#131e26', '#596868', '#131a1d'], 4)
  ctx.fillStyle = '#02090e'
  ctx.fillRect(8, 8, w - 16, h - 16)
}
export function component(ctx: Surface, p: Part, index: number) {
  ctx.save()
  ctx.translate(p.x - p.w / 2, p.y - p.h / 2)
  ctx.fillStyle = '#020b11'
  ctx.shadowColor = '#000'
  ctx.shadowBlur = 24
  ctx.shadowOffsetY = 10
  ctx.fillRect(0, 0, p.w, p.h)
  ctx.shadowBlur = ctx.shadowOffsetY = 0
  ;[die, dimm, monitor, monitor, sound, speaker, timingChip, timingChip][index](ctx, p.w, p.h)
  ctx.restore()
}

// A stamped metal basket and a compliant surround. The dust cap moves
// separately, driven by the samples that actually reached the speaker.
function speaker(ctx: Surface, w: number) {
  ctx.scale(w / 100, w / 100)
  plate(ctx, 0, 0, 100, 100, 12, ['#86928b', '#304246', '#0c1318', '#45575b'], 3)
  for (const x of [10, 90])
    for (const y of [10, 90]) {
      ctx.fillStyle = gradient(ctx, x - 3, y - 3, 6, 6, metal)
      ctx.beginPath()
      ctx.arc(x, y, 4, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#193037'
      ctx.fillRect(x - 3, y - 0.8, 6, 1.6)
    }
  ctx.translate(50, 50)
  const cone = ctx.createRadialGradient(0, 0, 1, 0, 0, 46)
  for (const [i, c] of [
    '#080e11',
    '#293b41',
    '#142329',
    '#31444b',
    '#081219',
    '#273338',
    '#080c0e',
    '#e4b66c',
    '#60431a',
  ].entries())
    cone.addColorStop([0, 0.33, 0.62, 0.71, 0.74, 0.83, 0.92, 0.95, 1][i], c)
  ctx.fillStyle = cone
  ctx.beginPath()
  ctx.arc(0, 0, 46, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#080c125e'
  for (let j = 0; j < 48; j++) {
    ctx.rotate(Math.PI / 24)
    ctx.beginPath()
    ctx.moveTo(15, 0)
    ctx.lineTo(33, 1)
    ctx.stroke()
  }
}
export function diaphragm(ctx: Surface, w: number, level: number) {
  ctx.translate(w / 2, w / 2)
  ctx.scale(w / 100, w / 100)
  ctx.strokeStyle = '#ffc273'
  ctx.shadowColor = '#fc932e'
  ctx.shadowBlur = level * 15
  ctx.globalAlpha = 0.32 + level * 0.68
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.arc(0, 0, 24 + level * 7, 0, Math.PI * 2)
  ctx.stroke()
  ctx.globalAlpha = 1
  ctx.fillStyle = gradient(ctx, -10, -15, 19, 33, ['#f6dfab', '#c28748', '#784328', '#271b15'])
  ctx.beginPath()
  ctx.arc(0, 0, 14 + level * 4, 0, Math.PI * 2)
  ctx.fill()
}

// Both peripherals share the SND package and lead finish. Their readouts
// are drawn separately so the moving signal never covers the silkscreen.
function timingChip(ctx: Surface, w: number, h: number) {
  for (const edge of [0, 1]) {
    ctx.save()
    ctx.translate(edge ? w : 0, edge ? h : 0)
    ctx.rotate(edge * Math.PI)
    ctx.scale(1, Math.min(0.72, h / 82))
    pins(ctx, w, Math.max(8, Math.round(w / 8)))
    ctx.restore()
  }
  plate(ctx, 0, 0, w, h, 5, graphite, Math.min(3, h * 0.063))
  ctx.fillStyle = '#050f13'
  ctx.fillRect(w * 0.12, h * 0.14, w * 0.76, h * 0.39)
  ctx.fillStyle = '#536368'
  ctx.beginPath()
  ctx.arc(w * 0.105, h * 0.77, Math.max(1.15, w * 0.019), 0, Math.PI * 2)
  ctx.fill()
}

export function timingFace(
  ctx: Surface,
  w: number,
  h: number,
  power: boolean,
  voltage: number,
  speed: number,
  time: number,
) {
  const ink = power ? '#ffcb79' : '#76e1f2'
  ctx.font = '600 ' + Math.max(9, Math.min(14, h * 0.275)) + 'px "IBM Plex Mono",monospace'
  ctx.textAlign = 'center'
  ctx.fillStyle = power && voltage < 0.55 ? '#ff8169' : ink
  write(ctx, power ? 'VREG' : 'XTAL', w * 0.5, h * 0.864)
  const width = w * 0.66,
    height = h * 0.23
  ctx.translate(w * 0.17, h * 0.22)
  if (power) {
    // Keep unlit segments visible when the supply drops.
    const count = 10,
      pitch = width / count
    for (let i = 0; i < count; i++) {
      ctx.fillStyle = i < Math.round(voltage * count) ? (voltage < 0.55 ? '#ff8169' : ink) : '#37332a'
      ctx.fillRect(i * pitch, 0, pitch * 0.68, height)
    }
  } else {
    const period = width / Math.max(1, Math.min(6, 3.3 * speed))
    const phase = (time * 1.35) % 1
    ctx.lineWidth = Math.max(1.3, Math.min(2, w / 52))
    ctx.strokeStyle = ink
    ctx.beginPath()
    let y = phase < 0.5 ? 0 : height
    ctx.moveTo(0, y)
    for (let x = (0.5 - (phase % 0.5)) * period; x < width; x += period / 2) {
      ctx.lineTo(x, y)
      y = height - y
      ctx.lineTo(x, y)
    }
    ctx.lineTo(width, y)
    ctx.stroke()
  }
}
