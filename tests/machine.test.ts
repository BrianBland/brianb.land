import { gradedPalette } from '../src/palette.ts'
import { landscape, architecture } from '../src/landscape.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { F, M, Machine, PROBE, REGS, title, recipes, COLS, cString, worlds } from '../src/machine.ts'
import { Clock } from '../src/environment.ts'

const line = (m: Machine) => cString(m.ram, M.terminal)
const run = (m: Machine, frames: number) => {
  for (let i = 0; i < frames; i++) m.frame()
}

test('boot firmware types the address and blinks after it', () => {
  const m = new Machine(),
    r = m.ram
  for (let t = 0; t < 120; t++) {
    m.frame()
    assert.equal(m.fault, '')
    assert.equal(r[M.cursor], r[M.ticks] & 32)
  }
  assert.equal(line(m), title + '/')
  assert.equal(r[M.length], 12)
})
test('scanout repairs damage and releases stress', () => {
  const m = new Machine()
  const cell = M.faults + 10 * COLS + 16
  m.scar(0.5, 0.5, 244)
  m.ram[M.stress] = 40
  assert.equal(m.ram[cell], 244)
  for (let i = 0; i < 20; i++) m.frame()
  assert.equal(m.ram[cell], 0)
  for (let i = 0; i < 640; i++) m.frame()
  assert.equal(m.ram[M.stress], 0)
})
test('an edited host name reaches the address line, and a stuck program is cut off', () => {
  const m = new Machine()
  m.write(M.string, 65)
  run(m, 20)
  assert.equal(m.ram[M.terminal], 65)
  m.bus.setUint32(M.code, 0x6f, true) // jal zero, 0
  m.pc = M.code
  const before = m.cycles
  m.frame()
  assert.equal(m.cycles - before, m.budget)
})

test('name and URL alternate and a text hold preserves live edits', () => {
  const m = new Machine()
  run(m, 620)
  assert.equal(line(m), 'Brian Bland/')
  run(m, 560)
  assert.equal(line(m), title + '/')
  m.write(M.hold, 1)
  m.write(M.terminal, 65)
  run(m, 1200)
  assert.equal(line(m), 'Arianb.land/')
})

test('the line is retyped like a person would: walk, backspace, type', () => {
  const m = new Machine(),
    r = m.ram
  const lines: string[] = []
  let caret = 0
  for (let i = 0; i < 1300; i++) {
    m.frame()
    assert.equal(m.fault, '')
    assert.ok(r[M.caret] <= r[M.length])
    // The cursor never jumps.
    assert.ok(Math.abs(r[M.caret] - caret) <= 1, 'caret ' + caret + ' → ' + r[M.caret])
    caret = r[M.caret]
    if (lines.at(-1) !== line(m)) lines.push(line(m))
  }
  const morph = lines.slice(lines.indexOf(title + '/'))
  assert.deepEqual(morph.slice(0, 7), [
    'brianb.land/',
    'rianb.land/',
    'Brianb.land/',
    'Brianbland/',
    'Brianland/',
    'Brian land/',
    'Brian Bland/',
  ])
  assert.equal(morph.at(-1), title + '/')
})
test('RV32E executes signed arithmetic and traps reserved registers and invalid instructions', () => {
  const m = new Machine()
  const run = (word: number) => {
    m.bus.setUint32(m.pc, word, true)
    m.step()
  }
  run(0xfff00513) // addi a0, zero, -1
  run(0x00155593) // srli a1, a0, 1
  run(0x40155613) // srai a2, a0, 1
  assert.equal(m.reg(10), -1)
  assert.equal(m.reg(11), 0x7fffffff)
  assert.equal(m.reg(12), -1)
  run(0x00000813) // x16 is unavailable
  assert.ok(m.fault)
  const pc = m.pc
  run(0)
  assert.equal(m.pc, pc)
  run(0x00100013) // addi zero, zero, 1
  assert.equal(m.reg(0), 0)
  assert.equal(m.fault, '')
})
test('a scene bit changes the rendered palette without rewriting the source colors', () => {
  const m = new Machine()
  const image = (seed: number) => {
    const pixels = new Uint8Array(160 * 100)
    landscape(pixels, 160, 100, m.ram[M.world], seed)
    assert.ok(pixels.every((x) => x < 32))
    return pixels
  }
  const initial = image(0)
  const palette = m.ram.slice(M.palette, M.palette + 96)
  m.write(M.world, m.ram[M.world] ^ 1)
  assert.deepEqual(m.ram.slice(M.palette, M.palette + 96), palette)
  assert.notDeepEqual(gradedPalette(m.ram), palette)
  assert.notDeepEqual(image(0), initial)
  for (const [i, flags] of recipes.entries()) {
    assert.equal(flags & 3, i)
    m.write(M.world, flags)
    assert.deepEqual(image(5), image(5))
    assert.notDeepEqual(image(5), image(0))
  }
})

