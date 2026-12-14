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
  // CPU: the reset stub, the firmware's variables and its stack.
  code: ENTRY,
  /** Firmware variables in RAM, as the linker placed them. */
  variables: 0x20,
  stack: 0x80,

  // Devices: the panel and glass, then the clock chips.
  ticks: 0x180,
  cursor: 0x181,
  stress: 0x182,
  pressure: 0x183,
  row: 0x184,
  mode: 0x185,
  scan: 0x186,
  sound: 0x187,
  view: 0x188,
  lo: 0x189,
  hi: 0x18a,
  pointerX: 0x18b,
  pointerY: 0x18c,
  sweep: 0x18d,
  layout: 0x18e,
  /** RTC: the time, the timelapse, then the date. */
  hour: 0x1c0,
  minute: 0x1c1,
  second: 0x1c2,
  timelapse: 0x1c3,
  /** RTC calendar: day of month, month, year since 2000, weekday (0 Sunday). */
  day: 0x1c4,
  month: 0x1c5,
  year: 0x1c6,
  weekday: 0x1c7,
  rate: 0x1d0,
  rail: 0x1d1,

  // SND: mixer, score, voice and amplifier, then the noise channel.
  lead: 0x200,
  bass: 0x201,
  pad: 0x202,
  attack: 0x203,
  swing: 0x204,
  tone: 0x206,
  echo: 0x207,
  repeat: 0x208,
  delay: 0x209,
  mixGate: 0x20a,
  tempo: 0x20b,
  pattern: 0x20c,
  bar: 0x20d,
  beat: 0x20e,
  loop: 0x20f,
  harmony: 0x210,
  melody: 0x218,
  pitch: 0x258,
  wave: 0x259,
  tail: 0x25a,
  level: 0x25b,
  pan: 0x25c,
  hiss: 0x25d,
  gust: 0x25e,
  sfx: 0x25f,
  grain: 0x260,
  /** Contact map: pressure on the glass, 32 × 20. */
  faults: 0x280,

  // Console: names, the address line, keys, registers, links, then the
  // font and the text screen it draws.
  string: 0x500,
  name: 0x510,
  terminal: 0x520,
  target: 0x550,
  keys: 0x580,
  cols: 0x590,
  rows: 0x591,
  pageView: 0x592,
  scroll: 0x593,
  page: 0x594,
  links: 0x595,
  selected: 0x596,
  pointerCol: 0x597,
  pointerRow: 0x598,
  events: 0x599,
  keyWrite: 0x59a,
  keyRead: 0x59b,
  out: 0x59c,
  outArg: 0x59d,
  edit: 0x59e,
  total: 0x59f,
  speed: 0x5a0,
  length: 0x5a1,
  caret: 0x5a2,
  hold: 0x5a3,
  tint: 0x5a4,
  linkTable: 0x5c0,
  request: 0x680,
  font: 0x700,
  screen: 0xb00,

  // Scene: the landscape, its buildings and hues, the weather, and the
  // palette, right before the scenery they draw.
  world: 0x1000,
  seed: 0x1001,
  height: 0x1002,
  width: 0x1003,
  sky: 0x1004,
  auto: 0x1005,
  rotate: 0x1006,
  roof: 0x1008,
  towers: 0x1009,
  blocks: 0x100a,
  spread: 0x100b,
  hue: 0x100c,
  rain: 0x1010,
  fog: 0x1011,
  wind: 0x1012,
  weather: 0x1013,
  entropy: 0x1014,
  rainTarget: 0x1018,
  fogTarget: 0x1019,
  windTarget: 0x101a,
  /** Set by the firmware when lightning strikes: its distance. */
  strike: 0x101b,
  palette: 0x10a0,
  video: 0x1100,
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
  SCREEN_SIZE = 0x500,
  /** 32 RGB triplets. */
  PALETTE_END = M.palette + 96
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
  [M.code, 'Reset'],
  [M.variables, 'Variables'],
  [M.stack, 'Stack'],
  [M.ticks, 'Devices'],
  [M.layout, 'Panel'],
  [M.layout + 1, 'Spare'],
  [M.hour, 'RTC'],
  [M.weekday + 1, 'Spare'],
  [M.rate, 'Clock'],
  [M.rail, 'Power'],
  [M.rail + 1, 'Spare'],
  [M.lead, 'SND'],
  [M.level, 'Amp'],
  [M.hiss, 'SND noise'],
  [M.grain + 1, 'Spare'],
  [M.faults, 'Glass'],
  [M.string, 'URL'],
  [M.name, 'Name'],
  [M.terminal, 'Address'],
  [M.target, 'Target'],
  [M.keys, 'Keys'],
  [M.cols, 'Console'],
  [M.tint + 1, 'Spare'],
  [M.linkTable, 'Links'],
  [M.request, 'Request'],
  [M.request + 64, 'Spare'],
  [M.font, 'Font'],
  [M.screen, 'Text'],
  [M.world, 'Landscape'],
  [M.rotate + 1, 'Spare'],
  [M.roof, 'Architecture'],
  [M.hue, 'Hues'],
  [M.rain, 'Weather'],
  [M.strike + 1, 'Spare'],
  [M.palette, 'Colors'],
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
    if (
      ((addr >= M.terminal && addr < M.font) || (addr >= M.screen && addr < M.screen + SCREEN_SIZE)) &&
      this.ram[addr] !== (value & 255)
    )
      this.consoleRevision++
    super.write(addr, value)
    if (addr >= M.mirror && addr < this.ram.length) this.onMirrorWrite?.(addr - M.mirror, value)
    if (
      (addr >= M.palette && addr < PALETTE_END) ||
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
  private fade = new Float32Array(9)
  /**
   * SND's controls and the bits of each you'd hear go: the high bits of a
   * level or a time, any step of a pattern, the low bits of the wave and
   * the loop. Its playback position is left out; it's rewritten every step.
   */
  private static sndControls: [number, number][] = [
    [M.lead, 0xe0], [M.bass, 0xe0], [M.pad, 0xe0], [M.attack, 0xf0], [M.swing, 0xf0],
    [M.tone, 0xf0], [M.echo, 0xf0], [M.repeat, 0xf0], [M.delay, 0xf0], [M.mixGate, 0xff],
    [M.tempo, 0xf0], [M.pattern, 0xff], [M.loop, 0x0f],
  ]
  private static sndVoice: [number, number][] = [
    [M.pitch, 0xf0], [M.wave, 0x03], [M.tail, 0xf0], [M.level, 0xe0], [M.pan, 0xf0],
  ]
  /**
   * Below the rail's comfortable level, memory starts to forget: bits flip
   * at random, faster the deeper the sag. Depth runs from 0 (healthy) to 1
   * (well into a brownout). The scenery heals at the next scene, the text
   * when the firmware next draws the page, the address line as the typist
   * corrects it, the palette and SND when they're reset. The font and the
   * favicon stay broken until the machine restarts. SND is opt in.
   */
  sag(depth: number, dt: number, rng = Math.random, snd = false) {
    const r = this.ram
    const shown = r[M.cols] * r[M.rows]
    // Where it lands, how many bytes, flips a second at full depth, and the bits that can flip.
    const parts: [number, number, number, number][] = [
      [M.video, M.icon - M.video, 900, 0x1f],
      [M.screen, Math.min(shown, SCREEN_SIZE), 10, 0x7f],
      [M.terminal, Math.max(1, r[M.length]), 3, 0x7f],
      [M.font, M.screen - M.font, 4, 0x3f],
      [M.palette, 96, 2, 0xff],
      [M.icon, 256, 3, 0x9f],
      // SND: its score; its controls and voice follow below.
      [M.harmony, snd ? M.pitch - M.harmony : 0, 1.5, 0xff],
    ]
    parts.forEach(([start, size, rate, mask], k) => {
      if (size <= 0) return
      this.fade[k] = Math.min(this.fade[k] + depth * dt * rate, 200)
      const bits = [0, 1, 2, 3, 4, 5, 6, 7].filter((b) => mask & (1 << b))
      for (; this.fade[k] >= 1; this.fade[k]--) {
        const at = start + Math.floor(rng() * size)
        this.write(at, r[at] ^ (1 << bits[Math.floor(rng() * bits.length)]))
      }
    })
    if (!snd) return
    for (const [k, list, rate] of [[7, Machine.sndControls, 1.5], [8, Machine.sndVoice, 0.5]] as const) {
      this.fade[k] = Math.min(this.fade[k] + depth * dt * rate, 200)
      for (; this.fade[k] >= 1; this.fade[k]--) {
        const [at, mask] = list[Math.floor(rng() * list.length)]
        const bits = [0, 1, 2, 3, 4, 5, 6, 7].filter((b) => mask & (1 << b))
        this.write(at, r[at] ^ (1 << bits[Math.floor(rng() * bits.length)]))
      }
    }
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
