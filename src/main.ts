import './style.css'
import { Synth } from './audio.ts'
import { Interference } from './interference.ts'
import { M, Machine, Key } from './machine.ts'
import { Lapse } from './content/pages.ts'
import { Favicon } from './favicon.ts'
import { Display } from './display.ts'
import { Board } from './board.ts'
import { Glass } from './glass/glass.ts'
import { Inspector } from './inspector.ts'
import { Console, keyCode } from './console.ts'
import { pageHTML } from './content/html.ts'
import { LEADING } from './display.ts'
import { Clock } from './environment.ts'
import { Ambience } from './ambience.ts'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const machine = new Machine(),
  r = machine.ram
// Seed the firmware's dice, so each visit rolls its own scenes and weather.
machine.bus.setUint32(M.entropy, crypto.getRandomValues(new Uint32Array(1))[0] | 1, true)
const boardEl = $<HTMLCanvasElement>('board'),
  screen = $<HTMLCanvasElement>('screen')
const favicon = new Favicon(machine)
const display = new Display(machine),
  glass = new Glass(machine, screen)
const board = new Board(machine, boardEl.getContext('2d')!, display)
const terminal = new Console(machine)
const inspector = new Inspector(machine, display, board, terminal)
const motion = matchMedia('(prefers-reduced-motion: reduce)')
const timing = board.timing
const synth = new Synth(r, timing, machine.analog)
const contact = new Interference(inspector)
const clock = new Clock()
const ambience = new Ambience(r)
const text = $('text'),
  address = $<HTMLInputElement>('address')
