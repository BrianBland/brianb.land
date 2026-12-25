import { test } from 'node:test'
import assert from 'node:assert/strict'
import { F, M, Machine } from '../src/machine.ts'
import { Timing, supply } from '../src/timing.ts'
import { Sequencer } from '../src/sequencer.ts'
import { initFont, fontChars } from '../src/display.ts'
import { recipes } from '../src/landscape.ts'
import { boardPoint, Circuit, inputSample } from '../src/interference.ts'
import { Signals, wire, nearest, ports } from '../src/signals.ts'
import { cellAddress, score, Synth, output, mixGain, noteName } from '../src/audio.ts'

test('a scaled and offset board maps a fingertip directly into backing pixels', () => {
  const box = { left: 14, top: 63, width: 360, height: 720 } as DOMRect
  assert.deepEqual(boardPoint(box, 720, 1440, 104, 603), { x: 180, y: 1080 })
})
test('the closest segment wins when two traces fit under a finger', () => {
  const paths = [
    wire(new Int16Array(0), 1, [
      [0, 0],
      [100, 0],
      [150, 50],
    ]),
    wire(new Int16Array(0), 2, [
      [0, 6],
      [100, 6],
    ]),
  ]
  assert.equal(nearest(paths, 30, 5, 12), 2)
  assert.equal(nearest(paths, 130, 30, 12), 1)
  assert.equal(nearest(paths, 200, 60, 12), -1)
})
test('a live trace changes a real seed byte and carries the pulse through the core to A', () => {
  const machine = new Machine(),
    signals = new Signals()
  const board = {
    machine,
    signals,
    display: { pixels: { width: 128, height: 72 } },
    traces: [
      wire(new Int16Array(0), 3, [
        [0, 20],
        [80, 20],
      ]),
    ],
    targets: [
      { x: 200, y: 200, w: 20, h: 20, name: 'CPU' },
      { x: 250, y: 200, w: 20, h: 20, name: 'Scene' },
    ],
  }
  const contact = new Circuit(board)
  assert.ok(contact.touch(38, 17))
  assert.equal(machine.ram[M.seed], 0)
  contact.advance(0.24)
  assert.equal(machine.ram[M.seed], 8)
  assert.equal(signals.lights[1], 1)
  contact.advance(0.31)
  assert.equal(signals.lights[0], 1)
  contact.advance(0.36)
  assert.equal(signals.lights[5], 1)
})
test('scene, seed and arpeggio mask drive the score', () => {
  const r = new Machine().ram
  const phrase = () => Array.from({ length: 8 }, (_, step) => score(r, step))
  const first = phrase()
  assert.deepEqual(first, phrase())
  r[M.seed] = 1
  assert.notDeepEqual(
    phrase().map((s) => s.note),
    first.map((s) => s.note),
  )
  r[M.world] ^= 1
  assert.notDeepEqual(score(r, 0).chord, first[0].chord)
  r[M.pattern] = 0x81
  assert.deepEqual(
    phrase().map((s) => s.play),
    [true, false, false, false, false, false, false, true],
  )
})

test('direct and relayed display shorts write through the same full-board feedback hook', () => {
  for (const lane of [10, 19, 26, 31, 75, 84]) {
    const machine = new Machine()
    const signals = new Signals()
    const contact = new Circuit({
      machine,
      signals,
      display: { pixels: { width: 128, height: 72 } },
      targets: Array.from({ length: 8 }, (_, i) => ({
        x: i * 50,
        y: 80,
        w: 20,
        h: 20,
        name: String(i),
      })),
      traces: [
        wire(new Int16Array(0), lane, [
          [0, 0],
          [100, 0],
        ]),
      ],
    })
    const changed = new Set<number>()
    machine.onMirrorWrite = (index, value) => {
      assert.equal(machine.ram[M.mirror + index], value)
      changed.add(index)
    }
    assert.ok(contact.touch(40, 0))
    contact.advance(0.23)
    if (lane < 20) {
      assert.equal(signals.lights[5], 1)
      assert.equal(changed.size, 0)
      contact.advance(0.31)
    }
    assert.equal(signals.lights[6], 1)
    assert.equal(changed.size, 512)
    contact.advance(1)
    assert.equal(contact.jobs.length, 0)
    changed.clear()
    assert.ok(contact.touch(300, 80))
    assert.equal(changed.size, 512)
  }
})

