import { Core, ENTRY, REGS } from './core.ts'
import { boot, flash } from './boot.ts'
import { encodeStore, STORE } from './content/store.ts'
import { architecture, recipes } from './landscape.ts'
export { hex } from './core.ts'
export { REGS }
/**
 * Physical faults: a cracked crystal, a sagging rail, a shorted contact.
 * They aren't memory and the CPU can't reach them; the debugger reads them
 * through a probe window, as it reads the registers through theirs.
 */
export const PROBE = 0x20100
export const F = {
  drop: 0,
  damp: 1,
  modX: 2,
  modY: 3,
  modP: 4,
  drift: 5,
  ripple: 6,
  clockFault: 7,
  powerFault: 8,
} as const
export const M = {
  roof: 0x40,
  towers: 0x41,
  blocks: 0x42,
  spread: 0x43,
  world: 0x50,
  seed: 0x51,
  speed: 0x52,
  height: 0x53,
  width: 0x54,
  auto: 0x55,
  rotate: 0x57,
  sky: 0x56,
  layout: 0x5b,
  string: 0x60,
  name: 0x70,
  palette: 0x80,
  ticks: 0xe0,
  cursor: 0xe1,
  length: 0xe2,
  stress: 0xe3,
  pressure: 0xe4,
  row: 0xe5,
  mode: 0xe6,
  scan: 0xe7,
  sound: 0xe8,
  tint: 0xe9,
  hold: 0xea,
  view: 0xeb,
  lo: 0xec,
  hi: 0xed,
  pointerX: 0xee,
  pointerY: 0xef,
  sweep: 0xf0,
  caret: 0xf1,
  hue: 0xf2,





  code: ENTRY,
  lead: 0x280,
  bass: 0x281,
  pad: 0x282,
  attack: 0x283,
  swing: 0x284,
  tone: 0x286,
  echo: 0x287,
  repeat: 0x288,
  delay: 0x289,
  mixGate: 0x28a,
  tempo: 0x28b,
  pattern: 0x28c,
  bar: 0x28d,
  beat: 0x28e,
  loop: 0x28f,
  harmony: 0x290,
  melody: 0x298,
  pitch: 0x2d8,
  wave: 0x2d9,
  tail: 0x2da,
  level: 0x2db,
  pan: 0x2dc,
  /** SND noise channel: rain and wind beds, and one-shot effects. */
  hiss: 0x2dd,
  gust: 0x2de,
  sfx: 0x2df,
  rate: 0x2e0,

  rail: 0x2e2,



  /** SND noise: patter hardness in bits 0-6, tonal in bit 7. */
  grain: 0x2e6,
  hour: 0x2e8,
  minute: 0x2e9,
  second: 0x2ea,
  timelapse: 0x2eb,
  rain: 0x2ec,
  fog: 0x2ed,
  wind: 0x2ee,
  weather: 0x2ef,
  entropy: 0x2f0,
  rainTarget: 0x2f4,
  fogTarget: 0x2f5,
  windTarget: 0x2f6,
  /** Set by the firmware when lightning strikes: its distance. */
  strike: 0x2f7,
  /** RTC calendar: day of month, month, year since 2000, weekday (0 Sunday). */
  day: 0x2f8,
  month: 0x2f9,
  year: 0x2fa,
  weekday: 0x2fb,
  /** Firmware variables in RAM, as the linker placed them. */
  variables: 0x120,
  font: 0x300,
  faults: 0x700,
  terminal: 0x980,
  target: 0x9b0,
  keys: 0x9e0,
  cols: 0x9f0,
  rows: 0x9f1,
  pageView: 0x9f2,
  scroll: 0x9f3,
  page: 0x9f4,
  links: 0x9f5,
  selected: 0x9f6,
  pointerCol: 0x9f7,
  pointerRow: 0x9f8,
  events: 0x9f9,
  keyWrite: 0x9fa,
  keyRead: 0x9fb,
  out: 0x9fc,
  outArg: 0x9fd,
  edit: 0x9fe,
  total: 0x9ff,
  linkTable: 0xa00,
  request: 0xac0,
  screen: 0xb00,
  video: 0x1000,
  /** The favicon: 16 × 16 palette indices. Bit 7 is transparent. */
  icon: 0xdb00,
  mirror: 0xdc00,
} as const
/** Contact map resolution. */
export const COLS = 32,
  ROWS = 20
/** Address line capacity, request capacity and text screen size in bytes. */
export const LINE_MAX = 47,
  REQUEST_MAX = 63,
  SCREEN_SIZE = M.video - M.screen
