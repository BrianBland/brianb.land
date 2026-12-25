import { F, hex, M, Machine, PROBE, REGS, regions, worlds, REQUEST_MAX } from './machine.ts'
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
import { entries, REPO } from './content/pages.ts'
import { STORE, ENTRY_SIZE } from './content/store.ts'
import { ROM, ROM_SIZE } from './core.ts'
import { sourceLine, functionAt } from './source.ts'
import firmware from '../firmware/main.c?raw'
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
const editors = [4, 0, 1, 2, 3, 3, 3, 5, 6, 7, 8, 9]
const sourceLines = firmware.split('\n')
/** Console registers, as the firmware sees them. */
const consoleRegisters: [string, number][] = [
  ['Columns', M.cols],
  ['Rows', M.rows],
  ['View', M.pageView],
  ['Scroll', M.scroll],
  ['Page', M.page],
  ['Lines', M.total],
  ['Links', M.links],
  ['Selected', M.selected],
  ['Editing', M.edit],
  ['Output', M.out],
]
const kindMark = { page: '', external: '↗', device: '⚙' } as const
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const cString = (r: Uint8Array, at: number, max = 64) => {
  let s = ''
  for (let i = 0; i < max && r[at + i]; i++) s += String.fromCharCode(r[at + i])
  return s
}
const channels = ['Red', 'Green', 'Blue']
const deviceNames = [
  'Clock',
  'Blink',
  'Stress',
  'Pressure',
  'Scan row',
  'Panel',
  'Scan data',
  'Sound',
  'Inspector',
  'Address low',
  'Address high',
  'Pointer X',
  'Pointer Y',
  'Sweep',
]
const fields: Record<number, string> = {
  [M.speed]: 'Typing interval',
  [M.length]: 'Line length',
  [M.caret]: 'Caret',
  [M.hold]: 'Text hold',
  [M.tint]: 'Accent',
  ...registerLabels,
  [M.loop]: 'Repeat bar',
  [M.beat]: 'Step',
  [M.bar]: 'Bar',
  [PROBE + F.clockFault]: 'Clock fault',
  [PROBE + F.powerFault]: 'Voltage sag',
  [PROBE + F.drop]: 'Signal loss',
  [PROBE + F.damp]: 'Speaker damping',
  [PROBE + F.modX]: 'X input fault',
  [PROBE + F.modY]: 'Y input fault',
  [PROBE + F.modP]: 'Pressure fault',
}
const regionOf = (a: number) => regions.filter(([addr]) => addr <= a).at(-1)!
const colorBase = (a: number) => a - ((a - M.palette) % 3)
const isColor = (a: number) => a >= M.palette && a < M.palette + 96
/** The core's register window: x0 to x15, then the PC, four bytes each. */
const isReg = (a: number) => a >= REGS && a < REGS + 68
const PC_ADDR = REGS + 64
const isFlash = (a: number) => a >= ROM && a < ROM + ROM_SIZE
/** Step through the window an address belongs to: registers, probe, flash or RAM. */
const wrap = (a: number, delta: number) =>
  isReg(a)
    ? REGS + ((a - REGS + delta + 68 * 8) % 68)
    : a >= PROBE
      ? PROBE + ((a - PROBE + delta + 9 * 8) % 9)
      : isFlash(a)
        ? ROM + ((a - ROM + delta) & (ROM_SIZE - 1))
        : (a + delta) & 65535
