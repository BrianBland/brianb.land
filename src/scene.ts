import { sequencerMarkup } from './sequencer.ts'
import { clockScale, volts, type Timing } from './timing.ts'
import { waves, tuning, decay, tempo, attack, swing, balance, delayBeats } from './audio.ts'
import { F, hex, M, PROBE, worlds } from './machine.ts'
import { horizontalScale, verticalScale, roofWaves } from './landscape.ts'

export const flagLabels = ['Water', 'Forest', 'Snow', 'Relief', 'Moon', 'Aurora', 'ID 1', 'ID 0']
const weights = Array.from({ length: 8 }, (_, i) => String(128 >> i))
const skyLabels = ['Star 8', 'Star 4', 'Star 2', 'Star 1', 'Glow 8', 'Glow 4', 'Glow 2', 'Glow 1']
const registers = [
  { address: M.world, label: 'Scene flags', bits: flagLabels, decode: (v: number) => worlds[v & 3] },
  { address: M.seed, label: 'Seed', bits: weights, decode: (v: number) => String(v) },
  {
    address: M.height,
    label: 'Height',
    bits: weights,
    decode: (v: number) => verticalScale(v).toFixed(2) + '×',
  },
  {
    address: M.width,
    label: 'Width',
    bits: weights,
    decode: (v: number) => horizontalScale(v).toFixed(2) + '×',
  },
  {
    address: M.sky,
    label: 'Sky',
    bits: skyLabels,
    decode: (v: number) => `Stars ${v >> 4} · Glow ${v & 15}`,
  },
  { address: M.auto, label: 'Rotation', bits: weights, decode: (v: number) => (v ? v + ' s' : 'Hold') },
  {
    address: M.roof,
    label: 'Roofs',
    bits: ['Finial', 'Tier 2', 'Tier 1', 'Cap 4', 'Cap 2', 'Cap 1', 'Wave 1', 'Wave 0'],
    decode: (v: number) =>
      roofWaves[v & 3] + (v & 0x60 ? ' · ' + ((v >> 5) & 3) + ' tiers' : '') + (v & 128 ? ' · finials' : ''),
  },
  {
    address: M.towers,
    label: 'Buildings',
    bits: weights,
    decode: (v: number) => (v ? (v / 64).toFixed(2) + '× tall' : 'None'),
  },
  { address: M.blocks, label: 'Block width', bits: weights, decode: (v: number) => (v / 64).toFixed(2) + '×' },
  {
    address: M.spread,
    label: 'Spread',
    bits: ['Depth 2', 'Depth 1', 'Town 2', 'Town 1', 'Dense 8', 'Dense 4', 'Dense 2', 'Dense 1'],
    decode: (v: number) =>
      ['Even', 'One town', 'Two towns', 'Scattered'][(v >> 4) & 3] + ' · ' + (1 + (v >> 6)) + ' rows',
  },
  { address: M.rain, label: 'Rain', bits: weights, decode: (v: number) => Math.round((100 * v) / 255) + '%' },
  { address: M.fog, label: 'Fog', bits: weights, decode: (v: number) => Math.round((100 * v) / 255) + '%' },
  {
    address: M.wind,
    label: 'Wind',
    bits: ['West', '64', '32', '16', '8', '4', '2', '1'],
    // Signed around 128: below blows west, above east.
    decode: (v: number) =>
      Math.abs(v - 128) < 4 ? 'Calm' : (v < 128 ? '← west ' : 'east → ') + Math.round((100 * Math.abs(v - 128)) / 128) + '%',
  },
  {
    address: M.weather,
    label: 'Weather',
    bits: ['Meteors', 'Fireflies', 'Aurora', 'Fall 1', 'Fall 0', 'Lightning', 'Storm', 'Drift'],
    decode: (v: number) =>
      [
        ['Rain', 'Snow', 'Hail', 'Glyphs'][(v >> 3) & 3],
        v & 2 ? (v & 4 ? 'storm' : 'storm, no lightning') : '',
        v & 0x20 ? 'aurora' : '',
        v & 0x40 ? 'fireflies' : '',
        v & 0x80 ? 'meteors' : '',
        v & 1 ? 'drifting' : 'held',
      ]
        .filter(Boolean)
        .join(' · '),
  },
]
const depthOf = (v: number) => Math.round((100 * v) / 255) + '%'
const percent = (v: number) => Math.round((100 * v) / 128) + '%'
const rhythm = ['1', '+', '2', '+', '3', '+', '4', '+']
const pattern = (v: number) => v.toString(2).padStart(8, '0').replaceAll('0', '·').replaceAll('1', '♪')
type Register = { address: number; label: string; bits: string[]; decode: (value: number) => string }
const groups: { name: string; summary: (r: Uint8Array) => string; rows: Register[] }[] = [
  {
    name: 'Rhythm',
    summary: (r: Uint8Array) =>
      tempo(r[M.tempo]) + ' BPM' + (r[M.mixGate] !== 255 ? ' · Mix gated' : ''),
    rows: [
      { address: M.tempo, label: 'Tempo', bits: weights, decode: (v: number) => tempo(v) + ' BPM' },
      { address: M.pattern, label: 'Auto notes', bits: rhythm, decode: pattern },
      { address: M.mixGate, label: 'Mix gate', bits: rhythm, decode: pattern },
      {
        address: M.swing,
        label: 'Swing',
        bits: weights,
        decode: (v: number) => (50 + 50 * swing(v)).toFixed(1) + '%',
      },
    ],
  },
  {
    name: 'Voice',
    summary: (r: Uint8Array) => waves[r[M.wave] & 3],
    rows: [
      {
        address: M.pitch,
        label: 'Pitch',
        bits: weights,
        decode: (v: number) => tuning(v).toFixed(2) + '×',
      },
      {
        address: M.wave,
        label: 'Oscillator',
        bits: ['Osc 2', 'Osc 1', 'Det 8', 'Det 4', 'Det 2', 'Det 1', 'ID 1', 'ID 0'],
        decode: (v: number) => 1 + (v >> 6) + ' × ' + waves[v & 3],
      },
      {
        address: M.attack,
        label: 'Attack',
        bits: weights,
        decode: (v: number) => Math.round(1000 * attack(v)) + ' ms',
      },
      {
        address: M.tail,
        label: 'Decay',
        bits: weights,
        decode: (v: number) => decay(v).toFixed(2) + '×',
      },
    ],
  },
  {
    name: 'Mixer',
    summary: (r: Uint8Array) => [M.lead, M.bass, M.pad].map((a) => percent(r[a])).join(' · '),
    rows: [
      { address: M.lead, label: 'Lead', bits: weights, decode: percent },
      { address: M.bass, label: 'Bass', bits: weights, decode: percent },
      { address: M.pad, label: 'Pads', bits: weights, decode: percent },
      {
        address: M.tone,
        label: 'Low pass',
        bits: weights,
        decode: (v: number) => (2 ** ((v - 128) / 32)).toFixed(2) + '×',
      },
    ],
  },
  {
    name: 'Echo',
    summary: (r: Uint8Array) => (delayBeats(r[M.delay]) / 2).toFixed(2) + ' beats',
    rows: [
      { address: M.echo, label: 'Echo send', bits: weights, decode: percent },
      {
        address: M.repeat,
        label: 'Feedback',
        bits: weights,
        decode: (v: number) => Math.round(v / 3) + '%',
      },
      {
        address: M.delay,
        label: 'Echo time',
        bits: weights,
        decode: (v: number) => (delayBeats(v) / 2).toFixed(2) + ' beats',
      },
    ],
  },
]
groups.push({
  name: 'Noise',
  summary: (r: Uint8Array) => (r[M.hiss] || r[M.gust] ? 'Rain ' + depthOf(r[M.hiss]) + ' · Wind ' + depthOf(r[M.gust]) : 'Quiet'),
  rows: [
    { address: M.hiss, label: 'Hiss', bits: weights, decode: (v: number) => depthOf(v) },
    { address: M.gust, label: 'Gust', bits: weights, decode: (v: number) => depthOf(v) },
    {
      address: M.sfx,
      label: 'Effects',
      bits: ['Thunder', 'Horn', 'Far 32', 'Far 16', 'Far 8', 'Far 4', 'Far 2', 'Far 1'],
      decode: (v: number) => (v & 0xc0 ? 'Firing' : 'Idle'),
    },
  ],
})
const soundRegisters = groups.flatMap((g) => g.rows)
const speakerRegisters = [
  {
    address: M.level,
    label: 'Level',
    bits: weights,
    decode: (v: number) => Math.round((100 * v) / 255) + '%',
  },
  {
    address: M.pan,
    label: 'Balance',
    bits: weights,
    decode: (v: number) =>
      v === 128 ? 'Center' : Math.round(100 * Math.abs(balance(v))) + '% ' + (v < 128 ? 'L' : 'R'),
  },
]
const depth = (v: number) => Math.round((100 * v) / 255) + '%'
const two = (v: number) => String(v).padStart(2, '0')
/** The real-time clock: the time of day, then the weather it drives. */
const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const rtcRegisters: Register[] = [
  { address: M.hour, label: 'Hour', bits: weights, decode: (v: number) => two(v % 24) + ' h' },
  { address: M.minute, label: 'Minute', bits: weights, decode: (v: number) => two(v % 60) + ' m' },
  { address: M.second, label: 'Second', bits: weights, decode: (v: number) => two(v % 60) + ' s' },
  {
    address: M.timelapse,
    label: 'Timelapse',
    bits: weights,
    decode: (v: number) => (v === 0 ? 'Stopped' : v === 1 ? 'Real time' : v === 255 ? 'Rejoin wall clock' : v + ' min/s'),
  },
  { address: M.day, label: 'Day', bits: weights, decode: (v: number) => String(v) },
  { address: M.month, label: 'Month', bits: weights, decode: (v: number) => months[(v + 11) % 12] },
  { address: M.year, label: 'Year', bits: weights, decode: (v: number) => String(2000 + v) },
  { address: M.weekday, label: 'Weekday', bits: weights, decode: (v: number) => days[v % 7] },
]
const banks = {
  scene: registers,
  time: rtcRegisters,
  synth: soundRegisters,
  speaker: speakerRegisters,
  clock: [
    {
      address: M.rate,
      label: 'Clock rate',
      bits: weights,
      decode: (v: number) => clockScale(v).toFixed(2) + '×',
    },
    { address: PROBE + F.drift, label: 'Drift', bits: weights, decode: depth },
    { address: PROBE + F.clockFault, label: 'Clock fault', bits: weights, decode: depth },
  ],
  power: [
    {
      address: M.rail,
      label: 'Voltage',
      bits: weights,
      decode: (v: number) => volts(v).toFixed(2) + ' V',
    },
    { address: PROBE + F.ripple, label: 'Ripple', bits: weights, decode: depth },
    { address: PROBE + F.powerFault, label: 'Voltage sag', bits: weights, decode: depth },
  ],
}
export type Bank = keyof typeof banks
export const addresses = (bank: Bank): number[] => banks[bank].map((r) => r.address)
export const sceneAddresses = addresses('scene')
export const registerLabels = Object.fromEntries(
  Object.values(banks)
    .flat()
    .map((r) => [r.address, r.label]),
)