test('the play control retries a suspended audio context without clearing the sound bit', () => {
  const r = new Machine().ram
  const synth = new Synth(r)
  let attempts = 0
  synth.unlock = () => {
    attempts++
  }
  for (const state of ['suspended', 'interrupted', 'running']) {
    synth.ctx = { state, currentTime: state === 'running' ? 0 : 3 } as AudioContext
    assert.equal(synth.playing, false)
    synth.toggle()
    assert.equal(r[M.sound], 1)
  }
  assert.equal(attempts, 3)
  synth.ctx = { state: 'running', currentTime: 0.25 } as AudioContext
  assert.equal(synth.playing, true)
})

test('mute turns the sound off even before any has played', () => {
  const r = new Machine().ram
  assert.equal(r[M.sound], 1)
  new Synth(r).mute()
  assert.equal(r[M.sound], 0)
})

test('a muted graph rests once its notes ring out, and only undoes its own suspension', () => {
  const r = new Machine().ram
  const synth = new Synth(r) as unknown as Record<string, any>
  const param = { setTargetAtTime() {} }
  const node = { gain: param, frequency: param, pan: param, delayTime: param }
  for (const name of ['master', 'bus', 'send', 'repeat', 'delay', 'mix', 'line', 'cone', 'stereo']) synth[name] = node
  const ctx = (synth.ctx = {
    state: 'running',
    currentTime: 10,
    suspend: async () => void (ctx.state = 'suspended'),
    resume: async () => void (ctx.state = 'running'),
  })
  // A hidden tab or the browser suspended this one. It is not ours to wake.
  ctx.state = 'suspended'
  synth.schedule()
  assert.equal(ctx.state, 'suspended')
  ctx.state = 'running'
  const note = {}
  synth.oscillators.add(note)
  // Muted, the schedule only looks after the graph, so no notes start here.
  r[M.sound] = 0
  const states = [0, 20, 4, 2].map((seconds, i) => {
    if (i === 2) synth.oscillators.delete(note)
    ctx.currentTime += seconds
    synth.schedule()
    return ctx.state
  })
  assert.deepEqual(states, ['running', 'running', 'running', 'suspended'])
  assert.equal(synth.playing, false)
  // A brownout keeps new notes away.
  synth.timing.brownout = true
  r[M.sound] = 1
  synth.schedule()
  assert.equal(ctx.state, 'running')
  assert.equal(synth.playing, true)
})

test('the score can pin each bar and melodic step while other cells still follow the scene', () => {
  const machine = new Machine()
  const r = machine.ram
  const original = score(r, 0)
  machine.write(M.harmony, 5)
  machine.write(M.melody, 8)
  assert.equal(score(r, 0).chordIndex, 4)
  assert.equal(score(r, 0).note, 76)
  assert.equal(score(r, 64).note, 76)
  const other = score(r, 8).chordIndex
  r.set([recipes[2], 92], M.world)
  assert.notEqual(score(r, 8).chordIndex, other)
  assert.equal(score(r, 0).note, 76)
  assert.equal(r[cellAddress(1, 0)], 0)
  r[M.lead] = 0
  r[M.mixGate] = 0
  machine.resetChip()
  assert.equal(r[M.lead], 128)
  assert.equal(r[M.mixGate], 255)
  assert.equal(r[M.seed], 92)
  assert.equal(r[M.harmony], 0)
  assert.equal(r[M.melody], 0)
  r.set([recipes[0], 0], M.world)
  assert.deepEqual(score(r, 0), original)
})

test('speaker leads interrupt output while digitizer shorts affect only the sampled input', () => {
  const machine = new Machine(),
    r = machine.ram
  const contact = new Circuit({
    machine,
    signals: new Signals(),
    display: { pixels: { width: 128, height: 72 } },
    targets: [],
    traces: [ports.signal, ports.return, ports.x, ports.y, ports.pressure].map((bit, i) =>
      wire(new Int16Array(0), bit, [
        [40 * i, 0],
        [40 * i, 50],
      ]),
    ),
  })
  const a = machine.analog
  const dry = output(r, a, 0.05)
  const scoreBefore = score(r, 0)
  for (let i = 0; i < 5; i++) {
    assert.ok(contact.touch(40 * i, 20))
    assert.equal(a[F.drop + i], 255)
    const wet = output(r, a, 0.05)
    assert.deepEqual(score(r, 0), scoreBefore)
    assert.deepEqual(
      Object.keys(dry).filter((key) => wet[key as keyof typeof wet] !== dry[key as keyof typeof dry]),
      [['volume'], ['damp'], [], [], []][i],
    )
    inputSample(r, a, 30, 60, 0, 0.5)
    const input = [r[M.pointerX], r[M.pointerY], r[M.pressure]]
    assert.deepEqual(
      input.map((value, j) => value !== [30, 60, 0][j]),
      [i === 2, i === 3, i === 4],
    )
    contact.advance(2)
    inputSample(r, a, 30, 60, 0, 0.5)
    assert.deepEqual([r[M.pointerX], r[M.pointerY], r[M.pressure]], [30, 60, 0])
    assert.deepEqual(output(r, a, 0.05), dry)
  }
})

