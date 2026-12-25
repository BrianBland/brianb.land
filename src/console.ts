import { M, Machine, Event, Out, Key, cString, REQUEST_MAX } from './machine.ts'
import { entries, HOST } from './content/pages.ts'

const encoder = new TextEncoder()
/** Browsers that can route paths. A file opened from disk cannot. */
const routed = location.protocol.startsWith('http')
/** A path as typed: the browser percent-encodes spaces and the like. */
export const decode = (path: string) => {
  try {
    return decodeURIComponent(path)
  } catch {
    return path
  }
}

/**
 * The browser side of the console: it hands the firmware a request path,
 * pointer cells and key codes, and acts on what the firmware latches in
 * its output register.
 */
export class Console {
  machine: Machine
  /** The path currently in the address bar, as the firmware committed it. */
  path = ''
  /** Whether the committed page is the not-found page, which home replaces. */
  private missing = false
  /** Set while answering a history traversal, so it is not pushed again. */
  traversing = false
  /** True while answering a key press or a click, when audio may start. */
  private gesture = false
  /** A device entry: 'hardware', 'shuffle', 'music' or 'mute'. */
  onDevice?: (action: string, gesture: boolean) => void
  onPage?: (page: number, path: string) => void
  constructor(machine: Machine) {
    this.machine = machine
  }
  request(path: string, traversing = false) {
    const r = this.machine.ram
    const bytes = encoder.encode(decode(path).slice(0, REQUEST_MAX))
    r.fill(0, M.request, M.request + 64)
    r.set(bytes.map((b) => (b < 32 || b > 126 ? 63 : b)), M.request)
    r[M.events] |= Event.navigate
    this.traversing = traversing
  }
  key(code: number) {
    const r = this.machine.ram
    if (((r[M.keyWrite] - r[M.keyRead]) & 255) >= 16) return
    r[M.keys + (r[M.keyWrite] & 15)] = code
    r[M.keyWrite]++
  }
  click(col: number, row: number) {
    const r = this.machine.ram
    r[M.pointerCol] = col
    r[M.pointerRow] = row
    r[M.events] |= Event.click
  }
  /**
   * Runs the CPU until it has taken the pending input and is waiting again, so
   * the next frame shows a finished page, and a link that opens a new tab does
   * so inside the user's gesture, where popups are allowed. A program that
   * never waits is cut off.
   */
  pump(running: boolean) {
    const { machine } = this,
      r = machine.ram
    let slices = running ? 24 : 0
    const run = () => {
      for (; slices && (r[M.events] || r[M.keyRead] !== r[M.keyWrite] || !machine.waiting); slices--) machine.frame()
    }
    run()
    this.gesture = true
    this.service()
    this.gesture = false
    // A page it opened may have changed the text grid.
    run()
  }
  /** Act on the firmware's output latch. */
  service() {
    const r = this.machine.ram
    const out = r[M.out]
    if (!out) return
    r[M.out] = 0
    if (out & Out.external) {
      const e = entries[r[M.outArg]]
      // Followed from the page, an external link opens a tab. Loaded as an
      // address, such as brianb.land/github, it is a redirect.
      // Mail links hand off to the mail app and leave the page where it is.
      if (e?.kind === 'external')
        if (e.body.startsWith('mailto:')) location.href = e.body
        else if (this.path) window.open(e.body, '_blank', 'noopener')
        else location.replace(e.body)
    }
    if (out & Out.hardware) this.onDevice?.(entries[r[M.outArg]]?.body ?? 'hardware', this.gesture)
    if (out & Out.commit) {
      const path = cString(r, M.request)
      const page = r[M.page]
      if (path !== this.path) {
        if (routed && !this.traversing && path !== decode(location.pathname))
          if (this.path && !this.missing) history.pushState(null, '', path)
          // The first page replaces an address that was only an action, like
          // /music, and home replaces a path that missed.
          else history.replaceState(null, '', path)
        this.path = path
      }
      this.traversing = false
      const e = entries[page]
      this.missing = e?.path === '/404'
      document.title = e ? e.title : HOST
      this.onPage?.(page, path)
    }
  }
}

/** Key codes the firmware understands, from a keyboard event. */
export function keyCode(e: KeyboardEvent) {
  switch (e.key) {
    case 'Backspace':
      return Key.backspace
    case 'Tab':
      return e.shiftKey ? Key.backTab : Key.tab
    case 'Enter':
      return Key.enter
    case 'ArrowUp':
      return Key.up
    case 'ArrowDown':
      return Key.down
    case 'ArrowLeft':
      return Key.left
    case 'ArrowRight':
      return Key.right
    case 'PageUp':
      return Key.pageUp
    case 'PageDown':
      return Key.pageDown
    case 'Escape':
      return Key.escape
  }
  if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const c = e.key.charCodeAt(0)
    if (c >= 32 && c < 127) return c
  }
  return -1
}