export function sceneMarkup(bank: Bank) {
  const audio = bank === 'synth'
  const legend = (audio ? waves : worlds)
    .map((name, i) => `<span data-id="${i}"><b>${i.toString(2).padStart(2, '0')}</b> ${name}</span>`)
    .join('')
  const row = ({ address, label, bits }: Register) => {
    const cells = bits
      .map(
        (part, i) =>
          `<button data-bit="${i}" aria-label="${label}, bit ${7 - i}, ${part}"><b></b><small>${part}</small></button>`,
      )
      .join('')
    // Bits named by word, not weight, need room for the word.
    const named = bits.some((part) => !/^\d+$/.test(part)) ? ' named' : ''
    return `<div class="register${address === M.wave || address === M.world ? ' selector' : ''}${named}" data-register="${address}">
      <div class="reg-name">${label}</div>
      <div class="bits">${cells}</div>
      <output></output>
      <span class="reg-addr">$${hex(address, 4)}</span>
      <button class="reg-byte" aria-label="Enter ${label} in hex" aria-expanded="false"></button>
    </div>`
  }
  const legendRow = `<div class="scene-legend"><span>${audio ? 'Wave ID' : 'Scene ID'}</span>${legend}</div>`
  const rows = audio
    ? groups
        .map((group) => {
          const intro =
            group.name === 'Voice'
              ? legendRow
              : group.name === 'Rhythm'
                ? '<p>A 0 in Auto notes skips a generated note. A 0 in Mix gate mutes everything for that step, including echoes.</p>'
                : ''
          return `<details><summary>${group.name}<span></span></summary>${intro}${group.rows.map(row).join('')}</details>`
        })
        .join('')
    : banks[bank].map(row).join('')
  const header =
    bank === 'speaker'
      ? '<div class="path-label">SND → Amplifier → Speaker</div><canvas id="scope" aria-label="Speaker output" width="200" height="20"></canvas>'
      : bank === 'clock' || bank === 'power'
        ? '<div class="path-label">' +
          (bank === 'clock' ? 'XTAL → CPU · SND · Display' : 'VREG → 3.3 V rail') +
          '</div><canvas id="scope" width="200" height="20"></canvas><div class="readout"><span id="reading"></span><button id="nominal">Restore defaults</button></div>'
        : audio
          ? sequencerMarkup
          : bank === 'time'
            ? '<div class="path-label">RTC → Sun · Moon · Stars · Lights</div><div class="readout"><span id="reading" class="clock"></span></div>'
            : legendRow
  return `<div class="scene ${bank}">${header}${rows}</div>`
}
function set(el: Element, v: string) {
  if (el.textContent !== v) el.textContent = v
}
export function renderScene(
  root: HTMLElement,
  ram: Uint8Array,
  peek: (address: number) => number,
  selected: number,
  editing: boolean,
  buffer: string,
  bank: Bank,
) {
  if (bank === 'synth')
    root.querySelectorAll('summary span').forEach((el, i) => set(el, groups[i].summary(ram)))
  if (bank === 'time')
    set(
      root.querySelector('#reading')!,
      [ram[M.hour] % 24, ram[M.minute] % 60, ram[M.second] % 60].map(two).join(':') +
        '  ·  ' +
        days[ram[M.weekday] % 7].slice(0, 3) +
        ' ' +
        ram[M.day] +
        ' ' +
        months[(ram[M.month] + 11) % 12] +
        ' ' +
        (2000 + ram[M.year]) +
        (ram[M.timelapse] > 1 ? '  ·  ' + ram[M.timelapse] + '× minutes' : ''),
    )
  root.querySelectorAll<HTMLElement>('[data-id]').forEach((el) => {
    el.classList.toggle(
      'current',
      Number(el.dataset.id) === (ram[bank === 'synth' ? M.wave : M.world] & 3),
    )
  })
  const keys = root.querySelector<HTMLElement>('.keys')!
  const opening = editing && keys.hidden
  if (keys.hidden === editing) keys.hidden = !editing
  root.querySelectorAll<HTMLElement>('[data-register]').forEach((row, index) => {
    const { address, decode } = banks[bank][index]
    const value = peek(address),
      active = address === selected
    const group = row.closest('details')
    if (group && !group.open && !(active && editing)) return
    row.classList.toggle('current', active)
    const byte = row.querySelector('button.reg-byte')!
    const expanded = active && editing
    if (byte.getAttribute('aria-expanded') !== String(expanded))
      byte.setAttribute('aria-expanded', String(expanded))
    set(byte, '0x' + (active && editing ? buffer.padEnd(2, '_') : hex(value)))
    set(row.querySelector('output')!, decode(value))
    row.querySelectorAll('button[data-bit]').forEach((btn, i) => {
      const on = !!(value & (128 >> i))
      if (address === M.pattern || address === M.mixGate)
        btn.classList.toggle('playing', !!ram[M.sound] && i === ram[M.beat])
      if (btn.getAttribute('aria-pressed') !== String(on)) {
        btn.setAttribute('aria-pressed', String(on))
        set(btn.querySelector('b')!, on ? '1' : '0')
      }
    })
    if (expanded && (opening || row.nextElementSibling !== keys)) {
      if (group) group.open = true
      row.after(keys)
      keys.scrollIntoView({ block: 'nearest' })
    }
  })
}

