import { test } from 'node:test'
import assert from 'node:assert/strict'
import { magnification } from '../src/lens.ts'
import { bleed } from '../src/blackout.ts'
import { Panel } from '../src/panel.ts'
import { Machine, M } from '../src/machine.ts'
import { landscape, random } from '../src/landscape.ts'
test('subpixels fail in place, heal independently and clear in a bounded time', () => {
  const panel = new Panel()
  panel.resize(390, 844)
  panel.damage(195, 549, 78, 0)
  const at = (x: number, y: number) =>
    3 * (Math.floor(y / panel.pitch) * panel.cols + Math.floor(x / panel.pitch))
  const k = at(195, 549)
  const center = panel.deadlines.slice(k, k + 3)
  assert.ok(center.every((t) => t > 180))
  assert.ok(new Set(center).size > 1)
  assert.equal(panel.deadlines[at(195, 461)], 0)
  const fixed = panel.deadlines.slice()
  panel.damage(66, 85, 46, 30)
  assert.deepEqual(panel.deadlines.slice(k, k + 3), fixed.slice(k, k + 3))
  assert.ok(panel.lastRepair < 480)
  panel.clear()
  assert.ok(!panel.deadlines.some(Boolean))
})
test('the depression joins the surrounding display continuously without folding over', () => {
  let last = 0
  for (let i = 1; i <= 100; i++) {
    const q = i / 100
    const displaced = q * magnification(q, 1)
    assert.ok(displaced > last)
    assert.equal(magnification(q, 0), 1)
    last = displaced
  }
  assert.equal(last, 1)
  assert.equal(magnification(2, 1), 1)
})
test('liquid crystal bleed spreads from contact and covers the entire panel', () => {
  for (const [x, y] of [
    [0, 0],
    [90, 160],
    [176, 10],
  ]) {
    const field = bleed(180, 320, x, y)
    assert.equal(field[y * 180 + x], 0)
    assert.ok(field.every((v) => v >= 0 && v <= 1))
    assert.ok(field.includes(1))
    assert.ok(field[(y >= 160 ? 0 : 319) * 180 + 90] > field[y * 180 + x + 1])
  }
})
test('automatic scenes stay within normal ranges even after extreme memory edits', () => {
  const m = new Machine(),
    rng = random(98)
  for (let i = 0; i < 120; i++) {
    const previous = m.ram[M.world] & 3
    m.write(M.width, 255)
    m.write(M.height, 255)
    m.write(M.sky, 0xff)
    m.reroll(rng)
    assert.equal(m.ram[M.sky], 0x88)
    assert.notEqual(m.ram[M.world] & 3, previous)
    assert.ok(m.ram[M.height] >= 57 && m.ram[M.height] <= 71)
    assert.ok(m.ram[M.width] >= 53 && m.ram[M.width] <= 76)
  }
})
test('extreme dimensions produce valid distinct pixel buffers in all settings', () => {
  for (const flags of [0xcc, 0x09, 0x89, 0x8a, 0x9b]) {
    const draw = (v: number, w: number) => {
      const data = new Uint8Array(160 * 240)
      landscape(data, 160, 240, flags, 91, v, w)
      assert.ok(data.every((n) => n < 32))
      return data
    }
    const baseline = draw(64, 64)
    assert.notDeepEqual(baseline, draw(255, 64))
    assert.notDeepEqual(baseline, draw(64, 255))
    assert.notDeepEqual(baseline, draw(0, 0))
  }
})

test('the sky byte controls star brightness and horizon glow independently', () => {
  const width = 240,
    height = 160
  const draw = (sky: number) => {
    const data = new Uint8Array(width * height)
    landscape(data, width, height, 0xcc, 0, 64, 64, sky)
    return data
  }
  const baseline = draw(0x88)
  const upperSky = width * 50
  assert.notDeepEqual(baseline.slice(0, upperSky), draw(0x08).slice(0, upperSky))
  const darkHorizon = draw(0x80)
  assert.deepEqual(baseline.slice(0, upperSky), darkHorizon.slice(0, upperSky))
  assert.notDeepEqual(baseline, darkHorizon)
  assert.ok(draw(0xff).every((pixel) => pixel < 32))
})
