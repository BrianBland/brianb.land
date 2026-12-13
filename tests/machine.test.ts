import { gradedPalette } from '../src/palette.ts'
import { landscape } from '../src/landscape.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { M, Machine, title, recipes } from '../src/machine.ts'

test('boot firmware types from memory and blinks after the terminator', () => {
  const m = new Machine(),
    r = m.ram
  for (let t = 0; t < 180; t++) {
    m.frame()
    assert.equal(r[M.length], Math.max(0, Math.min(11, Math.floor((t - 9) / 6) + 1)))
    assert.equal(r[M.cursor], (t + 1) & 32)
  }
  assert.equal(new TextDecoder().decode(r.slice(M.terminal, M.terminal + 11)), title)
})
test('scanout repairs damage and releases stress', () => {
  const m = new Machine()
  m.scar(0.5, 0.5, 244)
  m.ram[M.stress] = 40
  assert.equal(m.ram[M.faults + 20 * 64 + 32], 244)
  for (let i = 0; i < 12; i++) m.frame()
  assert.equal(m.ram[M.faults + 20 * 64 + 32], 0)
  for (let i = 0; i < 640; i++) m.frame()
  assert.equal(m.ram[M.stress], 0)
  assert.equal(m.ram[M.faults + 20 * 64 + 32], 0)
})
test('an edited program can change output or loop safely', () => {
  const m = new Machine()
  m.write(M.string, 65)
  for (let i = 0; i < 10; i++) m.frame()
  assert.equal(m.ram[M.terminal], 65)
  m.bus.setUint32(M.code, 0x6f, true) // jal zero, 0
  m.pc = M.code
  const before = m.cycles
  m.frame()
  assert.equal(m.cycles - before, 256)
})

test('name and URL alternate and a text hold preserves live edits', () => {
  const m = new Machine()
  const advance = (frames: number) => {
    for (let i = 0; i < frames; i++) m.frame()
  }
  const line = () => String.fromCharCode(...m.ram.slice(M.terminal, M.terminal + 11))
  advance(620)
  assert.equal(line(), 'Brian Bland')
  advance(560)
  assert.equal(line(), title)
  m.write(M.hold, 1)
  m.write(M.terminal, 65)
  advance(1200)
  assert.equal(line(), 'Arianb.land')
})

test('the cursor travels one cell at a time and the tail shifts during backspace', () => {
  const m = new Machine(),
    r = m.ram
  const lines: string[] = []
  let prior = 0
  for (let i = 0; i < 1220; i++) {
    m.frame()
    assert.equal(m.fault, '')
    const caret = r[M.caret],
      n = r[M.length]
    assert.ok(Math.abs(caret - prior) <= 1)
    assert.ok(caret <= n)
    prior = caret
    const line = String.fromCharCode(...r.slice(M.terminal, M.terminal + n))
    if (lines.at(-1) !== line) lines.push(line)
  }
  assert.deepEqual(lines.slice(-11), [
    title,
    'rianb.land',
    'Brianb.land',
    'Brianland',
    'Brian land',
    'Brian Bland',
    'rian Bland',
    'brian Bland',
    'brianland',
    'brianbland',
    title,
  ])
  assert.equal(prior, 11)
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
  const palette = m.ram.slice(M.palette, M.ticks)
  m.write(M.world, m.ram[M.world] ^ 1)
  assert.deepEqual(m.ram.slice(M.palette, M.ticks), palette)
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