/** A dotted graticule, then a trace one pixel wide, joined vertically. */
function plot(ctx: CanvasRenderingContext2D, ink: string, y: (x: number) => number) {
  const { width: w, height: h } = ctx.canvas
  ctx.clearRect(0, 0, w, h)
  ctx.fillStyle = '#0e303a'
  for (let x = 0; x < w; x += 2) for (let r = 0; r <= 4; r++) ctx.fillRect(x, Math.min(h - 1, Math.round((r * h) / 4)), 1, 1)
  for (let c = 0; c < 16; c++) for (let v = 1; v < h; v += 2) ctx.fillRect(Math.round((c * w) / 16), v, 1, 1)
  ctx.fillStyle = ink
  let last = -1
  for (let x = 0; x < w; x++) {
    const v = Math.max(0, Math.min(h - 1, Math.round(y(x / (w - 1)) * (h - 1))))
    const top = last < 0 ? v : Math.min(v, last)
    ctx.fillRect(x, top, 1, (last < 0 ? v : Math.max(v, last)) - top + 1)
    last = v
  }
}
export function drawScope(ctx: CanvasRenderingContext2D, samples: Uint8Array, still: boolean) {
  plot(ctx, '#ffb45a', (t) => {
    const amplitude = still ? 0 : Math.tanh((samples[Math.round(t * (samples.length - 1))] - 128) / 24)
    return 0.5 + amplitude * 0.47
  })
}

export function drawTiming(root: HTMLElement, timing: Timing, power: boolean, still: boolean) {
  const ctx = root.querySelector<HTMLCanvasElement>('#scope')!.getContext('2d')!
  const value = power ? volts(timing.voltage * 255).toFixed(2) + ' V' : timing.speed.toFixed(2) + '×'
  set(
    root.querySelector('#reading')!,
    value + '  ·  ' + (timing.brownout ? 'Brownout' : (timing.rate * 60).toFixed(1) + ' Hz scan'),
  )
  const phase = still ? 0 : timing.time * 6
  const trace = timing.railTrace
  plot(ctx, power ? '#ffb45a' : '#95eeff', (t) =>
    power
      ? 1 - ((still ? timing.voltage : trace[Math.round(t * (trace.length - 1))]) * 0.84 + 0.07)
      : Math.sin(t * 799 * 0.032 * timing.speed - phase) > 0
        ? 0.22
        : 0.78,
  )
}
