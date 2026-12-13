import { hex, M, Machine, regions, worlds } from './machine.ts'
import { regNames } from './core.ts'
import { cssColors } from './palette.ts'
import { Sequencer } from './sequencer.ts'
import { Display, fontChars } from './display.ts'
import { Board } from './board.ts'
import {
  flagLabels,
  addresses,
  sceneAddresses,
  registerLabels,
  sceneMarkup,
  renderScene,
  drawScope,
  drawTiming,
  type Bank,
} from './scene.ts'
import './inspector.css'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const list = (n: number, fn: (i: number) => string) =>
  Array.from({ length: n }, (_, i) => fn(i)).join('')
const button = (type: string, n: number | string, name: string) =>
  `<button data-${type}="${n}">${name}</button>`
const group = (label: string, items: string) => `<div><div class="cap">${label}</div>${items}</div>`
const text = (el: HTMLElement, s: string) => {
  if (el.textContent !== s) el.textContent = s
}
const editors = [4, 0, 1, 2, 3, 3, 3, 5, 6, 7, 8]
const letters = 'abcdefghijklmnopqrstuvwxyz0123456789.-_!?:/ @'
const channels = ['Red', 'Green', 'Blue']
const deviceNames = [
  'Clock',
  'Blink',
  'Length',
  'Stress',
  'Pressure',
  'Scan row',
  'Panel',
  'Scan data',
  'Sound',
  'Accent',
  'Text hold',
  'Inspector',
  'Address low',
  'Address high',
  'Pointer X',
  'Pointer Y',
  'Sweep',
  'Caret',
]
const fields: Record<number, string> = {
  [M.speed]: 'Typing interval',
  ...registerLabels,
  [M.loop]: 'Repeat bar',
  [M.beat]: 'Step',
  [M.bar]: 'Bar',
  [M.clockFault]: 'Clock drift',
  [M.powerFault]: 'Voltage sag',
  [M.drop]: 'Signal loss',
  [M.damp]: 'Speaker damping',
  [M.modX]: 'X input fault',
  [M.modY]: 'Y input fault',
  [M.modP]: 'Pressure fault',
}
const regionOf = (a: number) => regions.filter(([addr]) => addr <= a).at(-1)!
const colorBase = (a: number) => a - ((a - M.palette) % 3)
const isColor = (a: number) => a >= M.palette && a < M.ticks
function describe(m: Machine, a: number) {
  const [start, name] = regionOf(a),
    b = m.ram[a]
  if (a < 64) return regNames[a >> 2] + ' · byte ' + (a % 4)
  if (fields[a]) return fields[a]
  if (a === M.layout) return (b & 2 ? 'BGR' : 'RGB') + (b & 1 ? ' stripes' : ' triads')
  if (a >= M.hue && a < M.hue + 4)
    return worlds[a - M.hue] + ' hue · ' + Math.round((b * 360) / 256) + '°'
  if (a >= M.harmony && a < M.melody) return 'Chord · bar ' + (a - M.harmony + 1)
  if (a >= M.melody && a < M.melody + 64)
    return 'Bar ' + (1 + ((a - M.melody) >> 3)) + ' · step ' + ((a & 7) + 1)
  if (start === M.ticks) return deviceNames[a - start] ?? 'Reserved'
  if (isColor(a)) return channels[a - colorBase(a)] + ' · #' + Math.floor((a - M.palette) / 3)
  if ([M.terminal, M.string, M.name].some((x) => x === start))
    return (
      name +
      ' ' +
      (a - start + 1) +
      '  ' +
      (b === 32 ? 'Space' : b > 32 && b < 127 ? '“' + String.fromCharCode(b) + '”' : '')
    )
  if (start === M.code) return m.decode(a & ~3)
  if (start === M.video) return 'Pixel · color ' + (b & 31)
  if (start === M.font)
    return 'Glyph ' + (fontChars[Math.floor((a - start) / 9)] ?? '–') + ' · row ' + ((a - start) % 9)
  return name
}
export class Inspector {
  machine: Machine
  display: Display
  board: Board
  root = $('hardware')
  view = -1
  tab = 0
  addr: number = M.world
  color = M.palette + 51
  paused = false
  mirror = false
  buffer = ''
  pad: 'address' | 'byte' | null = null
  upper = false
  sequence = new Sequencer()
  get bank(): Bank | undefined {
    if (this.tab === 7) return 'clock'
    if (this.tab === 8) return 'power'
    return this.tab === 0 ? 'scene' : this.tab === 5 ? 'synth' : this.tab === 6 ? 'speaker' : undefined
  }
  onEdit = () => {}
  onAudition?: (address: number) => void
  constructor(machine: Machine, display: Display, board: Board) {
    this.machine = machine
    this.display = display
    this.board = board
    this.root.addEventListener('click', (e) => {
      const target = e.target as HTMLElement
      const group = target.closest('summary')?.closest('details')
      if (group) {
        const first = group.querySelector<HTMLElement>('[data-register]')
        this.select(!group.open && first ? Number(first.dataset.register) : this.addr)
        return
      }
      const el = target.closest('button')
      if (!el) return
      const d = el.dataset,
        r = machine.ram
      if (d.part !== undefined) {
        if (e.detail === 0) this.open(+d.part)
        return
      }
      if (el.closest('.sequencer')) {
        if (el.id === 'loopBar') machine.write(M.loop, r[M.loop] ? 0 : this.sequence.bar + 1)
        else {
          const address = this.sequence.choose(machine, d)
          this.select(address)
          this.onAudition?.(address)
        }
        this.update()
        return
      }
      if (el.id === 'nominal') {
        const power = this.bank === 'power'
        machine.write(power ? M.rail : M.rate, power ? 255 : 128)
        machine.write(power ? M.ripple : M.drift, 0)
        machine.write(power ? M.powerFault : M.clockFault, 0)
      }
      if (d.addr !== undefined) this.select(+d.addr)
      if (d.cell !== undefined) this.select((this.addr & ~31) + Number(d.cell))
      if (d.jump !== undefined) this.select((this.addr + Number(d.jump)) & 65535)
      const reg = el.closest<HTMLElement>('[data-register]')
      if (reg) {
        const address = Number(reg.dataset.register)
        const close = this.addr === address && this.pad === 'byte'
        this.select(address)
        if (el.classList.contains('reg-byte') && !close) this.pad = 'byte'
      }
      if (d.bit !== undefined) this.edit(r[this.addr] ^ (128 >> Number(d.bit)))
      if (d.char !== undefined) {
        if (this.addr < M.terminal || this.addr >= M.terminal + 11) this.select(M.terminal)
        const ch = letters[+d.char]
        this.edit((this.upper ? ch.toUpperCase() : ch).charCodeAt(0))
        this.select(M.terminal + ((this.addr - M.terminal + 1) % 11))
      }
      if (d.key !== undefined) this.key(d.key)
      if (d.channel !== undefined) this.select(this.selectedColor() + Number(d.channel))
      switch (el.id) {
        case 'address':
        case 'byte':
          this.pad = this.pad === el.id ? null : el.id
          this.buffer = ''
          break
        case 'resetMusic':
          if (this.tab === 5) machine.resetChip()
          else machine.resetSpeaker()
          this.select(this.tab === 5 ? M.tempo : M.level)
          break
        case 'defaults':
          machine.resetColors()
          this.onEdit()
          break
        case 'upper':
          this.upper = !this.upper
          break
        case 'cycle':
          r[M.hold] = +!r[M.hold]
          this.onEdit()
          break
        case 'music':
          $('audio').click()
          break
        case 'back':
          this.back()
          break
        case 'pause':
          this.paused = !this.paused
          machine.fault = ''
          break
        case 'step':
          this.paused = true
          machine.waiting = false
          machine.step()
          this.display.dirty = true
          break
        case 'reboot':
          location.reload()
          break
        case 'returnScreen':
          $('repair').click()
          break
      }
      this.update()
    })
    this.root.addEventListener('input', (e) => {
      const input = e.target as HTMLInputElement
      if (input.dataset.slider !== undefined) {
        this.select(this.selectedColor() + Number(input.dataset.slider))
        this.edit(+input.value)
        this.update()
      }
    })
    window.addEventListener('keydown', (e) => {
      if (machine.ram[M.mode] !== 2 || e.ctrlKey || e.metaKey || e.altKey || this.view === -1) return
      if (e.key === 'Escape') {
        if (this.pad) this.select(this.addr)
        else this.back()
        return
      }
      if (e.target instanceof HTMLInputElement) return
      if (this.tab === 2 && !this.pad && e.key.length === 1 && e.key !== ' ' && /^[ -~]$/.test(e.key)) {
        if (this.addr < 64 || this.addr >= 75) this.select(64)
        this.edit(e.key.charCodeAt(0))
        this.select(64 + ((this.addr - 63) % 11))
      } else if (/^[A-Fa-f0-9]$/.test(e.key)) this.key(e.key.toUpperCase())
      else if (e.key === 'Backspace') this.buffer = this.buffer.slice(0, -1)
      else if (e.key.startsWith('Arrow')) {
        const delta = (
          { ArrowRight: 1, ArrowLeft: -1, ArrowUp: -8, ArrowDown: 8 } as Record<string, number>
        )[e.key]
        if (this.bank) {
          const rows = addresses(this.bank)
          const next = rows.indexOf(this.addr) + Math.sign(delta)
          this.select(rows[(next + rows.length) % rows.length])
          const row = this.root.querySelector<HTMLElement>(`[data-register="${this.addr}"]`)
          const group = row?.closest('details')
          if (group) group.open = true
          row?.scrollIntoView({ block: 'nearest' })
        } else this.select((this.addr + delta) & 65535)
      } else return
      e.preventDefault()
      this.update()
    })
  }
  select(addr: number) {
    this.addr = addr
    if (isColor(addr)) this.color = colorBase(addr)
    if (this.tab === 3) this.mirror = addr >= M.mirror
    this.buffer = ''
    this.pad = null
    const r = this.machine.ram
    r[M.lo] = addr
    r[M.hi] = addr >> 8
  }
  key(digit: string) {
    this.pad ??= 'byte'
    this.buffer += digit
    if (this.buffer.length === (this.pad === 'address' ? 4 : 2)) {
      const value = parseInt(this.buffer, 16)
      if (this.pad === 'address') this.select(value)
      else this.edit(value)
    }
  }
  edit(value: number) {
    this.buffer = ''
    this.pad = null
    const m = this.machine
    if (this.addr >= M.terminal && this.addr < M.terminal + 11) {
      m.ram[M.hold] = 1
      m.ram[M.length] = m.ram[M.caret] = 11
    }
    if (
      (sceneAddresses.includes(this.addr) && this.addr !== M.auto) ||
      (this.addr >= M.video && this.addr < M.mirror)
    )
      m.ram[M.auto] = 0
    m.write(this.addr, value)
    this.onEdit()
  }
  selectedColor() {
    return this.color
  }
  back() {
    this.root.classList.remove('inspect')
    this.root.scrollTop = 0
    this.machine.ram[M.view] = 0
    this.view = -1
    this.board.focus = -1
    this.board.ctx.canvas.style.transform = ''
    this.root.innerHTML = '<div id="targets"></div>'
    this.place()
  }
  place() {
    if (this.view !== -1) return
    $('targets').innerHTML = this.board.targets
      .map(
        ({ x, y, w, h, name }, i) =>
          `<button aria-label="Inspect ${name}" data-part="${i}" style="left:${x - w / 2}px;top:${y - h / 2}px;width:${w}px;height:${h}px"></button>`,
      )
      .join('')
    this.root.querySelectorAll<HTMLElement>('[data-part]').forEach((el) => {
      const focus = () => {
        this.board.focus = Number(el.dataset.part)
      }
      el.onpointerenter = (e) => {
        if (e.pointerType === 'mouse') focus()
      }
      el.onfocus = () => {
        if (el.matches(':focus-visible')) focus()
      }
      el.onmouseleave = el.onblur = () => (this.board.focus = -1)
    })
  }

