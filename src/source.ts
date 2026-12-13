// Maps the program counter back to the firmware's C source, using the line
// table firmware/build.sh takes from the compiler's debug info.
import { lines } from './boot.ts'
import { ROM } from './core.ts'

/** The line of firmware/main.c an address in flash was compiled from, or 0. */
export function sourceLine(pc: number) {
  const offset = pc - ROM
  if (offset < 0 || offset >= 0x8000) return 0
  let lo = 0,
    hi = lines.length - 1,
    found = 0
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (lines[mid] >>> 16 <= offset) {
      found = lines[mid] & 0xffff
      lo = mid + 1
    } else hi = mid - 1
  }
  return found
}

/** The function a line sits in: the nearest definition at or above it. */
export function functionAt(source: string[], line: number) {
  for (let i = line - 1; i >= 0; i--) {
    const m = /^(?:static\s+)?[\w\s*]*?\b(\w+)\([^;]*\)\s*\{/.exec(source[i])
    if (m) return m[1]
  }
  return ''
}