test('hue bytes are scene-local and the shared palette survives rerolls', () => {
  const m = new Machine(),
    r = m.ram
  const original = recipes.map((_, i) => gradedPalette(r, i))
  m.write(M.hue + 1, 42)
  for (let i = 0; i < 4; i++) {
    const rendered = gradedPalette(r, i)
    assert.equal(
      original[i].every((v, k) => v === rendered[k]),
      i !== 1,
    )
    assert.deepEqual(rendered.slice(48, 54), original[0].slice(48, 54))
  }
  m.write(M.palette + 18, 215)
  for (let i = 0; i < 4; i++) {
    m.setScene(i, 42)
    assert.notDeepEqual(gradedPalette(r).slice(18, 21), original[i].slice(18, 21))
  }
  m.reroll()
  assert.equal(r[M.palette + 18], 215)
  assert.equal(r[M.hue + 1], 42)
  m.resetColors()
  assert.deepEqual(gradedPalette(r, 1), original[1])
})

test('architecture registers raise buildings only where the scene asks for them', () => {
  const w = 240,
    h = 160
  const sites = (world: number, arch?: number[]) => {
    const extras = { sites: [] as number[] }
    landscape(new Uint8Array(w * h), w, h, recipes[world], 42, 64, 64, 0x88, extras, arch ?? architecture[world])
    return extras
  }
  // The wilderness stays empty until someone writes a building height.
  assert.equal(sites(0).sites.length, 0)
  assert.ok(sites(0, [0x00, 80, 64, 0xcf]).sites.length > 0)
  for (const world of [1, 2, 3]) assert.ok(sites(world).sites.length > 0, worlds[world])
  // Cover marks terrain, and the sky above it stays open.
  const { cover } = sites(2)
  assert.equal(cover![0], 0)
  assert.equal(cover![(h - 1) * w + w / 2], 1)
  // A scene change loads that scene's architecture.
  const m = new Machine()
  m.setScene(3, 1)
  assert.deepEqual(Array.from(m.ram.subarray(M.roof, M.roof + 4)), architecture[3])
})

test('a timelapse runs the clock fast, stopping keeps its time, and FF rejoins the wall clock', () => {
  const r = new Machine().ram
  const clock = new Clock(new Date(2026, 0, 1, 3, 0, 0))
  r[M.timelapse] = 30
  clock.advance(r, 0)
  clock.advance(r, 2)
  assert.equal(r[M.hour], 4) // 30 minutes a second for two seconds
  r[M.timelapse] = 1
  clock.advance(r, 0)
  assert.equal(r[M.hour], 4)
  r[M.timelapse] = 0xff
  clock.advance(r, 0)
  assert.equal(r[M.timelapse], 1)
  assert.equal(r[M.hour], new Date().getHours())
})

test('registers and faults sit off the bus, where only the debugger reaches them', () => {
  const m = new Machine()
  const run = (word: number) => {
    m.bus.setUint32(m.pc, word, true)
    m.step()
  }
  const ram = m.ram.slice()
  run(0x05500513) // addi a0, zero, 0x55
  assert.equal(m.reg(10), 0x55)
  assert.equal(m.peek(REGS + 40), 0x55)
  m.poke(REGS + 40, 0x66)
  assert.equal(m.reg(10), 0x66)
  m.poke(PROBE + F.drift, 200)
  assert.equal(m.analog[F.drift], 200)
  // Nothing above but the instruction words landed in RAM.
  const changed = [...m.ram.keys()].filter((i) => m.ram[i] !== ram[i])
  assert.ok(changed.every((i) => i >= M.code && i < M.code + 0x100), String(changed))
  run(0x000205b7) // lui a1, 0x20: the register window
  run(0x00a5a023) // sw a0, 0(a1)
  assert.match(m.fault, /Trap/)
})

test('a sagging rail flips bits in what the display reads, and SND only when asked', () => {
  const m = new Machine()
  m.ram[M.length] = 12
  const before = m.ram.slice()
  m.sag(0, 1)
  assert.deepEqual(m.ram, before)
  let seed = 1
  const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 50; i++) m.sag(1, 0.1, rng)
  const changed = [...m.ram.keys()].filter((i) => m.ram[i] !== before[i])
  const within = (i: number, a: number, b: number) => i >= a && i < b
  assert.ok(changed.some((i) => within(i, M.video, M.icon)))
  assert.ok(changed.some((i) => within(i, M.screen, M.screen + 0x500)))
  assert.ok(changed.some((i) => within(i, M.terminal, M.terminal + 12)))
  for (const [a, b] of [[M.font, M.screen], [M.palette, M.palette + 96], [M.icon, M.mirror]])
    assert.ok(changed.some((i) => within(i, a, b)))
  const regions = [[M.video, M.icon], [M.screen, M.screen + 0x500], [M.terminal, M.terminal + 12], [M.font, M.screen], [M.palette, M.palette + 96], [M.icon, M.mirror]]
  assert.ok(changed.every((i) => regions.some(([a, b]) => within(i, a, b))))
  const snd = m.ram.slice(M.lead, M.hiss)
  for (let i = 0; i < 50; i++) m.sag(1, 0.1, rng, true)
  assert.notDeepEqual(m.ram.slice(M.lead, M.hiss), snd)
})