  controls(tab: number) {
    switch (tab) {
      case 1:
        return (
          '<div class="row"><div id="sample"></div><span id="color"></span><button id="defaults">Reset colors</button></div><div id="swatches">' +
          list(32, (i) => button('addr', M.palette + i * 3, '')) +
          '</div><div id="usedBy"></div><div id="hues">' +
          worlds.map((name, i) => button('addr', M.hue + i, name + '<b></b>')).join('') +
          '</div><div id="sliders">' +
          channels
            .map(
              (name, i) =>
                `<div class="channel">${button('channel', i, name)}<input type="range" min="0" max="255" aria-label="${name}" data-slider="${i}"><output></output></div>`,
            )
            .join('') +
          '</div>'
        )
      case 2:
        return (
          group(
            'Terminal',
            '<div class="letters">' + list(11, (i) => button('addr', M.terminal + i, '')) + '</div>',
          ) +
          '<div class="typing">' +
          list(letters.length, (i) => button('char', i, '')) +
          '</div><div class="row"><button id="upper">⇧ Shift</button><button id="cycle"></button></div>'
        )
      case 3:
        return (
          group(
            'Address map · RAM and devices',
            '<div class="map">' +
              [
                M.world,
                M.terminal,
                M.palette,
                M.video,
                M.mirror,
                M.font,
                M.string,
                M.name,
                M.PC,
                M.code,
                0,
                M.ticks,
                M.lead,
                M.level,
                M.rate,
                M.rail,
                M.layout,
                M.tint,
              ]
                .map((a) =>
                  button('addr', a, a === M.tint ? 'Accent' : a === M.PC ? 'PC' : regionOf(a)[1]),
                )
                .join('') +
              '</div>',
          ) +
          '<div class="row">' +
          button('jump', -32, '←') +
          '<span id="range"></span>' +
          button('jump', 32, '→') +
          '</div><div class="grid">' +
          list(32, (i) => button('cell', i, '')) +
          '</div>'
        )
      default:
        return group(
          'BB-32E  /  Register file',
          '<div class="registers">' +
            regNames.map((name, i) => button('addr', i * 4, name + '<b></b>')).join('') +
            '</div>',
        )
    }
  }
  open(part: number) {
    const tab = (this.tab = editors[part])
    this.mirror = false
    this.view = part
    this.machine.ram[M.view] = this.view + 1
    const p = this.board.targets[part]
    const canvas = this.board.ctx.canvas
    canvas.style.transform = `translate(${(canvas.width / 2 - p.x) * 2}px,${(canvas.height / 2 - p.y) * 2}px) scale(2)`
    this.select(
      [
        M.PC,
        M.world,
        this.color,
        M.terminal,
        this.addr,
        M.video,
        M.mirror,
        M.tempo,
        M.level,
        M.rate,
        M.rail,
      ][part],
    )
    this.root.classList.add('inspect')
    const preview =
      tab === 4
        ? group(
            'Instruction trace  /  10 Hz',
            '<div id="trace">' + list(6, () => '<button></button>') + '</div>',
          )
        : '<button id="tap" aria-label="Inspect pixel"><canvas id="preview" width="640" height="344"></canvas></button><div class="row"><span id="feedLabel"></span></div>'
    const keys = `<div class="keys" hidden>${list(16, (i) => button('key', hex(i, 1), hex(i, 1)))}</div>`
    const content = this.bank
      ? sceneMarkup(this.bank) + keys
      : `<div class="columns"><div class="preview">${preview}</div>
   <div class="controls">${this.controls(tab)}</div>
   <div id="editor">
   <div class="row"><button id="address" title="Enter address"></button><span id="desc"></span><button id="byte" title="Enter hex byte"></button></div>
   <div class="bits">${list(8, (i) => button('bit', i, '<b></b><small></small>'))}</div>
   ${keys}</div></div>`
    const debug = part === 0 || part === 4
    const music = tab === 5 || tab === 6
    const actions = debug
      ? '<button id="pause"></button><button id="step">Step</button><button id="reboot" title="Discard edits">Reboot ↻</button>'
      : music
        ? `<button id="resetMusic">Reset ${tab === 5 ? 'SND' : 'amp'}</button>`
        : ''
    this.root.innerHTML = `<section aria-label="Machine inspector">
   <div class="panel-head"><button id="back" aria-label="Back to board">←</button><strong>${p.name}</strong>${music ? '<button id="music">♪ Music</button>' : ''}<button id="returnScreen" aria-label="Repair display" title="Repair display">${$('repair').innerHTML}</button></div>
   ${content}
   <div id="actions">${actions}<span id="status"></span></div></section>`
    if (tab > 0 && tab < 4) $('tap').onclick = (e) => this.pick(e)
    this.update()
    this.root.scrollTop = 0
  }
  pick(e: MouseEvent) {
    const box = $('preview').getBoundingClientRect()
    const x = Math.min(0.99999, Math.max(0, (e.clientX - box.left) / box.width))
    const y = Math.min(0.99999, Math.max(0, (e.clientY - box.top) / box.height))
    if (this.mirror) {
      this.select(M.mirror + Math.floor(y * 72) * 128 + Math.floor(x * 128))
      return
    }
    const { width, height } = this.display.pixels
    const index = M.video + Math.floor(y * height) * width + Math.floor(x * width)
    this.select(this.tab === 1 ? M.palette + (this.machine.ram[index] & 31) * 3 : index)
  }
  showPreview() {
    const ctx = $<HTMLCanvasElement>('preview').getContext('2d')!
    text(
      $('feedLabel'),
      this.mirror
        ? '128 × 72 · RGB332'
        : this.display.pixels.width + ' × ' + this.display.pixels.height + ' · Indexed',
    )
    if (this.mirror) {
      ctx.resetTransform()
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(this.board.mirror, 0, 0, 640, 344)
    } else {
      this.display.draw(
        ctx,
        this.board.timing.time,
        matchMedia('(prefers-reduced-motion: reduce)').matches,
        640,
        344,
      )
    }
  }
  update() {
    if (this.view === -1) return
    const m = this.machine,
      r = m.ram,
      a = this.addr,
      b = r[a]
    const each = (selector: string, fn: (node: HTMLElement, i: number) => void) =>
      this.root.querySelectorAll<HTMLElement>(selector).forEach(fn)
    text($('status'), m.fault || '')
    const pause = this.root.querySelector<HTMLButtonElement>('#pause')
    if (pause) text(pause, this.paused || m.fault ? '▶ Run' : 'Ⅱ Pause')
    if (this.bank) {
      if (this.tab === 5 || this.tab === 6)
        text($('music'), $('audio').getAttribute('aria-pressed') === 'true' ? '♪ Mute' : '♪ Play')
      if (this.tab === 6)
        drawScope(
          $<HTMLCanvasElement>('scope').getContext('2d')!,
          this.board.waveform,
          matchMedia('(prefers-reduced-motion: reduce)').matches,
        )
      if (this.tab === 5)
        this.sequence.render(this.root, r, $('audio').getAttribute('aria-pressed') === 'true')
      if (this.tab === 7 || this.tab === 8)
        drawTiming(
          this.root,
          this.board.timing,
          this.tab === 8,
          matchMedia('(prefers-reduced-motion: reduce)').matches,
        )
      renderScene(this.root, r, a, this.pad === 'byte', this.buffer, this.bank)
      return
    }
    if (this.tab !== 4) this.showPreview()
    if (this.tab === 1) {
      const idx = this.selectedColor(),
        ink = cssColors(r.subarray(M.palette, M.ticks))
      each('#swatches button', (el, i) => {
        el.style.background = ink[i]
        el.setAttribute('aria-label', 'Color ' + i)
        el.classList.toggle('selected', idx === M.palette + i * 3)
      })
      const slot = (idx - M.palette) / 3
      const role =
        ['Prompt', 'Terminal', 'Moon', 'Starlight', 'Aurora', 'Snow', 'Sand', 'Magma'][slot - 16] ??
        (slot >= 24 ? 'Foreground' : 'Terrain')
      const rgb = (data: Uint8Array, offset: number) => '#' + list(3, (i) => hex(data[offset + i]))
      const world = r[M.world] & 3
      text(
        $('usedBy'),
        role +
          ' · ' +
          (slot === 16 || slot === 17
            ? 'Fixed ink'
            : worlds[world] + ' ' + rgb(this.display.palette, slot * 3)),
      )
      $('sample').style.background =
        'linear-gradient(120deg,' + ink[slot] + ' 50%, ' + this.display.ink[slot] + ' 50%)'
      text($('color'), rgb(r, idx))
      each('#hues button', (el, i) => {
        text(el.querySelector('b')!, Math.round((r[M.hue + i] * 360) / 256) + '°')
        el.classList.toggle('live', i === world)
      })
      each('.channel', (el, i) => {
        const slider = el.querySelector('input')!
        slider.value = String(r[idx + i])
        text(el.querySelector('output')!, slider.value)
        el.querySelector('button')!.classList.toggle('selected', a === idx + i)
      })
    } else if (this.tab === 2) {
      each('.letters button', (el, i) => {
        const ch = r[M.terminal + i]
        text(el, ch > 32 && ch < 127 ? String.fromCharCode(ch) : '·')
      })
      each('.typing button', (el, i) =>
        text(el, letters[i] === ' ' ? '␣' : this.upper ? letters[i].toUpperCase() : letters[i]),
      )
      $('upper').classList.toggle('selected', this.upper)
      text($('cycle'), r[M.hold] ? 'Resume typing' : 'Freeze text')
    } else if (this.tab === 3) {
      const page = a & ~31
      text($('range'), '$' + hex(page, 4) + ' – $' + hex(page + 31, 4))
      each('[data-cell]', (el, i) => {
        text(el, hex(r[page + i]))
        el.classList.toggle('selected', a === page + i)
        el.classList.toggle('hot', page + i === m.lastRead || page + i === m.lastWrite)
      })
    } else {
      each('#trace button', (el, i) => {
        const pc = i < 5 ? m.history[(m.cycles - 5 + i) & 31] : m.pc
        el.dataset.addr = String(pc & 65535)
        text(el, (i === 5 ? '→ ' : '  ') + '$' + hex(pc, 4) + '  ' + m.decode(pc))
      })
      each('.registers b', (el, i) => text(el, hex(m.reg(i), 8)))
    }
    each('[data-addr]:not(#swatches button)', (el) => {
      const addr = Number(el.dataset.addr)
      const bank = a === M.tint ? a : regionOf(a)[0]
      el.classList.toggle('selected', el.closest('.map') ? bank === addr : addr === a)
    })
    text($('address'), '$' + (this.pad === 'address' ? this.buffer.padEnd(4, '_') : hex(a, 4)))
    text($('byte'), this.pad === 'byte' ? this.buffer.padEnd(2, '_') : hex(b))
    this.root.querySelector<HTMLElement>('.keys')!.hidden = !this.pad
    text($('desc'), this.pad === 'address' ? 'Address' : this.pad ? 'Hex byte' : describe(m, a))
    each('[data-bit]', (el, i) => {
      const on = !!(b & (128 >> i))
      text(el.querySelector('b')!, on ? '1' : '0')
      const label =
        a === M.world ? flagLabels[i] : a === M.layout && i >= 6 ? (i === 6 ? 'BGR' : 'Stripe') : ''
      text(el.querySelector('small')!, label || String(7 - i))
      el.setAttribute('aria-label', 'Bit ' + (7 - i) + ' ' + label)
      el.setAttribute('aria-pressed', String(on))
    })
  }
}
