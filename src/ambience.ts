// SND's noise channel: weather you can hear. The firmware drives it through
// three registers, HISS (rain), GUST (wind) and SFX (one-shot thunder and
// foghorn). It joins the chip after the music's tone filter, so the mix gate,
// the amplifier, speaker damping and signal loss, and brownouts all reach
// it. Corrupt a register and the weather sounds wrong.
import { M } from './machine.ts'

/**
 * Every noise is a chain of wave transforms: a source, a sample-and-hold
 * crusher that gives it a cheap sampler's grain, a filter, and a level the
 * registers set.
 */
type Source = () => () => number
type Recipe = {
  source: Source
  seconds: number
  /** Quantizer steps on each side of zero. */
  levels: number
  /** Samples each value is held. */
  hold: number
  filter: [BiquadFilterType, number, number]
}
const white: Source = () => () => Math.random() * 2 - 1
/** A random walk leaking back toward zero: thunder's rumble. */
const brown: Source = () => {
  let walk = 0
  return () => (walk = walk * 0.985 + (Math.random() * 2 - 1) * 0.16)
}
/** Sparse impulses, which read as drops landing nearby. */
const impulses =
  (density: number): Source =>
  () =>
  () =>
    Math.random() < density ? Math.random() * 2 - 1 : 0
const recipes = {
  rain: { source: white, seconds: 2, levels: 15, hold: 4, filter: ['bandpass', 2200, 0.5] },
  // Low passed, each impulse lands as a dull tap on a roof rather than a click.
  patter: { source: impulses(0.0012), seconds: 3, levels: 15, hold: 4, filter: ['lowpass', 1100, 0.8] },
  wind: { source: white, seconds: 2, levels: 15, hold: 4, filter: ['lowpass', 400, 7] },
  rumble: { source: brown, seconds: 4, levels: 15, hold: 4, filter: ['lowpass', 1400, 0.7] },
} satisfies Record<string, Recipe>

/** Source, then crusher: the part of the chain that is rendered ahead of time. */
function render(c: BaseAudioContext, recipe: Recipe) {
  const n = Math.floor(c.sampleRate * recipe.seconds)
  const buffer = c.createBuffer(1, n, c.sampleRate)
  const data = buffer.getChannelData(0)
  const next = recipe.source()
  let held = 0
  for (let i = 0; i < n; i++) {
    if (i % recipe.hold === 0) held = Math.round(next() * recipe.levels) / recipe.levels
    data[i] = held
  }
  return buffer
}

type Bed = { gain: GainNode; filter: BiquadFilterNode }

export class Ambience {
  private ctx?: AudioContext
  private out?: GainNode
  private rain?: Bed
  private patter?: Bed
  private wind?: Bed
  private noise?: AudioBuffer
  private rumble?: AudioBuffer
  private time = 0
  private rested = false
  private ram: Uint8Array
  constructor(ram: Uint8Array) {
    this.ram = ram
  }

  private build(c: AudioContext, input: AudioNode) {
    this.ctx = c
    const out = (this.out = c.createGain())
    // Trim to sit under the music at the amplifier's unity level.
    out.gain.value = 0.78
    out.connect(input)
    this.noise = render(c, recipes.rain)
    this.rumble = render(c, recipes.rumble)
    // Filter and level: the live end of each chain.
    const bed = (recipe: Recipe, buffer = render(c, recipe)): Bed => {
      const source = c.createBufferSource()
      source.buffer = buffer
      source.loop = true
      // Start each bed at a different point so they do not phase together.
      source.start(0, Math.random() * buffer.duration)
      const filter = c.createBiquadFilter()
      ;[filter.type, filter.frequency.value, filter.Q.value] = recipe.filter
      const gain = c.createGain()
      gain.gain.value = 0
      source.connect(filter).connect(gain).connect(out)
      return { gain, filter }
    }
    this.rain = bed(recipes.rain, this.noise)
    this.patter = bed(recipes.patter)
    this.wind = bed(recipes.wind, this.noise)
  }