export const Event = { click: 1, navigate: 2, resize: 4 } as const
export const Out = { commit: 1, external: 2, hardware: 4 } as const
export const Key = {
  backspace: 8,
  tab: 9,
  backTab: 11,
  enter: 13,
  up: 17,
  down: 18,
  pageUp: 19,
  pageDown: 20,
  left: 21,
  right: 22,
  escape: 27,
} as const
export const title = 'brianb.land'
export const colors = [
  '04090e',
  '060e15',
  '081620',
  '0a1d27',
  '0c2530',
  '0e303a',
  '103f48',
  '12505a',
  '16646b',
  '207e7e',
  '33968b',
  '53ae96',
  '70c4a3',
  '93dcaf',
  'bbf0c7',
  'e2ffdc',
  '55ffad',
  'd8ffe9',
  'e2ffdc',
  'bbf0c7',
  '53ae96',
  'e2ffdc',
  '93dcaf',
  '75ffcd',
  '031014',
  '061e22',
  '0a3134',
  '135051',
  '23716c',
  '479582',
  '81bea1',
  'c1efd2',
]
export const rotations = [0, 149, 82, 136]
export const worlds = ['Alpine', 'Dunes', 'Harbor', 'Caldera']
export { recipes }
export const regions = [
  [0, 'Spare'],
  [M.roof, 'Architecture'],
  [0x44, 'Spare'],
  [M.world, 'Landscape'],
  [M.layout, 'Panel'],
  [0x5c, 'Spare'],
  [M.string, 'URL'],
  [M.name, 'Name'],
  [M.palette, 'Colors'],
  [M.ticks, 'Devices'],
  [M.code, 'Reset'],
  [0x120, 'Variables'],
  [0x180, 'Stack'],
  [M.lead, 'SND'],
  [M.level, 'Amp'],
  [M.hiss, 'SND noise'],
  [M.rate, 'Clock'],
  [0x2e1, 'Spare'],
  [M.rail, 'Power'],
  [0x2e3, 'Spare'],
  [M.grain, 'SND noise'],
  [M.hour, 'RTC'],
  [M.rain, 'Weather'],
  [M.day, 'RTC'],
  [M.font, 'Font'],
  [M.faults, 'Glass'],
  [M.terminal, 'Address'],
  [M.target, 'Target'],
  [M.keys, 'Keys'],
  [M.cols, 'Console'],
  [M.linkTable, 'Links'],
  [M.request, 'Request'],
  [M.screen, 'Text'],
  [M.video, 'Scenery'],
  [M.icon, 'Favicon'],
  [M.mirror, 'Mirror'],
] as const

