import './style.css'
import { Synth } from './audio.ts'
import { Interference } from './interference.ts'
import { M, Machine } from './machine.ts'
import { Display } from './display.ts'
import { Board } from './board.ts'
import { Glass } from './fracture.ts'
import { Inspector } from './inspector.ts'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const machine = new Machine(),
  r = machine.ram
const display = new Display(machine),
  glass = new Glass(machine)
const boardEl = $<HTMLCanvasElement>('board'),
  screen = $<HTMLCanvasElement>('screen')
const ctx = screen.getContext('2d')!,
  source = glass.source.getContext('2d', { willReadFrequently: true })!
const board = new Board(machine, boardEl.getContext('2d')!, display)
const inspector = new Inspector(machine, display, board)
const motion = matchMedia('(prefers-reduced-motion: reduce)')
const timing = board.timing
const synth = new Synth(r, timing)
const contact = new Interference(inspector)
const audio = $('audio')
const audioLabel = audio.querySelector('span')!
for (const type of ['pointerdown', 'touchstart', 'touchend', 'keydown', 'click'])
  window.addEventListener(
    type,
    (e) => {
      if (e instanceof PointerEvent && e.pointerType === 'touch' && type === 'pointerdown') return
      if (!(e.target instanceof Element && e.target.closest('#audio, #music'))) synth.unlock()
    },
    { capture: true },
  )
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && synth.ctx) synth.unlock()
})
audio.onclick = () => {
  synth.toggle()
  ui()
}
inspector.onAudition = (address) => synth.audition(address)
inspector.onEdit = () => {
  // Panel switches are external controls and remain available after a bad edit.
  r[M.mode] = 2
}
let mode = -1
$('shuffle').onclick = () => {
  if (glass.mode !== 0) return
  display.reroll(timing.time, motion.matches)
}
function ui() {
  const layout = String(r[M.layout] & 3)
  if ($('glass').dataset.layout !== layout) $('glass').dataset.layout = layout
  const playing = synth.playing
  let label = 'Play music'
  if (playing) label = 'Music on'
  else if (!r[M.sound]) label = 'Music off'
  else if (synth.ctx) label = 'Retry music'
  if (audioLabel.textContent !== label) {
    audio.setAttribute('aria-pressed', String(playing))
    audioLabel.textContent = label
  }
  if (mode !== r[M.mode]) {
    contact.cancel()
    mode = r[M.mode]
    $('hardware').hidden = mode !== 2
    screen.hidden = mode === 2
    $('glass').hidden = mode === 2
    $('repair').hidden = mode !== 2
    $('shuffle').hidden = mode !== 0
    if (mode === 1) {
      screen.blur()
    }
    if (mode === 2) {
      contact.idle = 0
      inspector.back()
      screen.blur()
    }
  }
}
$('repair').onclick = () => {
  inspector.back()
  inspector.paused = false
  glass.restore()
  ui()
}
function resize() {
  const w = screen.parentElement!.clientWidth,
    h = screen.parentElement!.clientHeight
  if (!w || !h || (w === display.w && h === display.h)) return
  contact.cancel()
  glass.resize(w, h)
  screen.width = boardEl.width = w
  screen.height = boardEl.height = h
  display.resize(w, h)
  const style = getComputedStyle(screen.parentElement!)
  board.layout(
    w,
    h,
    parseFloat(style.getPropertyValue('--safe-top')) || 0,
    parseFloat(style.getPropertyValue('--safe-bottom')) || 0,
  )
  if (r[M.mode] === 2) inspector.place()
}
resize()
window.addEventListener('resize', resize)
new ResizeObserver(resize).observe(screen.parentElement!)
screen.addEventListener('pointerdown', (e) => {
  if (!e.isPrimary || e.button !== 0 || glass.mode !== 0) return
  screen.setPointerCapture(e.pointerId)
  glass.point(e, true, performance.now() / 1000)
})
screen.addEventListener('pointermove', (e) => {
  if (e.isPrimary && (glass.down || e.pointerType === 'mouse' || e.pointerType === 'pen'))
    glass.point(e, false, performance.now() / 1000)
})
for (const event of ['pointerup', 'pointercancel', 'lostpointercapture', 'pointerleave'])
  screen.addEventListener(event, () => glass.release())
window.addEventListener('blur', () => glass.release())
// Suppress a synthesized tap on newly exposed hardware when a long press ends.
screen.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false })
screen.addEventListener('contextmenu', (e) => e.preventDefault())
screen.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && r[M.mode] === 0) {
    e.preventDefault()
    r[M.stress] = 255
    glass.collapse(true)
  }
})
let last = performance.now() / 1000,
  elapsed = 0,
  drawn = -1
let divider = 0
function animate(ms: number) {
  const time = ms / 1000,
    dt = Math.min(0.1, time - last)
  last = time
  const still = motion.matches
  contact.advance(dt)
  const ticks = timing.advance(r, time, dt)
  elapsed += ticks * 60
  while (elapsed >= 1) {
    if (!board.signals.stall && !inspector.paused && !machine.fault) {
      if (inspector.view === 0) {
        // Expose individual instructions while the CPU is under the lens.
        if (++divider === 6) {
          divider = 0
          machine.waiting = false
          machine.step()
        }
      } else machine.frame()
    }
    elapsed--
  }
  if (mode === 2 && !contact.active && inspector.view === -1 && !document.hidden) {
    contact.idle += dt
    if (contact.idle > 8) $('repair').click()
  }
  glass.update(dt, time, still)
  display.advance(ticks, timing.time, still, glass.down || glass.scarred)
  const active =
    contact.active ||
    display.brush.active ||
    glass.down ||
    glass.strength > 0.01 ||
    (glass.wave > 0 && glass.wave < 1)
  if (active || time - drawn >= 1 / (mode === 2 ? 30 : 24) || mode !== r[M.mode]) {
    drawn = time
    ui()
    const light = 0.26 + timing.voltage * 0.74
    const filter = light === 1 ? '' : 'brightness(' + light.toFixed(2) + ')'
    if (screen.style.filter !== filter) screen.style.filter = boardEl.style.filter = filter
    if (mode !== 0 || glass.strength > 0.006 || glass.scarred) {
      board.frozen = inspector.paused
      synth.meter(board.levels, board.waveform)
      board.draw(time, still)
    }
    if (mode !== 2) {
      if (mode !== 1) display.draw(source, timing.time, still)
      glass.draw(ctx, time, still)
    } else inspector.update()
  }
  requestAnimationFrame(animate)
}
requestAnimationFrame(animate)
