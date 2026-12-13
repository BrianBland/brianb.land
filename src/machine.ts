import { Core, ENTRY, PC } from './core.ts'
import { boot } from './boot.ts'
export { hex } from './core.ts'
export const M = {
  PC,
  terminal: 0x40,
  world: 0x50,
  seed: 0x51,
  speed: 0x52,
  height: 0x53,
  width: 0x54,
  auto: 0x55,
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
  drop: 0xf9,
  damp: 0xfa,
  modX: 0xfb,
  modY: 0xfc,
  modP: 0xfd,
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
  rate: 0x2e0,
  drift: 0x2e1,
  rail: 0x2e2,
  ripple: 0x2e3,
  clockFault: 0x2e4,
  powerFault: 0x2e5,
  font: 0x300,
  faults: 0x600,
  video: 0x1000,
  mirror: 0xdc00,
} as const
export const COLS = 64,
  ROWS = 40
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
export const recipes = [0xcc, 0x09, 0x8a, 0x9b]
export const regions = [
  [0, 'Registers'],
  [M.terminal, 'Terminal'],
  [M.world, 'Landscape'],
  [M.layout, 'Panel'],
  [M.PC, 'Program counter'],
  [M.string, 'URL'],
  [M.name, 'Name'],
  [M.palette, 'Colors'],
  [M.ticks, 'Devices'],
  [M.code, 'Firmware'],
  [M.lead, 'SND'],
  [M.level, 'Amp'],
  [M.rate, 'Clock'],
  [M.rail, 'Power'],
  [M.font, 'Font'],
  [M.faults, 'Glass'],
  [M.video, 'Scenery'],
  [M.mirror, 'Mirror'],
] as const

export class Machine extends Core {
  frames = 0
  videoRevision = 0
  onMirrorWrite?: (index: number, value: number) => void
  constructor() {
    super()
    const r = this.ram
    r.set(boot, M.code)
    r.set(new TextEncoder().encode(title), M.string)
    r.set(new TextEncoder().encode('Brian Bland'), M.name)
    r[M.tint] = 16
    r[M.auto] = 15
    r[M.sound] = 1
    r[M.rate] = 128
    r[M.rail] = 255
    this.resetMusic()
    r[M.sky] = 0x88
    r[M.height] = r[M.width] = 64
    r[M.speed] = 6
    r[M.world] = recipes[0]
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
    this.ram.fill(0, M.drop, M.damp + 1)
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
  write(addr: number, value: number) {
    super.write(addr, value)
    if (addr >= M.mirror && addr < this.ram.length) this.onMirrorWrite?.(addr - M.mirror, value)
    if (
      (addr >= M.palette && addr < M.ticks) ||
      (addr >= M.video && addr < M.mirror) ||
      (addr >= M.hue && addr < M.hue + 4)
    )
      this.videoRevision++
  }
  blank() {
    super.blank()
    this.frames++
    const r = this.ram
    for (let j = 0; j < 10; j++) {
      const index = M.faults + (r[M.row] % ROWS) * COLS
      r[M.row] = (r[M.row] + 1) % ROWS
      for (let p = index; p < index + COLS; p++) if (r[p]) this.write(p, Math.max(0, r[p] - 105))
    }
    this.lastRead = M.video + ((r[M.ticks] * 239 + r[M.row]) % (M.mirror - M.video))
    r[M.scan] = r[this.lastRead]
  }
  scar(x: number, y: number, amount: number) {
    const col = Math.min(COLS - 1, Math.floor(Math.max(0, x) * COLS))
    const row = Math.min(ROWS - 1, Math.floor(Math.max(0, y) * ROWS))
    this.write(M.faults + row * COLS + col, amount)
  }
}
