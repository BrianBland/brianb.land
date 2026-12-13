import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bleed, fracture } from '../src/glass/cracks.ts'
import { Membrane } from '../src/glass/membrane.ts'
import { Machine, M } from '../src/machine.ts'
import { landscape, random } from '../src/landscape.ts'
test('a pressed membrane deepens under load, lags in the fluid and settles flat', () => {
  const m = new Membrane()
  m.resize(60, 40)
  const load = { x: 30, y: 20, radius: 6, force: 1 }
  const at = (x: number, y: number) => m.height[y * 60 + x]
  for (let i = 0; i < 30; i++) m.step(1 / 60, load)
  assert.ok(at(30, 20) > 0.6 && at(30, 20) < 1.3)
  assert.ok(at(30, 20) > at(36, 20) && at(36, 20) > at(50, 20))
  assert.ok(m.pool[20 * 60 + 30] > 0.2)
  // Release. The glass springs back quickly and the fluid drains slowly.
  for (let i = 0; i < 12; i++) m.step(1 / 60, null)
  assert.ok(Math.abs(at(30, 20)) < 0.15)
  assert.ok(m.pool[20 * 60 + 30] > 0.1)
  for (let i = 0; i < 900 && m.active; i++) m.step(1 / 60, null)
  assert.ok(!m.active)
  assert.ok(m.height.every(Number.isFinite) && m.pool.every((p) => p >= 0 && p < 0.01))
})
test('with reduced motion the bruise follows the finger and clears on release', () => {
  const m = new Membrane()
  m.resize(40, 40)
  m.step(1 / 60, { x: 20, y: 20, radius: 5, force: 1 }, true)
  assert.ok(m.height[20 * 40 + 20] > 0.9 && m.active)
  m.step(1 / 60, null, true)
  assert.ok(!m.active && m.height.every((z) => z === 0))
})
test('a moving load leaves a fading trail behind it', () => {
  const m = new Membrane()
  m.resize(80, 30)
  for (let i = 0; i < 60; i++) m.step(1 / 60, { x: 10 + i, y: 15, radius: 5, force: 1 })
  const pool = (x: number) => m.pool[15 * 80 + x]
  assert.ok(pool(60) > pool(40) && pool(40) > pool(15))
  assert.ok(pool(40) > 0.02)
})
test('cracks radiate from the impact and cut the glass into shards', () => {
  const f = fracture(400, 300, 0.6, 800, 600, 7)
  assert.deepEqual([f.x, f.y], [0.5, 0.5])
  assert.ok(f.cracks.length > 8 && f.shards.length >= 5)
  for (const c of f.cracks) assert.ok(c.points.every(([x, y]) => x > -0.1 && x < 1.1 && y > -0.1 && y < 1.1))
  assert.deepEqual(fracture(400, 300, 0.6, 800, 600, 7), f)
  const small = fracture(400, 300, 0.1, 800, 600, 7)
  const extent = (fr: typeof f) =>
    Math.max(...fr.cracks.flatMap((c) => c.points.map(([x, y]) => Math.hypot(x - 0.5, (y - 0.5) * 0.75))))
  assert.ok(extent(f) > extent(small))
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