test('the mix gate belongs to SND and never changes the amplifier or the melody', () => {
  const machine = new Machine()
  const r = machine.ram
  const initial = score(r, 1)
  machine.write(M.mixGate, 0x80)
  r[M.beat] = 1
  assert.equal(mixGain(r), 0)
  assert.equal(output(r, machine.analog, 0).volume, 1)
  assert.deepEqual(score(r, 1), initial)
  machine.resetSpeaker()
  assert.equal(mixGain(r), 0)
  r[M.beat] = 0
  assert.equal(mixGain(r), 1)
})

test('the edit cursor and 64 cells are independent of playback and neighboring devices', () => {
  const m = new Machine(),
    r = m.ram
  const seq = new Sequencer()
  seq.choose(m, { bar: '2' })
  seq.choose(m, { step: '5' })
  r[M.bar] = 6
  r[M.beat] = 1
  seq.choose(m, { note: '9' })
  assert.equal(seq.address, cellAddress(2, 5))
  assert.equal(score(r, 21).play, false)
  assert.equal(r[cellAddress(6, 5)], 0)
  seq.choose(m, { note: '6' })
  const n = score(r, 21).note
  seq.choose(m, { shift: '1' })
  assert.equal(score(r, 21).note, n + 1)
  seq.choose(m, { note: '0' })
  assert.equal(r[seq.address], 0)
  for (let k = 1; k <= 6; k++) {
    m.write(M.harmony, k)
    const chord = score(r, 0).chord
    assert.equal(new Set(Array.from({ length: 8 }, (_, i) => noteName(chord, i))).size, 8)
  }
  const end = cellAddress(7, 7)
  m.write(end, 84)
  initFont(r)
  assert.equal(score(r, 63).note, 84)
  assert.equal(r[M.pitch], 128)
  assert.ok(M.font + fontChars.length * 9 <= M.screen)
  m.resetSpeaker()
  assert.equal(r[end], 84)
  m.write(M.pan, 1)
  m.resetChip()
  assert.equal(r[end], 0)
  assert.equal(r[M.pan], 1)
})

test('clock and power shorts recover in wall time even if the clock stops', () => {
  const m = new Machine(),
    r = m.ram,
    signals = new Signals()
  const contact = new Circuit({
    machine: m,
    signals,
    display: { pixels: { width: 128, height: 72 } },
    targets: [],
    traces: [],
  })
  const timing = new Timing(),
    a = m.analog
  assert.equal(timing.advance(r, a, 0, 1), 1)
  contact.inject(9, 0.2, 0.2)
  assert.ok(timing.advance(r, a, 0, 1) < 1)
  assert.equal(timing.voltage, 1)
  contact.inject(10, 0.2, 0.2)
  assert.equal(timing.advance(r, a, 0, 1), 0)
  assert.ok(timing.brownout)
  for (let i = 0; i < 480; i++) contact.advance(1 / 120)
  assert.equal(timing.advance(r, a, 4, 1), 1)
  assert.equal(timing.brownout, false)
  m.write(M.rate, 28)
  assert.equal(timing.advance(r, a, 5, 1), 0.5)
  m.write(M.rail, 0)
  assert.equal(timing.advance(r, a, 6, 1), 0)
  m.write(M.rail, 255)
  assert.equal(supply(r, a, 7).speed, 0.5)
})

test('the regulator trace preserves dips across recovery and ages them out in real time', () => {
  const timing = new Timing(),
    m = new Machine(),
    r = m.ram,
    a = m.analog
  timing.advance(r, a, 0, 0)
  r[M.rail] = 0
  timing.advance(r, a, 0.1, 0.1)
  assert.equal(timing.railTrace.at(-1), 0)
  r[M.rail] = 255
  timing.advance(r, a, 0.2, 0.1)
  assert.equal(timing.railTrace.at(-5), 0)
  assert.equal(timing.railTrace.at(-1), 1)
  timing.advance(r, a, 3.3, 0.1)
  assert.ok(timing.railTrace.every((v) => v === 1))
})

test('RTC shows the time then the date, and RAM the firmware variables', async () => {
  const { rows } = await import('../src/memory.ts')
  assert.deepEqual(rows(4), [M.hour, M.minute, M.second, M.timelapse, M.day, M.month, M.year, M.weekday])
  assert.equal(rows(3)[0], M.variables)
})