const audio = $('audio')
const audioLabel = audio.querySelector('span')!
/** Whether music was playing before the latest press, which can start it by unlocking audio. */
let played = false
for (const type of ['pointerdown', 'touchstart', 'touchend', 'click'])
  window.addEventListener(
    type,
    (e) => {
      if (type === 'pointerdown') played = synth.playing
      if (e instanceof PointerEvent && e.pointerType === 'touch' && type === 'pointerdown') return
      if (!(e.target instanceof Element && e.target.closest('#audio, #music'))) synth.unlock()
    },
    { capture: true },
  )
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && synth.ctx) synth.unlock()
})
audio.onclick = () => music()
inspector.onAudition = (address) => synth.audition(address)
let mode = -1
$('shuffle').onclick = () => shuffle()
function ui() {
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
    if (mode === 0) board.release()
    $('hardware').hidden = mode !== 2
    screen.hidden = mode === 2
    $('repair').hidden = mode !== 2
    $('shuffle').hidden = mode !== 0
    // On the LCD these live in the status corner, and the keyboard reaches
    // them through the console (/shuffle, /music). The buttons remain for
    // screen readers, out of the tab order while the console has the keys.
    for (const id of ['shuffle', 'audio']) {
      $(id).classList.toggle('offscreen', mode !== 2)
      $(id).tabIndex = mode === 0 ? -1 : 0
    }
    if (mode === 1) {
      screen.blur()
    }
    if (mode === 2) {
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
  const dpr = Math.min(3, window.devicePixelRatio || 1)
  if (!w || !h || (w === display.w && h === display.h && dpr === display.dpr)) return
  contact.cancel()
  glass.resize(display.resize(w, h, dpr))
  const style = getComputedStyle(screen.parentElement!)
  board.resize(
    w,
    h,
    parseFloat(style.getPropertyValue('--safe-top')) || 0,
    parseFloat(style.getPropertyValue('--safe-bottom')) || 0,
    dpr,
  )
  if (r[M.mode] === 2) inspector.place()
}
resize()
window.addEventListener('resize', resize)
new ResizeObserver(resize).observe(screen.parentElement!)
// It takes a few presses or a typed command to break the glass. Have the board
// ready by then, but let the first press draw its own frame before the layout.
for (const type of ['pointerdown', 'keydown'])
  window.addEventListener(type, () => setTimeout(() => board.prepare(), 50))
// Navigation. The firmware owns the address bar; the browser's history and
// the plain HTML copy of the page follow what it commits.
const running = () => !board.signals.stall && !inspector.paused && !machine.fault && r[M.mode] === 0
terminal.request(location.protocol.startsWith('http') ? location.pathname : '/')
window.addEventListener('popstate', () => {
  terminal.request(location.pathname, true)
  terminal.pump(running())
})
terminal.onDevice = (action, gesture) => {
  if (action === 'shuffle') return shuffle()
  // Audio can only start inside a user gesture, such as pressing Enter.
  if (action === 'music' && !synth.playing) {
    if (!r[M.sound] || gesture) music()
    return
  }
  if (action === 'mute') return synth.mute()
  if (action === 'hardware' && glass.mode === 0) {
    r[M.stress] = 255
    glass.collapse(true)
  }
}
terminal.onPage = (page, path) => {
  text.innerHTML = pageHTML(page, path)
  // The readable copy is for screen readers; keyboards use the console.
  for (const a of text.querySelectorAll('a')) a.tabIndex = -1
  display.hover = -1
}
text.addEventListener('click', (e) => {
  const a = e.target instanceof Element && e.target.closest('a')
  if (!a || a.target === '_blank') return
  e.preventDefault()
  terminal.request(a.getAttribute('href')!)
  terminal.pump(running())
})

/** The LCD cell under a pointer. */
function cell(e: { clientX: number; clientY: number }) {
  const box = screen.getBoundingClientRect()
  return [
    ((e.clientX - box.left) * display.frame.width) / box.width,
    ((e.clientY - box.top) * display.frame.height) / box.height,
  ] as const
}
function statusAt(x: number, y: number) {
  return display.grid.status.find((c) => x >= c.x && x < c.x + c.w && y >= c.y && y < c.y + c.h)?.action
}
function music() {
  synth.toggle()
  machine.consoleRevision++
  ui()
}
/** The CPU is executing: not trapped, paused, stalled or browned out. */
const cpu = () => !board.signals.stall && !inspector.paused && !machine.fault && !timing.brownout
function shuffle() {
  if (glass.mode !== 0 || !cpu()) return
  // The firmware rolls the new scene; a halted CPU won't.
  r[M.rotate] |= 1
}
/** Real time, then 6, 30 and 120 minutes a second, then real time again from wherever it got to. */
function timelapse() {
  const rate = r[M.timelapse]
  r[M.timelapse] =
    rate < Lapse.fast ? Lapse.fast : rate < Lapse.faster ? Lapse.faster : rate < Lapse.fastest ? Lapse.fastest : Lapse.real
  machine.consoleRevision++
}
function overPrompt(x: number, y: number) {
  const p = display.grid.prompt
  return x >= p.x - 4 && x < p.x + p.w + 4 && y >= p.y - 4 && y < p.y + p.h + 4
}
let gesture: { x: number; y: number; time: number; scroll: number; moved: boolean } | null = null
screen.addEventListener('pointerdown', (e) => {
  if (!e.isPrimary || e.button !== 0 || glass.mode !== 0) return
  screen.setPointerCapture(e.pointerId)
  glass.point(e, true, performance.now() / 1000)
  gesture = { x: e.clientX, y: e.clientY, time: performance.now(), scroll: 0, moved: false }
})
screen.addEventListener('pointermove', (e) => {
  if (!e.isPrimary) return
  if (glass.down || e.pointerType === 'mouse' || e.pointerType === 'pen')
    glass.point(e, false, performance.now() / 1000)
  if (gesture) {
    const dy = e.clientY - gesture.y
    if (Math.hypot(e.clientX - gesture.x, dy) > 10) gesture.moved = true
    // Dragging a page with a finger scrolls it a line at a time.
    if (e.pointerType === 'touch' && r[M.pageView]) {
      const line = (LEADING * screen.clientHeight) / display.frame.height
      const steps = Math.trunc(dy / line) - gesture.scroll
      for (let i = 0; i < Math.abs(steps); i++) terminal.key(steps > 0 ? Key.up : Key.down)
      gesture.scroll += steps
    }
  }
  if (glass.mode !== 0) return
  const [x, y] = cell(e)
  const { link } = display.linkAt(x, y)
  display.hover = e.pointerType === 'mouse' ? link : -1
  if (display.hover !== hovered) {
    hovered = display.hover
    machine.consoleRevision++
  }
  screen.style.cursor = link >= 0 || statusAt(x, y) ? 'pointer' : overPrompt(x, y) ? 'text' : ''
})
screen.addEventListener('pointerup', (e) => {
  const g = gesture
  gesture = null
  glass.release(performance.now() / 1000)
  if (!g || g.moved || performance.now() - g.time > 450 || glass.mode !== 0) return
  const [x, y] = cell(e)
  const { col, row, link } = display.linkAt(x, y)
  if (link >= 0) {
    terminal.click(col, row)
    terminal.pump(running())
  } else if (statusAt(x, y)) {
    // The status corner is the firmware's; a halted CPU doesn't answer it.
    const action = cpu() ? statusAt(x, y) : undefined
    if (!action) return
    if (action === 'music') {
      if (synth.playing === played) music()
    } else if (action === 'shuffle') shuffle()
    else timelapse()
  } else if (overPrompt(x, y)) {
    // Bring up a keyboard on touch screens.
    address.focus({ preventScroll: true })
  }
})
for (const event of ['pointercancel', 'lostpointercapture', 'pointerleave'])
  screen.addEventListener(event, () => {
    if (event !== 'pointerleave') gesture = null
    display.hover = -1
    glass.release(performance.now() / 1000)
  })
let wheel = 0
screen.addEventListener(
  'wheel',
  (e) => {
    if (glass.mode !== 0 || !r[M.pageView]) return
    e.preventDefault()
    wheel += e.deltaMode ? e.deltaY * 16 : e.deltaY
    const line = (LEADING * screen.clientHeight) / display.frame.height
    while (Math.abs(wheel) >= line) {
      terminal.key(wheel > 0 ? Key.down : Key.up)
      wheel -= Math.sign(wheel) * line
    }
  },
  { passive: false },
)
// Typing anywhere on the page goes to the address bar.
window.addEventListener('keydown', (e) => {
  const target = e.target as HTMLElement
  if (r[M.mode] !== 0 || e.isComposing || e.defaultPrevented) return
  // Text fields keep their keys, except the hidden address field.
  if (target !== address && target.closest?.('input, textarea, select, [contenteditable], #hardware')) return
  const code = keyCode(e)
  if (code < 0) return
  // A focused button or link still answers Enter and Space, and Tab moves
  // between controls as usual.
  const control = target !== screen && target !== address && target !== document.body
  if (control && !r[M.edit] && (code === Key.enter || code === 32 || code === Key.tab || code === Key.backTab))
    return
  // Escape on the home page, with nothing to cancel, lets go of the keyboard.
  if (code === Key.escape && !r[M.edit] && r[M.selected] === 0xff && !r[M.page]) {
    address.blur()
    return
  }
  if (target !== screen && target !== address) screen.focus({ preventScroll: true })
  terminal.key(code)
  terminal.pump(running())
  // Tab past the last link, or back past the first, lets focus leave the
  // screen: the firmware drops its selection there.
  if ((code === Key.tab || code === Key.backTab) && r[M.selected] === 0xff && !r[M.edit]) return
  e.preventDefault()
})
// Soft keyboards often report text only through input events.
address.addEventListener('input', (e) => {
  const ev = e as InputEvent
  if (ev.inputType === 'deleteContentBackward') terminal.key(Key.backspace)
  else for (const c of ev.data ?? '') terminal.key(c.charCodeAt(0) < 127 ? c.charCodeAt(0) : 63)
  address.value = ''
  terminal.pump(running())
})
address.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') address.blur()
})
window.addEventListener('blur', () => glass.release())
glass.onCrack = (energy) => {
  synth.crack(energy)
  navigator.vibrate?.(Math.round(10 + energy * 30))
}
// Suppress a synthesized tap on newly exposed hardware when a long press ends.
screen.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false })
screen.addEventListener('contextmenu', (e) => e.preventDefault())
let last = performance.now() / 1000,
  elapsed = 0,
  drawn = -1
