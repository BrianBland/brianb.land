import { Timing } from './timing.ts'
import { F, M } from './machine.ts'
export const waves: OscillatorType[] = ['triangle', 'sine', 'square', 'sawtooth']
export const tuning = (byte: number) => 2 ** ((byte - 128) / 64)
export const decay = (byte: number) => 0.25 + (byte * 3) / 256
export const tempo = (byte: number) => 48 + Math.round(byte / 2)
export const swing = (byte: number) => (byte * 0.044) / 32
export const attack = (byte: number) => 0.018 * 2 ** ((byte - 64) / 42)
export const delayBeats = (byte: number) => 0.25 + (byte * 1.25) / 128
export const balance = (byte: number) => (byte - 128) / 128
export const chordNames = ['Dm9', 'B♭M9', 'FM9', 'Cadd9', 'Am7', 'Gm9']
export const rest = 9
export const cellAddress = (bar: number, step: number) => M.melody + (bar & 7) * 8 + (step & 7)
const pitches = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']
// Fold doubled octaves back into four distinct chord tones for the picker.
// The automatic accompaniment retains its original voicing.
function choicePitch(chord: number[], voice: number) {
  const tones =
    chord[4] - chord[1] === 12 ? [chord[2], chord[0] + 24, chord[3], chord[4]] : chord.slice(1)
  return tones[voice % 4] + (voice >= 4 ? 12 : 0)
}
export function noteName(chord: number[], voice: number) {
  return pitchName(choicePitch(chord, voice))
}
export function pitchName(n: number) {
  return pitches[n % 12] + (Math.floor(n / 12) - 1)
}
const hz = (note: number) => 440 * 2 ** ((note - 69) / 12)

// Bass plus a close upper voicing. All four progressions share common tones
// so a scene can change in the middle of a phrase without resetting the clock.
const chords = [
  [38, 53, 57, 60, 64], // Dm9
  [34, 53, 57, 60, 62], // Bbmaj9
  [41, 52, 55, 57, 60], // Fmaj9
  [36, 52, 55, 60, 62], // Cadd9
  [33, 52, 55, 60, 64], // Am7
  [31, 53, 57, 58, 62], // Gm9
]
const progressions = [
  [0, 1, 2, 3, 0, 1, 5, 3],
  [5, 0, 4, 1, 5, 0, 1, 4],
  [2, 4, 1, 3, 2, 3, 0, 1],
  [0, 4, 5, 1, 0, 5, 1, 3],
]
const phrases = [
  [0, 2, 1, 3, 2, 1, 0, 2],
  [3, 1, 2, 0, 1, 2, 3, 1],
  [1, 0, 2, 3, 1, 3, 2, 0],
  [0, 1, 3, 2, 1, 0, 2, 1],
]
export function score(r: Uint8Array, step: number) {
  const world = r[M.world] & 3,
    bar = step >> 3,
    i = step & 7
  const selected = r[M.harmony + (bar & 7)] % (chords.length + 1)
  const chordIndex = selected ? selected - 1 : progressions[world][bar & 7]
  const chord = chords[chordIndex]
  const seed = r[M.seed]
  const phrase = phrases[(seed + (bar >> 1) + world) & 3]
  const cell = (i + (seed >> 3) + (bar % 2) * 2) & 7
  const ch = r[M.terminal + ((bar + i) % 11)]
  const value = r[cellAddress(bar, i)]
  const override = value <= 8 ? value : 0
  const voice = override ? override - 1 : phrase[cell] + ((ch + seed + i) % 5 === 0 ? 0 : 4)
  const note =
    value >= 36 && value <= 95
      ? value
      : override
        ? choicePitch(chord, voice)
        : chord[1 + (voice % 4)] + (voice >= 4 ? 12 : 0)
  return {
    chord,
    chordIndex,
    note,
    i,
    world,
    play:
      value === rest
        ? false
        : override > 0 || (value >= 36 && value <= 95) || !!(r[M.pattern] & (128 >> i)),
    pan: Math.sin((i + seed) * 1.7) * 0.42,
    accent: 0.72 + ((ch ^ r[M.scan]) & 7) * 0.04,
    cutoff: 530 + r[M.height] * 4 + r[M.palette + 19] * 3 + r[M.sky] * 1.5,
  }
}