export class Machine extends Core {
  /** The physical faults, indexed by F. */
  analog = new Uint8Array(9)
  frames = 0
  videoRevision = 0
  /** Bumped by any write to the favicon. */
  iconRevision = 0
  /** Bumped by any write to the console's address line, text or links. */
  consoleRevision = 0
  onMirrorWrite?: (index: number, value: number) => void
  constructor() {
    super()
    const r = this.ram
    r.set(boot, M.code)
    this.rom.set(flash)
    this.rom.set(encodeStore(), STORE)
    r.set(new TextEncoder().encode(title), M.string)
    r.set(new TextEncoder().encode('Brian Bland'), M.name)
    r[M.tint] = 16
    r[M.auto] = 32
    r[M.sound] = 1
    r[M.rate] = 128
    r[M.rail] = 255
    this.resetMusic()
    r[M.sky] = 0x88
    r[M.height] = r[M.width] = 64
    r[M.speed] = 6
    r[M.world] = recipes[0]
    r.set(architecture[0], M.roof)
    r[M.timelapse] = 1
    // Drifting, with lightning allowed, and the wind calm.
    r[M.weather] = 5
    r[M.wind] = r[M.windTarget] = 128
    r[M.grain] = 40
    r[M.selected] = 0xff
    r[M.cols] = 40
    r[M.rows] = 12
    this.bus.setUint32(M.entropy, 0x9e3779b9, true)
    this.resetColors()
  }
  resetMusic() {
    this.resetChip()
    this.resetSpeaker()
  }
  resetChip() {
    const r = this.ram
    r[M.mixGate] = 255
    r[M.tempo] = 68
    r[M.pattern] = 0xb6
    r.set([128, 0, 64], M.pitch)
    r.set([128, 128, 128, 64, 32], M.lead)
    r.set([128, 128, 96, 128], M.tone)
    r.fill(0, M.loop, M.melody + 64)
  }
  resetSpeaker() {
    this.ram.set([96, 128], M.level)
    this.analog.fill(0, F.drop, F.damp + 1)
  }
  reroll(rng = Math.random) {
    this.setScene(((this.ram[M.world] & 3) + 1 + Math.floor(rng() * 3)) % 4, Math.floor(rng() * 256))
    this.write(M.height, 57 + Math.floor(rng() * 15))
    this.write(M.width, 53 + Math.floor(rng() * 24))
  }
  setScene(world: number, seed: number) {
    this.write(M.seed, seed)
    this.write(M.height, 64)
    this.write(M.width, 64)
    this.write(M.sky, 0x88)
    this.write(M.world, recipes[world & 3])
    architecture[world & 3].forEach((v, i) => this.write(M.roof + i, v))
  }
  resetColors() {
    this.ram.set(rotations, M.hue)
    colors.forEach((s, i) =>
      this.ram.set(
        s.match(/../g)!.map((c) => parseInt(c, 16)),
        M.palette + 3 * i,
      ),
    )
    this.videoRevision++
  }
  peek(addr: number) {
    return addr >= PROBE && addr < PROBE + 9 ? this.analog[addr - PROBE] : super.peek(addr)
  }
  poke(addr: number, value: number) {
    if (addr >= PROBE && addr < PROBE + 9) this.analog[addr - PROBE] = value
    else super.poke(addr, value)
  }
  write(addr: number, value: number) {
    if (addr >= M.terminal && addr < M.video && this.ram[addr] !== (value & 255)) this.consoleRevision++
    super.write(addr, value)
    if (addr >= M.mirror && addr < this.ram.length) this.onMirrorWrite?.(addr - M.mirror, value)
    if (
      (addr >= M.palette && addr < M.ticks) ||
      (addr >= M.video && addr < M.icon) ||
      (addr >= M.hue && addr < M.hue + 4)
    )
      this.videoRevision++
    if (addr >= M.icon && addr < M.mirror) this.iconRevision++
  }
  blank() {
    super.blank()
    this.frames++
    const r = this.ram
    for (let j = 0; j < 5; j++) {
      const index = M.faults + (r[M.row] % ROWS) * COLS
      r[M.row] = (r[M.row] + 1) % ROWS
      for (let p = index; p < index + COLS; p++) if (r[p]) this.write(p, Math.max(0, r[p] - 105))
    }
    this.lastRead = M.video + ((r[M.ticks] * 239 + r[M.row]) % (M.icon - M.video))
    r[M.scan] = r[this.lastRead]
  }
  private fade = new Float32Array(4)
  /**
   * Below the rail's comfortable level, memory starts to forget: bits flip
   * at random, faster the deeper the sag. Depth runs from 0 (healthy) to 1
   * (well into a brownout). The scenery heals at the next scene, the text
   * when the firmware next draws the page, the address line as the typist
   * corrects it. SND only heals when it's reset, so it's opt in.
   */
  sag(depth: number, dt: number, rng = Math.random, snd = false) {
    const r = this.ram
    const shown = r[M.cols] * r[M.rows]
    // Where it lands, how many bytes, flips a second at full depth, and which bits.
    const parts: [number, number, number, number][] = [
      [M.video, M.icon - M.video, 900, 5],
      [M.screen, Math.min(shown, M.video - M.screen), 10, 7],
      [M.terminal, Math.max(1, r[M.length]), 3, 7],
      [M.lead, snd ? M.hiss - M.lead : 0, 6, 8],
    ]
    parts.forEach(([start, size, rate, bits], k) => {
      if (size <= 0) return
      this.fade[k] = Math.min(this.fade[k] + depth * dt * rate, 200)
      for (; this.fade[k] >= 1; this.fade[k]--) {
        const at = start + Math.floor(rng() * size)
        this.write(at, r[at] ^ (1 << Math.floor(rng() * bits)))
      }
    })
  }
  scar(x: number, y: number, amount: number) {
    const col = Math.min(COLS - 1, Math.floor(Math.max(0, x) * COLS))
    const row = Math.min(ROWS - 1, Math.floor(Math.max(0, y) * ROWS))
    this.write(M.faults + row * COLS + col, amount)
  }
}

const decoder = new TextDecoder()
/** A NUL-terminated string from RAM. */
export function cString(r: Uint8Array, at: number, max = 64) {
  let end = at
  while (end < at + max && r[end]) end++
  return decoder.decode(r.subarray(at, end))
}
