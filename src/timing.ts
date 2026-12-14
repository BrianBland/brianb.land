import { F, M } from './machine.ts'

export const clockScale = (value: number) => 2 ** ((value - 128) / 100)
export const volts = (value: number) => (3.3 * value) / 255

// Keep the physical oscillator independent of CPU time. A starved core
// cannot stop the rail recovering or lock the visitor out of the controls.
export function supply(r: Uint8Array, a: Uint8Array, time: number) {
  const wander = Math.min(1, (a[F.drift] + a[F.clockFault]) / 255)
  const speed =
    clockScale(r[M.rate]) *
    2 ** (wander * (0.62 * Math.sin(time * 9) + 0.43 * Math.sin(time * 4.2) - 0.45))
  const sag = a[F.powerFault] / 255
  const ripple = a[F.ripple] / 255
  const voltage = Math.max(
    0,
    r[M.rail] / 255 - 0.76 * sag - (ripple * 0.24 + sag * 0.11) * (1 + Math.sin(time * 12)),
  )
  const brownout = voltage < 0.55 && voltage < 0.28 + 0.24 * Math.cos(time * 10)
  return { speed, voltage, brownout, rate: brownout ? 0 : speed * Math.min(1, voltage / 0.75) }
}

export class Timing {
  time = 0
  speed = 1
  voltage = 1
  brownout = false
  rate = 1
  // Three seconds at 40 Hz, sampled in wall time even during a brownout.
  readonly railTrace = new Float32Array(120).fill(1)
  private sample = -1
  advance(r: Uint8Array, a: Uint8Array, now: number, dt: number) {
    Object.assign(this, supply(r, a, now))
    const sample = Math.floor(now * 40)
    if (sample > this.sample) {
      const count = Math.min(this.railTrace.length, sample - this.sample)
      this.railTrace.copyWithin(0, count)
      this.railTrace.fill(this.voltage, -count)
      this.sample = sample
    }
    const scaled = dt * this.rate
    this.time += scaled
    return scaled
  }
}
