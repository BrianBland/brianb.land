import { entries, resolve, spans, type Kind } from './pages.ts'

/** Offset of the page store within flash. Firmware code sits below it. */
export const STORE = 0x8000
export const ENTRY_SIZE = 10
export const kinds: Record<Kind, number> = { page: 0, external: 1, device: 2 }
/** In a body, LINK_START, the target's entry index, the label, LINK_END. */
export const LINK_START = 1,
  LINK_END = 2

// Page store layout, all offsets relative to its start:
//   0  u8   entry count
//   1  u8   index of the not-found page
//   2  u16  reserved
//   4  entries, 10 bytes each: u16 path, u16 body, u16 unused, u8 command,
//           u8 argument, u8 kind, u8 0
//   …  NUL-terminated strings
export function encodeStore() {
  const bytes: number[] = [entries.length, resolve('/404'), 0, 0]
  const header = bytes.length
  bytes.length += entries.length * ENTRY_SIZE
  bytes.fill(0, header)
  // Identical strings are stored once: the listing aliases share a body.
  const strings = new Map<string, number>()
  const string = (codes: number[]) => {
    const key = codes.join()
    const known = strings.get(key)
    if (known !== undefined) return known
    const at = bytes.length
    bytes.push(...codes, 0)
    strings.set(key, at)
    return at
  }
  const ascii = (s: string) => {
    const codes = Array.from(s, (c) => c.charCodeAt(0))
    if (codes.some((c) => c > 126)) throw new Error('Page text must be ASCII: ' + JSON.stringify(s))
    return codes
  }
  entries.forEach((entry, i) => {
    const body =
      entry.kind === 'page'
        ? spans(entry.body).flatMap((s) => ('link' in s ? [LINK_START, s.link, ...ascii(s.text), LINK_END] : ascii(s.text)))
        : ascii(entry.body)
    const k = header + i * ENTRY_SIZE
    const put16 = (at: number, v: number) => {
      bytes[at] = v & 255
      bytes[at + 1] = v >> 8
    }
    put16(k, string(ascii(entry.path)))
    put16(k + 2, string(body))
    if (entry.run) [bytes[k + 6], bytes[k + 7]] = entry.run
    bytes[k + 8] = kinds[entry.kind]
  })
  if (bytes.length > 0x8000) throw new Error('Page store overflow')
  return Uint8Array.from(bytes)
}