export function mixGain(r: Uint8Array) {
  return r[M.mixGate] & (128 >> (r[M.beat] & 7)) ? 1 : 0
}

// The chip keeps playing under a short. Only the speaker receives the
// broken signal, so its cone and the upstream spectrum can disagree.
export function output(r: Uint8Array, a: Uint8Array, time: number) {
  const dropout = a[F.drop] / 255
  const interrupted = Math.sin(time * 38) > -0.2 ? Math.min(1, dropout * 2.4) : 0
  return {
    volume: (1 - interrupted) * (1 - 0.55 * dropout),
    pan: balance(r[M.pan]),
    tone: 2 ** ((r[M.tone] - 128) / 32),
    damp: a[F.damp] / 255,
  }
}

export class Synth {
  ram: Uint8Array
  ctx?: AudioContext
  master?: GainNode
  bus?: BiquadFilterNode
  delay?: DelayNode
  analyser?: AnalyserNode
  private speaker?: AnalyserNode
  private layers: GainNode[] = []
  private send?: GainNode
  private repeat?: GainNode
  private mix?: GainNode
  private line?: GainNode
  private cone?: BiquadFilterNode
  private stereo?: StereoPannerNode
  private bending = false
  /** Context time when there was last something to hear or to meter. */
  private stirred = 0
  /** Suspended by schedule(), not by the browser or a hidden tab. */
  private asleep = false
  private oscillators = new Set<OscillatorNode>()
  spectrum = new Uint8Array(256)
  step = 0
  next = 0
  timing: Timing
  /** The speaker's physical faults: a damped cone, a lost signal. */
  analog: Uint8Array
  constructor(ram: Uint8Array, timing = new Timing(), analog = new Uint8Array(9)) {
    this.timing = timing
    this.ram = ram
    this.analog = analog
  }
  /** Where the noise channel joins: after the tone filter, before the mix gate and amplifier. */
  get noiseInput(): AudioNode | undefined {
    // A context can report 'running' for a moment after suspend(). Thunder
    // started then would wait and roll when the music returns.
    return this.asleep ? undefined : this.mix
  }
  get playing() {
    // Waking takes a moment. It counts, or the button would offer a retry.
    if (this.asleep) return !!this.ram[M.sound]
    return !!this.ram[M.sound] && this.ctx?.state === 'running' && this.ctx.currentTime > 0
  }
  private session(enabled: boolean) {
    // On iOS request the media playback route for the score.
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
    if (!session) return
    try {
      session.type = enabled ? 'playback' : 'auto'
    } catch {
      // Some web views expose the session but restrict route changes.
    }
  }
  toggle() {
    if (this.playing) return this.mute()
    this.ram[M.sound] = 1
    this.unlock(true)
    this.updateMute()
  }
  mute() {
    this.ram[M.sound] = 0
    this.session(false)
    this.updateMute()
  }
  unlock(explicit = false) {
    if (!this.ram[M.sound] || (!explicit && this.playing) || !window.AudioContext) return
    this.session(true)
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext()
      } catch {
        this.session(false)
        return
      }
      const c = this.ctx
      const master = (this.master = c.createGain())
      const bus = (this.bus = c.createBiquadFilter())
      bus.type = 'lowpass'
      bus.Q.value = 0.5
      const limiter = c.createDynamicsCompressor()
      limiter.threshold.value = -16
      limiter.ratio.value = 4
      const analyser = (this.analyser = c.createAnalyser())
      analyser.fftSize = 512
      analyser.smoothingTimeConstant = 0.74
      this.layers = [M.lead, M.bass, M.pad].map((address) => {
        const layer = c.createGain()
        layer.gain.value = this.ram[address] / 128
        layer.connect(bus)
        return layer
      })
      const mix = (this.mix = c.createGain())
      mix.gain.value = mixGain(this.ram)
      const line = (this.line = c.createGain())
      const cone = (this.cone = c.createBiquadFilter())
      cone.type = 'lowpass'
      cone.frequency.value = 20000
      cone.Q.value = -3
      const stereo = (this.stereo = c.createStereoPanner())
      const speaker = (this.speaker = c.createAnalyser())
      speaker.fftSize = 512
      bus
        .connect(limiter)
        .connect(mix)
        .connect(analyser)
        .connect(stereo)
        .connect(cone)
        .connect(line)
        .connect(master)
        .connect(speaker)
        .connect(c.destination)
      const echo = (this.delay = c.createDelay(2))
      const send = (this.send = c.createGain())
      this.layers[0].connect(send).connect(echo)
      const damp = c.createBiquadFilter(),
        feedback = (this.repeat = c.createGain())
      damp.frequency.value = 1800
      feedback.gain.value = 0.32
      echo.connect(damp).connect(feedback)
      feedback.connect(echo)
      // A single reflection remains even with regeneration turned off.
      const wet = c.createGain()
      wet.gain.value = 0.32
      damp.connect(wet).connect(bus)
      this.next = c.currentTime + 0.045
      this.updateMute()
      c.onstatechange = () => {
        if (c.state === 'running') this.schedule()
      }
      window.setInterval(() => this.schedule(), 50)
    }
    // Resume and start a source synchronously in the gesture. A blocked
    // attempt leaves Play available for the next tap.
    const c = this.ctx
    if (c.state !== 'running')
      void c.resume().catch(() => {
        if (c.state !== 'running') this.session(false)
      })
    const start = c.createBufferSource()
    start.buffer = c.createBuffer(1, 1, c.sampleRate)
    start.connect(c.destination)
    start.start()
    this.schedule()
  }
  /** A short glassy crack: a click, then filtered noise that rings down. */
  crack(energy: number) {
    const c = this.ctx
    if (!c || c.state !== 'running' || !this.ram[M.sound]) return
    const now = c.currentTime
    const length = Math.floor(c.sampleRate * (0.12 + energy * 0.25))
    const buffer = c.createBuffer(1, length, c.sampleRate)
    const data = buffer.getChannelData(0)
    // Sparse impulses read as glass fracturing. Dense noise reads as static.
    for (let i = 0; i < length; i++) {
      const t = i / length
      data[i] = Math.random() < 0.08 + 0.5 * (1 - t) ** 6 ? (Math.random() * 2 - 1) * (1 - t) ** 2 : 0
    }
    const source = c.createBufferSource()
    source.buffer = buffer
    const tone = c.createBiquadFilter()
    tone.type = 'highpass'
    tone.frequency.value = 1400 - energy * 700
    const ring = c.createBiquadFilter()
    ring.type = 'peaking'
    ring.frequency.value = 3200 + Math.random() * 1800
    ring.Q.value = 9
    ring.gain.value = 14
    const level = c.createGain()
    level.gain.setValueAtTime(0.16 + energy * 0.2, now)
    level.gain.exponentialRampToValueAtTime(0.001, now + length / c.sampleRate)
    source.connect(tone).connect(ring).connect(level).connect(c.destination)
    source.start(now)
  }
  updateMute() {
    if (!this.master || !this.ctx) return
    this.master.gain.setTargetAtTime(
      this.ram[M.sound] ? this.ram[M.level] / 110 : 0,
      this.ctx.currentTime,
      0.035,
    )
  }
  /** Something is sounding, muted or not, and should ring out before the graph rests. */
  stir() {
    if (this.ctx) this.stirred = this.ctx.currentTime
  }
  private wake() {
    this.stir()
    if (!this.asleep) return
    const awake = () => {
      this.asleep = false
    }
    void this.ctx!.resume().then(awake, awake)
  }
  meter(levels: Uint8Array, waveform: Uint8Array<ArrayBuffer>) {
    if (!this.analyser) return
    // Weather moves the meter even with the music off.
    this.wake()
    this.analyser.getByteFrequencyData(this.spectrum)
    this.speaker!.getByteTimeDomainData(waveform)
    for (let i = 0; i < levels.length; i++) {
      let peak = 0
      for (let j = Math.floor(1.6 ** i) - 1; j < Math.floor(1.6 ** (i + 1)); j++)
        peak = Math.max(peak, this.spectrum[j])
      levels[i] = peak
    }
  }
  private schedule() {
    const c = this.ctx!,
      r = this.ram,
      now = c.currentTime
    if (r[M.sound]) this.wake()
    // While the context wakes its clock stands still, so the first notes go in now.
    if (c.state !== 'running' && !this.playing) return
    if (this.oscillators.size) this.stir()
    // A muted graph still renders, so suspend it once it has nothing left to
    // play. The longest thunder lasts 4.3 s.
    const idle = now - this.stirred
    if (idle > 5) {
      this.asleep = true
      // The clock jumps ahead once it wakes. Without this lead the first notes start late.
      this.next = now + 0.045
      void c.suspend().catch(() => {})
      return
    }
    this.updateMute()
    const closed = r[M.mode] === 1
    const cutoff = closed ? 210 : 3500 + 2500 * (r[M.world] & 3)
    const out = output(r, this.analog, now)
    const smooth = (param: AudioParam, value: number, tau = 0.025) => {
      param.setTargetAtTime(value, now, tau)
    }
    const { voltage, rate, speed, brownout } = this.timing
    const bend = Math.log2(speed) * 1200 - (1 - voltage) * 340
    const seconds = 30 / tempo(r[M.tempo]) / Math.max(0.2, rate)
    smooth(this.bus!.frequency, Math.min(20000, cutoff * out.tone), 0.075)
    this.layers.forEach((layer, i) => smooth(layer.gain, r[M.lead + i] / 128))
    smooth(this.send!.gain, r[M.echo] / 128)
    // At high feedback the echo outlasts the wait. Cut it, or the rest of it
    // would play when the music returns.
    smooth(this.repeat!.gain, idle > 1 ? 0 : r[M.repeat] / 300)
    smooth(this.delay!.delayTime, Math.min(1.98, delayBeats(r[M.delay]) * seconds), 0.11)
    smooth(this.mix!.gain, mixGain(r), 0.005)
    smooth(this.line!.gain, brownout ? 0 : out.volume * voltage, 0.01)
    smooth(this.cone!.frequency, 20000 * 2 ** (-8 * out.damp), 0.02)
    smooth(this.stereo!.pan, out.pan)
    if (bend || this.bending) {
      for (const osc of this.oscillators) smooth(osc.detune, bend, 0.012)
      this.bending = bend !== 0
    }
    if (!r[M.sound] || brownout || document.hidden) {
      this.next = now + 0.045
      return
    }
    if (this.next < now) this.next = now + 0.02
    while (this.next < now + 0.16) {
      const loop = r[M.loop]
      if (loop >= 1 && loop <= 8 && this.step >> 3 !== loop - 1) this.step = (loop - 1) * 8
      const bar = this.step >> 3
      const { chord, i, pan, play, note, accent, cutoff, world } = score(r, this.step)
      const t = this.next + (i % 2 ? seconds * swing(r[M.swing]) : 0)
      window.setTimeout(
        () => {
          r[M.beat] = i
          r[M.bar] = bar
          // Follow the step edge even between scheduler ticks.
          this.mix!.gain.setTargetAtTime(mixGain(r), c.currentTime, 0.005)
        },
        Math.max(0, (t - now) * 1000),
      )
      const tune = tuning(r[M.pitch])
      // Slow, overlapping swells and a low octave with a little triangle
      // content so the bass still has harmonics on small speakers.
      if (i === 0) {
        for (const j of [1, 2]) {
          const f = [chord[j], chord[j + 2]].map((n) => hz(n) * tune)
          const sharp = f.map((f) => f * 1.003)
          const side = j === 1 ? 0.46 : -0.46
          this.voice(t, f, 'sawtooth', seconds * 0.96, seconds * 11, 0.039, cutoff * 0.74, side, M.pad)
          this.voice(t, sharp, 'sine', seconds * 1.4, seconds * 12, 0.022, cutoff, -side, M.pad)
        }
      }
      if (i === 0 || i === 4 || (i === 7 && world === 2)) {
        const f = hz(chord[0] + (i === 4 && r[M.width] > 65 ? 7 : 0)) * tune
        this.voice(t, [f], 'triangle', 0.057, seconds * 5.6, i === 0 ? 0.155 : 0.095, 410, 0, M.bass)
        this.voice(t, [f * 2], 'sine', 0.04, seconds * 4, 0.043, 700, 0, M.bass)
      }
      if (play) {
        const wave = r[M.wave]
        const count = 1 + (wave >> 6)
        const tail = seconds * 2.9 * decay(r[M.tail])
        const f = hz(note) * tune
        const spread = Array.from({ length: count }, (_, j) => {
          const cents = (j - (count - 1) / 2) * ((wave >> 2) & 15) * 2.5
          return f * 2 ** (cents / 1200)
        })
        this.voice(
          t,
          spread,
          waves[wave & 3],
          attack(r[M.attack]),
          tail,
          (accent * ((wave & 3) > 1 ? 0.064 : 0.096)) / count,
          cutoff * 2.25,
          pan,
          M.lead,
        )
        this.voice(
          t,
          [f * 2],
          'sine',
          attack(r[M.attack]) / 2,
          tail * 0.36,
          0.018 * accent,
          cutoff * 2,
          -pan,
          M.lead,
        )
      }
      this.step = (this.step + 1) % 64
      this.next += seconds
    }
  }
  // Audition an edit through the same mixer and output path. Leave the
  // sequencer clock and pending notes alone.
  audition(address: number) {
    if (!this.ctx || !this.playing || this.timing.brownout) return
    const r = this.ram
    const harmony = address < M.melody
    const step = harmony ? (address - M.harmony) * 8 : address - M.melody
    const { chord, note, cutoff } = score(r, step)
    if (!harmony && r[address] === rest) return
    const t = this.ctx.currentTime + 0.01
    const tune = tuning(r[M.pitch])
    if (harmony) {
      const f = chord.slice(1).map((n) => hz(n) * tune)
      this.voice(t, f, 'triangle', 0.04, 0.76, 0.055, cutoff, 0, M.pad)
    } else {
      this.voice(
        t,
        [hz(note) * tune],
        waves[r[M.wave] & 3],
        attack(r[M.attack]),
        0.52,
        0.095,
        cutoff * 2.25,
        0,
        M.lead,
      )
    }
  }
  // Notes that differ only in pitch share one filter, gain and pan.
  private voice(
    t: number,
    notes: number[],
    type: OscillatorType,
    attack: number,
    length: number,
    volume: number,
    cutoff: number,
    pan: number,
    layer: typeof M.lead | typeof M.bass | typeof M.pad,
  ) {
    const c = this.ctx!
    const filter = c.createBiquadFilter(),
      gain = c.createGain(),
      stereo = c.createStereoPanner()
    stereo.pan.value = pan
    filter.type = 'lowpass'
    filter.Q.value = 0.6
    // Solve the filter once a block, not for every sample of the sweep. The
    // block a note starts in reads the cutoff from before the note.
    filter.frequency.automationRate = 'k-rate'
    filter.frequency.value = cutoff
    filter.frequency.setValueAtTime(cutoff, t)
    filter.frequency.exponentialRampToValueAtTime(Math.max(130, cutoff * 0.42), t + length)
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(volume, t + Math.min(attack, length * 0.35))
    gain.gain.exponentialRampToValueAtTime(volume * 0.55, t + length * 0.37)
    gain.gain.exponentialRampToValueAtTime(0.00001, t + length)
    filter.connect(gain).connect(stereo).connect(this.layers[layer - M.lead])
    for (const f of notes) {
      const osc = c.createOscillator()
      osc.type = type
      osc.frequency.value = f
      osc.detune.value = Math.log2(this.timing.speed) * 1200 - (1 - this.timing.voltage) * 340
      osc.connect(filter)
      this.oscillators.add(osc)
      osc.onended = () => this.oscillators.delete(osc)
      osc.start(t)
      osc.stop(t + length)
    }
  }
}