  /** Follow the noise registers. Call once per animation frame. */
  update(c: AudioContext | undefined, input: AudioNode | undefined, dt: number) {
    const r = this.ram
    // The chip takes its triggers whether or not anything can be heard.
    const fx = r[M.sfx]
    if (fx) r[M.sfx] = 0
    if (!c || !input || c.state !== 'running') {
      this.rested = !!this.ctx
      return
    }
    if (c !== this.ctx) this.build(c, input)
    const now = c.currentTime
    this.time += dt
    // The weather moved on while the context rested, so take it up at once.
    const ease = this.rested ? 0 : 1
    this.rested = false
    const hiss = r[M.hiss] / 255
    this.rain!.gain.gain.setTargetAtTime(hiss * 0.11, now, 0.4 * ease)
    this.rain!.filter.frequency.setTargetAtTime(2600 - hiss * 1400, now, 0.5 * ease)
    // GRAIN sets the patter: bits 0-6 how hard things land (rain is 40, hail
    // 120, snow 0), and bit 7 rings each one like a tiny bell.
    const grain = r[M.grain],
      hard = (grain & 127) / 40
    this.patter!.gain.gain.setTargetAtTime(Math.min(1, Math.min(1, hiss * 2) * 0.55 * hard ** 0.7), now, 0.4 * ease)
    const tonal = (grain & 128) !== 0
    if (this.patter!.filter.type !== (tonal ? 'bandpass' : 'lowpass')) {
      this.patter!.filter.type = tonal ? 'bandpass' : 'lowpass'
      this.patter!.filter.Q.value = tonal ? 14 : 0.8
    }
    this.patter!.filter.frequency.setTargetAtTime(tonal ? 2900 : 600 + (grain & 127) * 12.5, now, 0.3 * ease)
    // Gusts are a few slow sines inside the chip; the filter opens as they build.
    const t = this.time
    const gust = 0.55 + 0.25 * Math.sin(t * 0.31) + 0.15 * Math.sin(t * 0.87 + 1) + 0.05 * Math.sin(t * 2.3)
    const wind = (r[M.gust] / 255) * gust
    this.wind!.gain.gain.setTargetAtTime(wind * 0.09, now, 0.25 * ease)
    this.wind!.filter.frequency.setTargetAtTime(240 + wind * 700, now, 0.25 * ease)
    if (fx & 0x80) this.thunder(c, (fx & 63) / 63)
    if (fx & 0x40) this.foghorn(c)
  }

  private foghorn(c: AudioContext) {
    const now = c.currentTime
    const filter = c.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 380
    const gain = c.createGain()
    gain.gain.setValueAtTime(0, now)
    gain.gain.linearRampToValueAtTime(0.07, now + 0.6)
    gain.gain.setValueAtTime(0.07, now + 2.2)
    gain.gain.linearRampToValueAtTime(0, now + 3.4)
    filter.connect(gain).connect(this.out!)
    for (const f of [87, 87.7, 130.6]) {
      const osc = c.createOscillator()
      osc.type = 'sawtooth'
      osc.frequency.value = f
      osc.connect(filter)
      osc.start(now)
      osc.stop(now + 3.5)
    }
  }

  /** Thunder, duller and longer the farther away it struck. The firmware has already waited for it to arrive. */
  private thunder(c: AudioContext, distance: number) {
    const start = c.currentTime + 0.02
    const length = 2.6 + distance * 1.6
    const source = c.createBufferSource()
    source.buffer = this.rumble!
    source.playbackRate.value = 0.7 + Math.random() * 0.25
    const filter = c.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(1400 - distance * 900, start)
    filter.frequency.exponentialRampToValueAtTime(110, start + length)
    const gain = c.createGain()
    const peak = 0.6 - distance * 0.35
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(peak, start + 0.04 + distance * 0.3)
    // Rolling: a second swell before the tail.
    gain.gain.linearRampToValueAtTime(peak * 0.45, start + length * 0.3)
    gain.gain.linearRampToValueAtTime(peak * 0.7, start + length * 0.45)
    gain.gain.exponentialRampToValueAtTime(0.001, start + length)
    source.connect(filter).connect(gain).connect(this.out!)
    source.start(start, Math.random() * 0.5)
    source.stop(start + length + 0.1)
    // Close strikes crack first.
    if (distance < 0.3) {
      const crack = c.createBufferSource()
      crack.buffer = this.noise!
      const high = c.createBiquadFilter()
      high.type = 'highpass'
      high.frequency.value = 900
      const level = c.createGain()
      level.gain.setValueAtTime(0.35, start)
      level.gain.exponentialRampToValueAtTime(0.001, start + 0.35)
      crack.connect(high).connect(level).connect(this.out!)
      crack.start(start, Math.random())
      crack.stop(start + 0.4)
    }
  }
}