let divider = 0
let consoleSeen = -1
let hovered = -1
function animate(ms: number) {
  const time = ms / 1000,
    dt = Math.min(0.1, time - last),
    // The clock keeps wall time even when a background tab paused the loop.
    wall = Math.max(0, time - last)
  last = time
  const still = motion.matches
  contact.advance(dt)
  const ticks = timing.advance(r, machine.analog, time, dt)
  // A sagging rail starts the scenery buffer forgetting, CPU or no CPU.
  machine.sag(Math.max(0, Math.min(1, (0.75 - timing.voltage) / 0.45)), dt)
  elapsed += ticks * 60
  while (elapsed >= 1) {
    if (!board.signals.stall && !inspector.paused && !machine.fault) {
      if (inspector.view === 0) {
        // Expose individual instructions while the CPU is under the lens.
        if (++divider === 6) {
          divider = 0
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
  terminal.service()
  // The RTC keeps counting on its own crystal; the screen only shows it
  // while the CPU runs, and catches up when it resumes.
  clock.advance(r, wall)
  const live = cpu()
  display.halted = !live
  if (live) {
    display.clock = clock.text
    display.minutes = clock.seconds / 60
  }
  if (display.music !== synth.playing) {
    display.music = synth.playing
    machine.consoleRevision++
  }
  // SND's noise channel, and lightning the firmware has called.
  if (r[M.sfx]) synth.stir()
  ambience.update(synth.ctx, synth.noiseInput, dt)
  if (r[M.strike]) {
    display.rain.strike()
    r[M.strike] = 0
  }
  // The tab dims with the LCD when the regulator sags.
  favicon.update(time, display.palette, display.day, 0.26 + timing.voltage * 0.74)
  glass.update(dt, time, still)
  // The scene moves on CPU time. Hovering keeps the glass gently alive, so
  // only real contact holds the scene; the firmware decides when to change it
  // and waits for a picture of the old one to paint over.
  display.advance(live ? ticks : 0, still)
  r[M.rotate] = (r[M.rotate] & ~2) | (glass.engaged ? 2 : 0)
  if (r[M.rotate] & 0x80 && !display.brush.active) {
    display.snapshot(still)
    r[M.rotate] &= ~0x80
  }
  // Redraw at once when the console changes, so text and links track input.
  const typed = machine.consoleRevision !== consoleSeen
  consoleSeen = machine.consoleRevision
  const active = contact.active || display.brush.active || glass.busy || typed
  if (active || time - drawn >= 1 / (mode === 2 ? 30 : 24) || mode !== r[M.mode]) {
    drawn = time
    ui()
    const light = 0.26 + timing.voltage * 0.74
    const filter = light === 1 ? '' : 'brightness(' + light.toFixed(2) + ')'
    if (screen.style.filter !== filter) screen.style.filter = boardEl.style.filter = filter
    // The board shows through holes in the glass and once it gives way.
    if (mode !== 0 || glass.holes) {
      board.prepare()
      board.frozen = inspector.paused
      synth.meter(board.levels, board.waveform)
      board.draw(time, still)
    }
    if (mode !== 2) glass.draw(display.render(display.time, still), time, still)
    else inspector.update()
  }
  requestAnimationFrame(animate)
}
requestAnimationFrame(animate)
// Development handle for inspecting the machine from the console and tests.
if (import.meta.env.DEV) Object.assign(window, { bb: { machine, glass, display, board, inspector, ambience, synth } })