function describe(m: Machine, a: number) {
  if (isReg(a)) return (a < PC_ADDR ? regNames[(a - REGS) >> 2] : 'pc') + ' · byte ' + (a % 4)
  if (fields[a]) return fields[a]
  if (a >= PROBE) return 'Probe'
  if (isFlash(a)) return m.decode(a & ~3)
  const [start, name] = regionOf(a),
    b = m.ram[a]
  if (a === M.layout)
    return (b & 2 ? 'BGR' : 'RGB') + (b & 1 ? ' stripes' : ' triads') + ' · grille ' + (3 + (b >> 4))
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
  if (start === M.icon)
    return `Favicon ${(a - start) & 15},${(a - start) >> 4} · ` + (b & 0x80 ? 'clear' : 'color ' + (b & 31))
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
  sequence = new Sequencer()
  get bank(): Bank | undefined {
    if (this.tab === 7) return 'clock'
    if (this.tab === 8) return 'power'
    if (this.tab === 9) return 'time'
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
        machine.analog[power ? F.ripple : F.drift] = 0
        machine.analog[power ? F.powerFault : F.clockFault] = 0
      }
      if (d.addr !== undefined) this.select(+d.addr)
      if (d.cell !== undefined) this.select((this.addr & ~31) + Number(d.cell))
      if (d.jump !== undefined) this.select(wrap(this.addr, Number(d.jump)))
      const reg = el.closest<HTMLElement>('[data-register]')
      if (reg) {
        const address = Number(reg.dataset.register)
        const close = this.addr === address && this.pad === 'byte'
        this.select(address)
        if (el.classList.contains('reg-byte') && !close) this.pad = 'byte'
      }
      if (d.bit !== undefined) this.edit(machine.peek(this.addr) ^ (128 >> Number(d.bit)))
      // A CPU register shows as one 32-bit word, most significant byte first.
      if (d.wbit !== undefined) {
        const n = Number(d.wbit)
        this.select((this.addr & ~3) + 3 - (n >> 3))
        this.edit(machine.peek(this.addr) ^ (128 >> (n & 7)))
      }
      if (d.open !== undefined) this.navigate(entries[+d.open].path)
      if (d.key !== undefined) this.key(d.key)
      if (d.channel !== undefined) this.select(this.selectedColor() + Number(d.channel))
      switch (el.id) {
        case 'at':
        case 'byte': {
          const pad = el.id === 'at' ? 'address' : 'byte'
          this.pad = this.pad === pad ? null : pad
          this.buffer = ''
          break
        }
        case 'resetMusic':
          if (this.tab === 5) machine.resetChip()
          else machine.resetSpeaker()
          this.select(this.tab === 5 ? M.tempo : M.level)
          break
        case 'defaults':
          machine.resetColors()
          this.onEdit()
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
      // A focused button still answers Enter and Space, unless a line is being typed.
      const pressing = (e.key === 'Enter' || e.key === ' ') && e.target instanceof HTMLButtonElement
      if (pressing && !machine.ram[M.edit]) return
      // The console tab types into the console itself.
      const typed =
        e.key.length === 1 && /^[ -~]$/.test(e.key)
          ? e.key.charCodeAt(0)
          : ({ Backspace: 8, Enter: 13 } as Record<string, number>)[e.key]
      if (this.tab === 2 && !this.pad && typed) this.type(typed)
      else if (/^[A-Fa-f0-9]$/.test(e.key)) this.key(e.key.toUpperCase())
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
        } else this.select(wrap(this.addr, delta))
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
  /** Hand the firmware a path, as the browser does for a link. */
  navigate(path: string) {
    const r = this.machine.ram
    r.fill(0, M.request, M.request + 64)
    for (let i = 0; i < path.length && i < REQUEST_MAX; i++) r[M.request + i] = path.charCodeAt(i)
    r[M.events] |= 2
  }
  /** A key into the console's key ring. */
  type(code: number) {
    const r = this.machine.ram
    if (((r[M.keyWrite] - r[M.keyRead]) & 255) >= 16) return
    r[M.keys + (r[M.keyWrite] & 15)] = code
    r[M.keyWrite]++
  }
  edit(value: number) {
    this.buffer = ''
    this.pad = null
    const m = this.machine
    // Hand edits to the address line hold the typist off so they stay.
    if (this.addr >= M.terminal && this.addr < M.target) m.ram[M.hold] = 1
    if (
      (sceneAddresses.includes(this.addr) && this.addr !== M.auto) ||
      (this.addr >= M.video && this.addr < M.icon)
    )
      m.ram[M.auto] = 0
    m.poke(this.addr, value)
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
            'Address line  /  $' + hex(M.terminal, 4),
            '<div class="line"><span id="line"></span><small id="target"></small></div>' +
              '<div class="row"><button id="cycle"></button><span class="hint">Type here to use the console</span></div>',
          ) +
          group(
            'Console  /  $' + hex(M.cols, 4),
            '<div class="registers">' +
              consoleRegisters.map(([label, addr]) => button('addr', addr, label + '<b></b>')).join('') +
              '</div>',
          ) +
          group('Links on screen  /  $' + hex(M.linkTable, 4), '<div class="entries" id="linkTable"></div>') +
          group(
            'Page store  /  flash $' + hex(ROM + STORE, 5),
            '<div class="entries" id="store">' +
              entries
                .map((e, i) => {
                  if (e.secret) return ''
                  const at = ROM + STORE + 4 + i * ENTRY_SIZE
                  const open = e.kind === 'page'
                  return `<button ${open ? `data-open="${i}"` : 'disabled'} title="${esc(open ? 'Open ' + e.path : e.body)}"><small>$${hex(at, 5)}</small><span>${esc(e.path)}</span><small>${kindMark[e.kind]}</small></button>`
                })
                .join('') +
              '</div>',
          )
        )
      case 3:
        return (
          group(
            'Address map · RAM and devices',
            '<div class="map">' +
              // Memory, in address order. The core, SND, the amp, the
              // crystal and the regulator have their own inspectors.
              [
                M.code,
                M.variables,
                M.stack,
                M.ticks,
                M.layout,
                M.faults,
                M.string,
                M.name,
                M.terminal,
                M.tint,
                M.linkTable,
                M.font,
                M.screen,
                M.world,
                M.palette,
                M.video,
                M.icon,
                M.mirror,
              ]
                .map((a) =>
                  button('addr', a, (a === M.tint ? 'Accent' : regionOf(a)[1]) + '<small>$' + hex(a, 4) + '</small>'),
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
            regNames.map((name, i) => button('addr', REGS + i * 4, name + '<b></b>')).join('') +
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
    this.board.ctx.canvas.style.transform = `translate(${(this.board.w / 2 - p.x) * 2}px,${(this.board.h / 2 - p.y) * 2}px) scale(2)`
    this.select(
      [
        PC_ADDR,
        M.world,
        this.color,
        M.terminal,
        M.variables,
        M.video,
        M.mirror,
        M.tempo,
        M.level,
        M.rate,
        M.rail,
        M.hour,
      ][part],
    )
    this.root.classList.add('inspect')
    const preview =
      tab === 4
        ? group(
            'Instruction trace  /  10 Hz',
            '<div id="trace">' + list(6, () => '<button></button>') + '</div>',
          ) +
          group(
            `<a id="sourceLabel" href="${REPO}/blob/main/firmware/main.c" target="_blank" rel="noopener" title="Open on GitHub">firmware/main.c</a>`,
            '<pre id="source"></pre>',
          )
        : '<button id="tap" aria-label="Inspect pixel"><canvas id="preview" width="640" height="344"></canvas></button><div class="row"><span id="feedLabel"></span></div>'
    const keys = `<div class="keys" hidden>${list(16, (i) => button('key', hex(i, 1), hex(i, 1)))}</div>`
    const content = this.bank
      ? sceneMarkup(this.bank) + keys
      : `<div class="columns"><div class="preview">${preview}</div>
   <div class="controls">${this.controls(tab)}</div>
   <div id="editor">
   <div class="row"><span id="desc"></span><button id="at" title="Enter address"></button><button id="byte" title="Enter hex byte"></button></div>
   <div class="bits">${list(8, (i) => button('bit', i, '<b></b><small></small>'))}</div>
   <div class="word" hidden>${list(
     4,
     (row) =>
       `<button class="word-byte" data-addr="0"></button>` +
       list(8, (i) => `<button data-wbit="${row * 8 + i}" aria-pressed="false"><b></b></button>`),
   )}</div>
   ${keys}</div></div>`
    const debug = part === 0 || part === 4
    const music = tab === 5 || tab === 6
    const actions = debug
      ? '<button id="pause"></button><button id="step">Step</button><button id="reboot" title="Discard edits">Reboot</button>'
      : music
        ? `<button id="resetMusic">Reset ${tab === 5 ? 'SND' : 'amp'}</button>`
        : ''
    this.root.innerHTML = `<section aria-label="Machine inspector">
   <div class="panel-head"><button id="back" aria-label="Back to board">←</button><strong>${p.name}</strong>${music ? '<button id="music">♪ Music</button>' : ''}<button id="returnScreen" aria-label="Repair display" title="Repair display"></button></div>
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
      const [u, v] = this.board.portrait ? [y, 1 - x] : [x, y]
      this.select(M.mirror + Math.floor(Math.min(v, 0.99999) * 72) * 128 + Math.floor(u * 128))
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
    // The same frame as the board's buffer modules, on end when they are.
    const [w, h] = this.board.portrait ? [344, 640] : [640, 344]
    if (ctx.canvas.width !== w) {
      ctx.canvas.width = w
      ctx.canvas.height = h
      ctx.canvas.classList.toggle('tall', h > w)
    }
    if (this.mirror) {
      ctx.resetTransform()
      ctx.imageSmoothingEnabled = false
      if (this.board.portrait) {
        ctx.translate(w, 0)
        ctx.rotate(Math.PI / 2)
      }
      ctx.drawImage(this.board.mirror, 0, 0, Math.max(w, h), Math.min(w, h))
    } else {
      this.display.preview(ctx, w, h, matchMedia('(prefers-reduced-motion: reduce)').matches)
    }
  }
  update() {
    if (this.view === -1) return
    const m = this.machine,
      r = m.ram,
      a = this.addr,
      b = m.peek(a)
    const each = (selector: string, fn: (node: HTMLElement, i: number) => void) =>
      this.root.querySelectorAll<HTMLElement>(selector).forEach(fn)
    text($('status'), m.fault || '')
    const pause = this.root.querySelector<HTMLButtonElement>('#pause')
    if (pause) text(pause, this.paused || m.fault ? '▶ Run' : '‖ Pause')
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
      renderScene(this.root, r, (x) => m.peek(x), a, this.pad === 'byte', this.buffer, this.bank)
      return
    }
    if (this.tab !== 4) this.showPreview()
    if (this.tab === 1) {
      const idx = this.selectedColor(),
        ink = cssColors(r.subarray(M.palette, M.palette + 96))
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
          worlds[world] +
          ' ' +
          rgb(this.display.palette, slot * 3),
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
        slider.style.setProperty('--fill', (r[idx + i] / 2.55).toFixed(1) + '%')
        text(el.querySelector('output')!, slider.value)
        el.querySelector('button')!.classList.toggle('selected', a === idx + i)
      })
    } else if (this.tab === 2) {
      const line = cString(r, M.terminal, r[M.length]),
        caret = Math.min(r[M.caret], line.length)
      const html =
        esc(line.slice(0, caret)) + '<i>' + esc(line[caret] ?? ' ') + '</i>' + esc(line.slice(caret + 1))
      if ($('line').innerHTML !== html) $('line').innerHTML = html
      text($('target'), r[M.edit] ? 'editing' : '→ ' + cString(r, M.target))
      text($('cycle'), r[M.hold] ? 'Resume typing' : 'Freeze text')
      each('.registers b', (el, i) => text(el, hex(r[consoleRegisters[i][1]])))
      const rows = Array.from({ length: r[M.links] }, (_, i) => {
        const k = M.linkTable + i * 4,
          e = entries[r[k + 3]]
        const label = cString(r, M.screen + r[k] * r[M.cols] + r[k + 1], r[k + 2])
        return `<button data-addr="${k}" class="${i === r[M.selected] ? 'live' : ''}"><small>${r[k]},${r[k + 1]}</small><span>${esc(label)}</span><small>${esc(e?.path ?? '?')}</small></button>`
      }).join('')
      const table = $('linkTable')
      if (table.dataset.html !== rows) {
        table.dataset.html = rows
        table.innerHTML = rows || '<small>None</small>'
      }
      each('#store button', (el) => el.classList.toggle('live', Number(el.dataset.open) === r[M.page]))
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
        el.dataset.addr = String(pc)
        text(el, (i === 5 ? '→ ' : '  ') + '$' + hex(pc, 4) + '  ' + m.decode(pc))
      })
      each('.registers b', (el, i) => text(el, hex(m.reg(i), 8)))
      // The C line the program counter came from, with a little context.
      const line = sourceLine(m.pc)
      if (line && $('source').dataset.line !== String(line)) {
        $('source').dataset.line = String(line)
        const first = Math.max(1, line - 5)
        $('source').innerHTML = sourceLines
          .slice(first - 1, first + 10)
          .map((code, i) => {
            const n = first + i
            const html = String(n).padStart(4) + '  ' + esc(code)
            return n === line ? `<b>${html}</b>` : html
          })
          .join('\n')
        const label = $<HTMLAnchorElement>('sourceLabel')
        text(label, 'firmware/main.c:' + line + '  ·  ' + functionAt(sourceLines, line) + '()')
        label.href = REPO + '/blob/main/firmware/main.c#L' + line
      }
    }
    // Registers are words: edit all four bytes at once.
    const word = isReg(a)
    this.root.querySelector<HTMLElement>('.bits')!.hidden = word
    this.root.querySelector<HTMLElement>('.word')!.hidden = !word
    if (word) {
      const base = a & ~3
      each('.word-byte', (el, row) => {
        const at = base + 3 - row
        el.dataset.addr = String(at)
        text(el, 'B' + (3 - row) + ' ' + hex(m.peek(at)))
      })
      each('[data-wbit]', (el, n) => {
        const at = base + 3 - (n >> 3),
          on = !!(m.peek(at) & (128 >> (n & 7)))
        text(el.querySelector('b')!, on ? '1' : '0')
        el.setAttribute('aria-label', 'Bit ' + (31 - n))
        el.setAttribute('aria-pressed', String(on))
      })
    }
    each('[data-addr]:not(#swatches button)', (el) => {
      const addr = Number(el.dataset.addr)
      const bank = a === M.tint ? a : regionOf(a)[0]
      const same = el.closest('.registers') && isReg(a) ? (a & ~3) === addr : addr === a
      el.classList.toggle('selected', el.closest('.map') ? bank === addr : same)
    })
    text($('at'), '$' + (this.pad === 'address' ? this.buffer.padEnd(4, '_') : hex(a, 4)))
    text($('byte'), this.pad === 'byte' ? this.buffer.padEnd(2, '_') : hex(b))
    this.root.querySelector<HTMLElement>('.keys')!.hidden = !this.pad
    text($('desc'), this.pad === 'address' ? 'Address' : this.pad ? 'Hex byte' : describe(m, a))
    each('[data-bit]', (el, i) => {
      const on = !!(b & (128 >> i))
      text(el.querySelector('b')!, on ? '1' : '0')
      const label =
        a === M.world
          ? flagLabels[i]
          : a === M.layout && i >= 6
            ? i === 6 ? 'BGR' : 'Stripe'
            : a === M.layout && i < 4
              ? 'Grille'
              : ''
      text(el.querySelector('small')!, label || String(7 - i))
      el.setAttribute('aria-label', 'Bit ' + (7 - i) + ' ' + label)
      el.setAttribute('aria-pressed', String(on))
    })
  }
}
